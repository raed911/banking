import { describe, expect, it } from "vitest";
import {
  FALLBACK_HANDOFF, OLD_REPLY_MAX_AGE_MS, VAYRO_IG_USER_ID, WINDOW_MS, capAllows, conversationChanged, isOnboardingHandoff, lastCustomerMessageAt, lastSpeaker,
  needsDraft, needsOldReply, parseConversations, parseDraftOutput, parseMessages, signupCodeOf, signupUrl, tunisDayStart, unansweredCustomerMessages,
  windowRemainingMs, type IgMessage,
} from "./core";

const US = VAYRO_IG_USER_ID;
const msgPayload = {
  messages: {
    data: [
      { id: "m4", message: "w9adeh soum?", from: { id: "555", username: "cafe.x" }, created_time: "2026-12-17T10:04:00+0000" },
      { id: "m3", message: "Ahla! Chnowa el business mte3ek?", from: { id: US, username: "vayrocard.company" }, created_time: "2026-12-17T10:02:00+0000" },
      { id: "m2", message: "", from: { id: "555" }, created_time: "2026-12-17T10:01:00+0000" },
      { id: "m1", message: "salam", from: { id: "555" }, created_time: "2026-12-17T10:00:00+0000" },
      { id: "bad", message: "no sender", created_time: "2026-12-17T10:00:00+0000" },
    ],
  },
  id: "conv1",
};

describe("parseConversations", () => {
  it("reads id, updated_time and the other participant", () => {
    const r = parseConversations({ data: [
      { id: "c1", updated_time: "2026-12-17T10:04:00+0000", participants: { data: [{ id: US, username: "vayrocard.company" }, { id: "555", username: "cafe.x" }] } },
      { id: "c2", updated_time: "2026-12-16T09:00:00+0000" },
      { nope: true },
    ], paging: {} });
    expect(r).toEqual([
      { id: "c1", updatedTime: "2026-12-17T10:04:00+0000", customer: { id: "555", username: "cafe.x" } },
      { id: "c2", updatedTime: "2026-12-16T09:00:00+0000", customer: null },
    ]);
  });
  it("survives garbage", () => {
    expect(parseConversations(null)).toEqual([]);
    expect(parseConversations({ data: "x" })).toEqual([]);
  });
});

describe("parseMessages", () => {
  it("orders oldest first, marks ours, fills attachments, skips invalid items", () => {
    const m = parseMessages(msgPayload);
    expect(m.map((x) => x.id)).toEqual(["m1", "m2", "m3", "m4"]);
    expect(m[2]!.fromUs).toBe(true);
    expect(m[1]!.text).toMatch(/attachment/);
    expect(m[0]!.at).toBe("2026-12-17T10:00:00.000Z");
  });
  it("accepts the /messages edge shape too", () => {
    expect(parseMessages({ data: msgPayload.messages.data }).length).toBe(4);
  });
});

describe("who spoke last", () => {
  const m = parseMessages(msgPayload);
  it("customer after our reply", () => {
    expect(lastSpeaker(m)).toBe("customer");
    expect(unansweredCustomerMessages(m).map((x) => x.id)).toEqual(["m4"]);
    expect(lastCustomerMessageAt(m)).toBe("2026-12-17T10:04:00.000Z");
  });
  it("us when our message is the newest", () => {
    const ours = m.slice(0, 3);
    expect(lastSpeaker(ours)).toBe("us");
    expect(unansweredCustomerMessages(ours)).toEqual([]);
    expect(lastSpeaker([])).toBeNull();
  });
  it("needsDraft only for a new customer message on a bot thread", () => {
    expect(needsDraft({ status: "bot", lastHandledMessageId: null }, m)).toBe(true);
    expect(needsDraft({ status: "bot", lastHandledMessageId: "m4" }, m)).toBe(false);
    expect(needsDraft({ status: "needs_raed", lastHandledMessageId: null }, m)).toBe(false);
    expect(needsDraft({ status: "raed_handles", lastHandledMessageId: null }, m)).toBe(false);
    expect(needsDraft({ status: "bot", lastHandledMessageId: null }, m.slice(0, 3))).toBe(false);
  });
  it("conversationChanged compares Instagram's updated_time", () => {
    expect(conversationChanged("2026-12-17T10:04:00+0000", null)).toBe(true);
    expect(conversationChanged("2026-12-17T10:04:00+0000", "2026-12-17T10:04:00+0000")).toBe(false);
    expect(conversationChanged("2026-12-17T10:05:00+0000", "2026-12-17T10:04:00+0000")).toBe(true);
  });
});

describe("24 h window", () => {
  const at = "2026-12-17T10:00:00.000Z";
  const t0 = Date.parse(at);
  it("counts down from the customer's last message", () => {
    expect(windowRemainingMs(at, t0)).toBe(WINDOW_MS);
    expect(windowRemainingMs(at, t0 + 23 * 3600_000)).toBe(3600_000);
    expect(windowRemainingMs(at, t0 + WINDOW_MS)).toBe(0);
    expect(windowRemainingMs(at, t0 + WINDOW_MS + 1)).toBe(0);
  });
  it("is closed without a customer message", () => {
    expect(windowRemainingMs(null)).toBe(0);
    expect(windowRemainingMs("garbage")).toBe(0);
  });
});

describe("caps", () => {
  const base = { enabled: true, hourlyCap: 20, dailyCap: 150, usedHour: 0, usedDay: 0 };
  it("allows under both caps", () => expect(capAllows(base)).toEqual({ ok: true }));
  it("stops at the hourly cap", () => expect(capAllows({ ...base, usedHour: 20, usedDay: 20 })).toEqual({ ok: false, reason: "hourly_cap" }));
  it("stops at the daily cap", () => expect(capAllows({ ...base, usedHour: 3, usedDay: 150 })).toEqual({ ok: false, reason: "daily_cap" }));
  it("kill switch wins", () => expect(capAllows({ ...base, enabled: false })).toEqual({ ok: false, reason: "disabled" }));
  it("a cap of 0 blocks everything", () => expect(capAllows({ ...base, hourlyCap: 0 })).toEqual({ ok: false, reason: "hourly_cap" }));
  it("the day starts at midnight in Tunis (UTC+1)", () => {
    expect(tunisDayStart(new Date("2026-12-17T10:00:00Z"))).toBe("2026-12-16T23:00:00.000Z");
    expect(tunisDayStart(new Date("2026-12-17T23:30:00Z"))).toBe("2026-12-17T23:00:00.000Z");
  });
});

describe("parseDraftOutput", () => {
  it("reads a plain JSON object", () => {
    expect(parseDraftOutput('{"reply":"Ahla! Chnowa el business?","handoff":false,"reason":""}')).toEqual({ reply: "Ahla! Chnowa el business?", handoff: false, reason: "" });
  });
  it("reads a fenced or embedded object", () => {
    expect(parseDraftOutput('```json\n{"reply":"x","handoff":true,"reason":"wants to pay"}\n```').handoff).toBe(true);
    expect(parseDraftOutput('Here: {"reply":"y","handoff":false,"reason":""} done').reply).toBe("y");
  });
  it("falls back to a handoff on unusable output", () => {
    expect(parseDraftOutput("")).toEqual(FALLBACK_HANDOFF);
    expect(parseDraftOutput("just text")).toEqual(FALLBACK_HANDOFF);
    expect(parseDraftOutput('{"reply":"","handoff":false}')).toMatchObject({ handoff: true, reason: "empty_reply" });
  });
});

describe("«محادثات قديمة»: one reply to copy per conversation left unanswered", () => {
  const now = Date.parse("2026-12-17T12:00:00Z");
  const at = (msAgo: number) => new Date(now - msAgo).toISOString();
  const said = (fromUs: boolean, msAgo: number): IgMessage => ({ id: `m${msAgo}`, text: "x", fromId: fromUs ? US : "555", fromUs, at: at(msAgo) });
  const t = (msAgo: number, over: Partial<{ status: string; oldReplyAt: string | null }> = {}) => ({ status: "bot", lastCustomerMessageAt: at(msAgo), oldReplyAt: null, ...over });
  it("only once the 24 h window is closed and the customer had the last word", () => {
    expect(needsOldReply(t(WINDOW_MS + 60_000), [said(true, WINDOW_MS + 120_000), said(false, WINDOW_MS + 60_000)], now)).toBe(true);
    expect(needsOldReply(t(60_000), [said(false, 60_000)], now)).toBe(false);
    expect(needsOldReply(t(WINDOW_MS + 60_000), [said(false, WINDOW_MS + 60_000), said(true, WINDOW_MS)], now)).toBe(false);
    expect(needsOldReply(t(WINDOW_MS + 60_000), [], now)).toBe(false);
  });
  it("never twice, never for Raed's conversations, never older than 60 days", () => {
    const m = [said(false, WINDOW_MS + 60_000)];
    expect(needsOldReply(t(WINDOW_MS + 60_000, { oldReplyAt: at(1000) }), m, now)).toBe(false);
    expect(needsOldReply(t(WINDOW_MS + 60_000, { status: "needs_raed" }), m, now)).toBe(false);
    expect(needsOldReply(t(WINDOW_MS + 60_000, { status: "raed_handles" }), m, now)).toBe(false);
    expect(needsOldReply(t(OLD_REPLY_MAX_AGE_MS + 60_000), [said(false, OLD_REPLY_MAX_AGE_MS + 60_000)], now)).toBe(false);
  });
});

describe("the personal sign-up link", () => {
  it("reads the conversation code from the cookie, then from the account's saved value", () => {
    expect(signupCodeOf(" AbCd2345Ef ")).toBe("abcd2345ef");
    expect(signupCodeOf(undefined, null, "abcd2345")).toBe("abcd2345");
    expect(signupCodeOf("bad code!", "abcd2345")).toBe("abcd2345");
    expect(signupCodeOf("short", 12345678, { code: "abcd2345" })).toBeNull();
    expect(signupCodeOf("a".repeat(17))).toBeNull();
    expect(signupUrl("https://vayro.tn", "abcd2345")).toBe("https://vayro.tn/s/abcd2345");
  });
  it("an ONBOARDING note is for the concierge, not a call for Raed", () => {
    expect(isOnboardingHandoff("ONBOARDING: logo reçu, couleur rouge")).toBe(true);
    expect(isOnboardingHandoff("  onboarding : manque le lien Maps")).toBe(true);
    expect(isOnboardingHandoff("wants to pay")).toBe(false);
    expect(isOnboardingHandoff(null)).toBe(false);
  });
});
