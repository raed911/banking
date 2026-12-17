import { describe, expect, it } from "vitest";
import {
  ATTACHMENT_TEXT, BACKOFF, backoffMs, changedSince, channelPollState, diagnosisPending, failureKind, formatReport, needsNextPage, needsReply,
  nextCursor, parseConversationList, parseSubscribedApps, parseThreadMessages, planMessages, pollCutoff, readStopsChannel, scopeReport,
  sendStopsChannel, subscriptionCheckDue, toInboundEvent, type PolledMessage, type StoredMessage,
} from "./poll-core";
import { merchantReadiness, subscriptionEntitled } from "./entitlement";

const PAGE = "1706601755872549";
const IG = "17841464922346341";
const NOW = Date.parse("2026-12-17T12:00:00Z");
const at = (msAgo: number) => new Date(NOW - msAgo).toISOString();
const msg = (id: string, msAgo: number, fromUs: boolean, text = "Salam"): PolledMessage => ({ id, text, fromId: fromUs ? PAGE : "PSID1", fromUs, at: at(msAgo) });

describe("Graph payloads", () => {
  it("lists Messenger conversations with the customer, and the next page's cursor only when there is one", () => {
    const r = parseConversationList({
      data: [
        { id: "t_1", updated_time: "2026-12-17T11:59:00+0000", participants: { data: [{ id: "PSID1", name: "Amira" }, { id: PAGE, name: "Atelier" }] } },
        { id: "t_2", updated_time: "bad", participants: { data: [{ id: PAGE }] } },
        { updated_time: "2026-12-17T11:00:00+0000" },
      ],
      paging: { cursors: { after: "QVFI" }, next: "https://graph.facebook.com/next" },
    }, [PAGE]);
    expect(r.conversations).toEqual([
      { id: "t_1", updatedTime: "2026-12-17T11:59:00.000Z", customerId: "PSID1" },
      { id: "t_2", updatedTime: null, customerId: null },
    ]);
    expect(r.after).toBe("QVFI");
    expect(parseConversationList({ data: [], paging: { cursors: { after: "x" } } }, [PAGE]).after).toBeNull();
  });

  it("reads Instagram messages oldest first, knows the account's own messages and describes attachments", () => {
    const out = parseThreadMessages({ id: "c", messages: { data: [
      { id: "m3", message: "", from: { id: "IGSID", username: "client" }, created_time: "2026-12-17T11:00:05+0000" },
      { id: "m2", message: "Ahla!", from: { id: IG, username: "atelier" }, created_time: "2026-12-17T11:00:02+0000" },
      { id: "m1", message: " Bonjour ", from: { id: "IGSID" }, created_time: "2026-12-17T11:00:00+0000" },
      { id: "bad", message: "x", created_time: "2026-12-17T11:00:00+0000" },
    ] } }, [IG, PAGE]);
    expect(out.map((m) => [m.id, m.fromUs, m.text])).toEqual([["m1", false, "Bonjour"], ["m2", true, "Ahla!"], ["m3", false, ATTACHMENT_TEXT]]);
  });

  it("never takes the Instagram account itself for the customer (matched by id or by its username)", () => {
    const r = parseConversationList({ data: [{ id: "c1", updated_time: "2026-12-17T11:00:00+0000", participants: { data: [
      { id: "OTHER-ID-OF-US", username: "Atelier_Beaute_NassymaHalima" }, { id: "IGSID", username: "client" },
    ] } }] }, [IG, PAGE], "atelier_beaute_nassymahalima");
    expect(r.conversations[0]!.customerId).toBe("IGSID");
    const m = parseThreadMessages({ messages: { data: [{ id: "x", message: "Ahla", from: { id: "OTHER-ID-OF-US", username: "atelier_beaute_nassymahalima" }, created_time: "2026-12-17T11:00:00+0000" }] } }, [IG, PAGE], "atelier_beaute_nassymahalima");
    expect(m[0]!.fromUs).toBe(true);
  });

  it("keeps Meta's order for messages of the same second", () => {
    const out = parseThreadMessages({ messages: { data: [
      { id: "b", message: "2", from: { id: "U" }, created_time: "2026-12-17T11:00:00+0000" },
      { id: "a", message: "1", from: { id: "U" }, created_time: "2026-12-17T11:00:00+0000" },
    ] } }, [PAGE]);
    expect(out.map((m) => m.id)).toEqual(["a", "b"]);
  });

  it("turns a polled message into exactly the webhook's event shape", () => {
    expect(toInboundEvent({ platform: "instagram", external_id: IG }, "IGSID", { id: "mid1", text: "Salam", fromId: "IGSID", fromUs: false, at: "2026-12-17T11:00:00.000Z" }))
      .toEqual({ platform: "instagram", accountId: IG, userId: "IGSID", mid: "mid1", text: "Salam", echo: false, at: new Date("2026-12-17T11:00:00.000Z") });
    const echo = toInboundEvent({ platform: "facebook", external_id: PAGE }, "PSID1", msg("m9", 0, true));
    expect(echo).toMatchObject({ accountId: PAGE, userId: "PSID1", echo: true });
    expect(echo.appId).toBeUndefined();
  });

  it("reads the page's app subscriptions", () => {
    const payload = { data: [{ id: "OTHER", name: "Inbox", subscribed_fields: ["messages"] }, { id: "APP", name: "VAYRO", subscribed_fields: ["messages", "message_echoes"] }] };
    expect(parseSubscribedApps(payload, "APP")).toMatchObject({ ours: true, messages: true, fields: ["messages", "message_echoes"] });
    expect(parseSubscribedApps({ data: [{ id: "APP", subscribed_fields: ["feed"] }] }, "APP")).toMatchObject({ ours: true, messages: false });
    expect(parseSubscribedApps({ data: [] }, "APP")).toMatchObject({ ours: false, messages: false, fields: [] });
  });
});

describe("what is new: cutoff, changed conversations and the cursor", () => {
  it("never goes before poll_since nor before the switch-on", () => {
    expect(pollCutoff(at(600_000), at(60_000))).toBe(NOW - 60_000);
    expect(pollCutoff(at(60_000), null)).toBe(NOW - 60_000);
    expect(pollCutoff(null, null)).toBe(Number.POSITIVE_INFINITY);
  });

  it("keeps the conversations changed since the cursor, oldest change first", () => {
    const convs = [
      { id: "new", updatedTime: at(10_000), customerId: "a" },
      { id: "mid", updatedTime: at(50_000), customerId: "b" },
      { id: "seen", updatedTime: at(120_000), customerId: "c" },
      { id: "none", updatedTime: null, customerId: "d" },
    ];
    expect(changedSince(convs, NOW - 100_000).map((c) => c.id)).toEqual(["mid", "new"]);
    expect(needsNextPage(convs.slice(0, 2), "after", NOW - 100_000)).toBe(true);
    expect(needsNextPage(convs.slice(0, 3), "after", NOW - 100_000)).toBe(false);
    expect(needsNextPage(convs.slice(0, 2), null, NOW - 100_000)).toBe(false);
  });

  it("advances the cursor only over fully handled conversations", () => {
    expect(nextCursor([{ updatedTime: at(30_000), done: true }, { updatedTime: at(20_000), done: true }], at(90_000))).toBe(at(20_000));
    // the second one was deferred: the cursor stops before it, the third is read again next run
    expect(nextCursor([{ updatedTime: at(30_000), done: true }, { updatedTime: at(20_000), done: false }, { updatedTime: at(10_000), done: true }], at(90_000))).toBe(at(30_000));
    // same second as the open one: not committed (it would hide the open one)
    expect(nextCursor([{ updatedTime: at(20_000), done: true }, { updatedTime: at(20_000), done: false }], at(90_000))).toBe(at(90_000));
    expect(nextCursor([], null)).toBeNull();
    expect(nextCursor([{ updatedTime: at(20_000), done: false }], null)).toBeNull();
  });
});

describe("planMessages (dedupe decision)", () => {
  const cutoffMs = NOW - 600_000;
  const plan = (messages: PolledMessage[], stored: StoredMessage[] = []) => planMessages(messages, { cutoffMs, nowMs: NOW, stored }).map((p) => [p.msg.id, p.action]);

  it("stores new customer messages, never the ones before the cutoff or already stored by id", () => {
    const stored: StoredMessage[] = [{ external_id: "m2", direction: "in", author: "customer", body: "x", created_at: at(300_000) }];
    expect(plan([msg("m0", 900_000, false), msg("m2", 300_000, false), msg("m3", 120_000, false)], stored)).toEqual([["m0", "old"], ["m2", "known"], ["m3", "inbound"]]);
  });

  it("recognises a message the webhook stored with a millisecond time (same text, same second)", () => {
    const stored: StoredMessage[] = [{ external_id: "webhook-id", direction: "in", author: "customer", body: "salam  ", created_at: new Date(NOW - 120_000 + 800).toISOString() }];
    expect(plan([msg("graph-id", 120_000, false, "Salam")], stored)).toEqual([["graph-id", "known"]]);
    // a different text is another message
    expect(plan([msg("graph-id", 120_000, false, "Bonjour")], stored)).toEqual([["graph-id", "inbound"]]);
  });

  it("never mistakes our own reply for a person of the business", () => {
    const stored: StoredMessage[] = [
      { external_id: "m_reply", direction: "out", author: "assistant", body: "Ahla! Brushing 20 DT", created_at: at(170_000) },
      { external_id: null, direction: "out", author: "assistant", body: "Nhar el khmis?", created_at: at(85_000) },
    ];
    expect(plan([msg("m1", 200_000, false), msg("m_reply", 175_000, true, "Ahla! Brushing 20 DT"), msg("m2", 100_000, false), msg("m_x", 90_000, true, "Nhar el khmis?")], stored))
      .toEqual([["m1", "inbound"], ["m_reply", "known"], ["m2", "inbound"], ["m_x", "own_echo"]]);
  });

  it("lets Meta's automatic replies pass, waits on a fresh unknown page message, and sees a person answering in Meta's inbox", () => {
    expect(plan([msg("c1", 300_000, false), msg("auto", 298_000, true, "Merci, on vous répond vite")])).toEqual([["c1", "inbound"], ["auto", "automation"]]);
    expect(plan([msg("c1", 100_000, false), msg("p1", 30_000, true, "Oui bien sûr")])).toEqual([["c1", "inbound"], ["p1", "defer"]]);
    expect(plan([msg("c1", 300_000, false), msg("p1", 200_000, true, "Oui bien sûr")])).toEqual([["c1", "inbound"], ["p1", "staff"]]);
  });

  it("matches one stored reply to one message only", () => {
    const stored: StoredMessage[] = [{ external_id: null, direction: "out", author: "assistant", body: "Merci", created_at: at(200_000) }];
    expect(plan([msg("c1", 300_000, false), msg("p1", 200_000, true, "Merci"), msg("c2", 150_000, false), msg("p2", 120_000, true, "Merci")], stored).map((x) => x[1]))
      .toEqual(["inbound", "own_echo", "inbound", "staff"]);
  });
});

describe("needsReply", () => {
  const base = { status: "bot", last_inbound_at: at(60_000), answered_inbound_at: null };
  const cutoff = NOW - 600_000;
  it("answers a waiting customer once", () => {
    expect(needsReply(base, cutoff, NOW)).toBe(true);
    expect(needsReply({ ...base, answered_inbound_at: base.last_inbound_at }, cutoff, NOW)).toBe(false);
    expect(needsReply({ ...base, answered_inbound_at: at(120_000) }, cutoff, NOW)).toBe(true);
  });
  it("never the old backlog, outside the 24 h window, a human's conversation, or a message still settling", () => {
    expect(needsReply({ ...base, last_inbound_at: at(700_000) }, cutoff, NOW)).toBe(false);
    expect(needsReply({ ...base, last_inbound_at: at(24 * 3600_000 - 60_000) }, 0, NOW)).toBe(false);
    expect(needsReply({ ...base, status: "human" }, cutoff, NOW)).toBe(false);
    expect(needsReply({ ...base, last_inbound_at: at(1_000) }, cutoff, NOW)).toBe(false);
    expect(needsReply({ ...base, last_inbound_at: null }, cutoff, NOW)).toBe(false);
  });
});

describe("errors and back-off", () => {
  it("classifies Meta's codes", () => {
    for (const code of [4, 17, 32, 613, 80006]) expect(failureKind({ code, status: 400 })).toBe("rate_limit");
    for (const code of [10, 200, 230]) expect(failureKind({ code, status: 403 })).toBe("permission");
    expect(failureKind({ code: 190, subcode: 463, status: 400 })).toBe("token");
    expect(failureKind({ code: 368, status: 400 })).toBe("blocked");
    expect(failureKind(null)).toBe("transient");
    expect(failureKind({ code: 2, status: 500 })).toBe("transient");
    expect(failureKind({ code: undefined, status: 502 })).toBe("transient");
    expect(failureKind({ code: 100, status: 400 })).toBe("other");
  });

  it("backs off longer after each failure, within bounds", () => {
    expect(backoffMs("rate_limit", 1)).toBe(15 * 60_000);
    expect(backoffMs("rate_limit", 2)).toBe(30 * 60_000);
    expect(backoffMs("rate_limit", 50)).toBe(BACKOFF.rate_limit.maxMs);
    expect(backoffMs("token", 1)).toBe(6 * 3600_000);
    expect(backoffMs("transient", 0)).toBe(2 * 60_000);
  });

  it("stops the channel for limits, blocks, permissions and tokens; not for one unavailable recipient or one lost answer", () => {
    expect(readStopsChannel("rate_limit") && readStopsChannel("permission") && readStopsChannel("token") && readStopsChannel("transient")).toBe(true);
    expect(readStopsChannel("other")).toBe(false);
    expect([sendStopsChannel("rate_limit"), sendStopsChannel("blocked"), sendStopsChannel("token"), sendStopsChannel("permission")]).toEqual([true, true, true, true]);
    expect([sendStopsChannel("other"), sendStopsChannel("transient")]).toEqual([false, false]);
  });

  it("leaves a channel alone during its back-off, starts it once, then polls it", () => {
    expect(channelPollState({ poll_since: at(60_000), poll_backoff_until: new Date(NOW + 60_000).toISOString() }, NOW)).toBe("backoff");
    expect(channelPollState({ poll_since: null, poll_backoff_until: at(1) }, NOW)).toBe("init");
    expect(channelPollState({ poll_since: at(60_000), poll_backoff_until: null }, NOW)).toBe("poll");
    expect(subscriptionCheckDue(null, NOW)).toBe(true);
    expect(subscriptionCheckDue(at(3600_000), NOW)).toBe(false);
    expect(subscriptionCheckDue(at(25 * 3600_000), NOW)).toBe(true);
  });
});

describe("who is polled and answered", () => {
  const sub = { status: "active", trial_ends_at: null, current_period_end: new Date(NOW + 86400_000).toISOString() };
  const ok = { enabled: true, merchantStatus: "active", sub, planOn: true, replies: 10, cap: 800 };
  it("follows respondToConversation's rules", () => {
    expect(merchantReadiness(ok, NOW)).toEqual({ poll: true, reply: true, reason: "ok" });
    expect(merchantReadiness({ ...ok, enabled: false }, NOW).poll).toBe(false);
    expect(merchantReadiness({ ...ok, planOn: false }, NOW)).toMatchObject({ poll: false, reason: "no_plan" });
    expect(merchantReadiness({ ...ok, replies: 800 }, NOW)).toEqual({ poll: true, reply: false, reason: "cap_reached" });
    expect(merchantReadiness({ ...ok, sub: { ...sub, current_period_end: new Date(NOW - 4 * 86400_000).toISOString() } }, NOW).reason).toBe("not_entitled");
    expect(subscriptionEntitled({ status: "trialing", trial_ends_at: new Date(NOW + 1000).toISOString(), current_period_end: null }, NOW)).toBe(true);
  });
});

describe("diagnosis", () => {
  it("tells what the connect flow's scopes allow: messages yes, comments no", () => {
    const scopes = ["pages_show_list", "pages_messaging", "pages_manage_metadata", "pages_read_engagement", "instagram_basic", "instagram_manage_messages", "business_management"];
    const granular = [{ scope: "pages_messaging", target_ids: [PAGE] }, { scope: "instagram_manage_messages", target_ids: ["999"] }];
    const fb = scopeReport("facebook", scopes, granular, [PAGE, PAGE]);
    expect(fb.messaging.ok).toBe(true);
    expect(fb.per_scope.pages_messaging).toBe("granted for this account");
    expect(fb.comments.facebook_reply).toMatchObject({ ok: false, missing: ["pages_manage_engagement"] });
    const ig = scopeReport("instagram", scopes, granular, [IG, PAGE]);
    expect(ig.messaging.ok).toBe(true);
    expect(ig.per_scope.instagram_manage_messages).toBe("granted for OTHER accounts only");
    expect(ig.comments.instagram_read_and_reply).toMatchObject({ ok: false, missing: ["instagram_manage_comments"] });
  });

  it("is pending only when asked after the last report", () => {
    expect(diagnosisPending({ diagnose_requested_at: at(10), last_diagnosis_at: null })).toBe(true);
    expect(diagnosisPending({ diagnose_requested_at: at(10), last_diagnosis_at: at(0) })).toBe(false);
    expect(diagnosisPending({ diagnose_requested_at: at(0), last_diagnosis_at: at(10) })).toBe(true);
    expect(diagnosisPending({ diagnose_requested_at: null, last_diagnosis_at: null })).toBe(false);
  });

  it("never prints a token", () => {
    const token = "EAAGsecretPageToken123";
    const text = formatReport("t", [
      { step: "debug", ok: true, answer: { access_token: token, data: { input_token: token, note: `x${token}y`, scopes: ["a"] } } },
      { step: `error with ${token}`, ok: false, answer: `failed for ${token}` },
    ], [token]);
    expect(text).not.toContain(token);
    expect(text).toContain("[hidden]");
    expect(text).toContain('"scopes"');
  });
});
