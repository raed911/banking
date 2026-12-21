import { describe, expect, it } from "vitest";
import {
  MAX_DELAY_MS, MIN_DELAY_MS, MIN_GAP_MS, PRIVATE_REPLY_MS, commentsToTake, dueAt, hasLink, mayAnswer, parseCommentDecision, parseComments, parsePosts,
  privateReplyOpen, stopsCommentReplies,
} from "./comments-core";
import { COMMENT_SCHEMA, commentMessage, commentSystemPrompt } from "./prompt";

const NOW = Date.parse("2026-12-21T16:00:00Z");
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();
const MIN = 60_000, DAY = 24 * 3_600_000;
const OURS = { id: "17841413759076643", username: "vayrocard.company" };

describe("reading Instagram", () => {
  it("parses posts", () => {
    const p = parsePosts({ data: [{ id: "1", caption: "Reel", permalink: "https://x", timestamp: "2026-12-20T18:00:00+0000", comments_count: 3 }, { caption: "no id" }] });
    expect(p).toEqual([{ id: "1", caption: "Reel", permalink: "https://x", at: "2026-12-20T18:00:00.000Z", comments: 3 }]);
  });
  it("keeps other people's comments, drops ours, and sees our replies under them", () => {
    const c = parseComments({ data: [
      { id: "a", text: " Prix ? ", timestamp: iso(10 * MIN), username: "cafe.sousse", from: { id: "9", username: "cafe.sousse" } },
      { id: "b", text: "merci", timestamp: iso(5 * MIN), username: "vayrocard.company", from: { id: OURS.id } },
      { id: "c", text: "top", timestamp: iso(MIN), username: "x", replies: { data: [{ username: "VayroCard.Company" }] } },
      { id: "d", text: "no time" },
    ] }, "m1", OURS);
    expect(c.map((x) => [x.id, x.text, x.answeredByUs, x.mediaId])).toEqual([["a", "Prix ?", false, "m1"], ["c", "top", true, "m1"]]);
  });
});

describe("which comments are answered", () => {
  const base = { mediaId: "m", username: "u", fromId: "1", answeredByUs: false };
  it("takes new, unanswered comments of the last 7 days only", () => {
    const list = [
      { ...base, id: "new", text: "info", at: iso(MIN) },
      { ...base, id: "known", text: "info", at: iso(MIN) },
      { ...base, id: "answered", text: "info", at: iso(MIN), answeredByUs: true },
      { ...base, id: "old", text: "info", at: iso(8 * DAY) },
      { ...base, id: "empty", text: "", at: iso(MIN) },
    ];
    expect(commentsToTake(list, new Set(["known"]), NOW).map((c) => c.id)).toEqual(["new"]);
  });
  it("waits a few minutes after the comment, always the same delay for one comment", () => {
    const at = iso(0);
    const d = Date.parse(dueAt("17900000000000001", at)) - NOW;
    expect(d).toBeGreaterThanOrEqual(MIN_DELAY_MS);
    expect(d).toBeLessThanOrEqual(MAX_DELAY_MS);
    expect(dueAt("17900000000000001", at)).toBe(dueAt("17900000000000001", at));
    expect(new Set(["1", "2", "3", "4", "5", "6"].map((id) => dueAt(id, at))).size).toBeGreaterThan(1);
  });
  it("paces the answers: hourly cap and a gap between two", () => {
    expect(mayAnswer({ answeredLastHour: 6, hourlyCap: 6, lastAnsweredAt: null }, NOW)).toEqual({ ok: false, reason: "hourly_cap" });
    expect(mayAnswer({ answeredLastHour: 1, hourlyCap: 6, lastAnsweredAt: iso(MIN_GAP_MS - 1) }, NOW)).toEqual({ ok: false, reason: "gap" });
    expect(mayAnswer({ answeredLastHour: 1, hourlyCap: 6, lastAnsweredAt: iso(MIN_GAP_MS) }, NOW).ok).toBe(true);
    expect(mayAnswer({ answeredLastHour: 0, hourlyCap: 0, lastAnsweredAt: null }, NOW).ok).toBe(false);
  });
  it("sends the private reply only within Instagram's 7 days", () => {
    expect(privateReplyOpen(iso(6 * DAY), NOW)).toBe(true);
    expect(privateReplyOpen(iso(PRIVATE_REPLY_MS), NOW)).toBe(false);
  });
});

describe("the model's answer", () => {
  it("reads a reply", () => {
    expect(parseCommentDecision('{"action":"reply","public_reply":"يعيشك ❤️ — merci","private_message":"","reason":"praise"}'))
      .toEqual({ action: "reply", publicReply: "يعيشك ❤️, merci", privateMessage: "", reason: "praise" });
  });
  it("never sends anything for skip, handoff, an empty reply or a broken answer", () => {
    expect(parseCommentDecision('{"action":"handoff","public_reply":"x","private_message":"y","reason":"complaint"}')).toMatchObject({ action: "handoff", publicReply: "", privateMessage: "" });
    expect(parseCommentDecision('{"action":"skip","public_reply":"x","private_message":"","reason":"tag"}')).toMatchObject({ action: "skip", publicReply: "" });
    expect(parseCommentDecision('{"action":"reply","public_reply":" ","private_message":"","reason":""}').action).toBe("handoff");
    expect(parseCommentDecision("not json").action).toBe("handoff");
    expect(parseCommentDecision('{"action":"post","public_reply":"x"}').action).toBe("handoff");
  });
  it("spots links (never in a public reply)", () => {
    expect(hasLink("Voir vayrocard.company/register")).toBe(true);
    expect(hasLink("https://x.y")).toBe(true);
    expect(hasLink("بعثتلك التفاصيل في message 📩")).toBe(false);
  });
  it("stops on refusals that mean the account cannot answer", () => {
    for (const code of [10, 190, 200, 4, 17, 32, 368, 613]) expect(stopsCommentReplies(code)).toBe(true);
    expect(stopsCommentReplies(100)).toBe(false);
    expect(stopsCommentReplies(undefined)).toBe(false);
  });
});

describe("the instructions", () => {
  it("carry the facts and the house rules", () => {
    const p = commentSystemPrompt("<vayro_facts>FACTS</vayro_facts>");
    expect(p).toContain("FACTS");
    expect(p).toContain("never «حريف»");
    expect(p).toContain("never «كارطة»");
    expect(p).toContain("No link");
    expect(commentMessage({ username: "cafe", text: "Prix?", at: "2026-12-21T15:00:00.000Z" }, { caption: "Reel padel" })).toContain("@cafe at 2026-12-21 15:00 UTC:\nPrix?");
    expect(COMMENT_SCHEMA.required).toEqual(["action", "public_reply", "private_message", "reason"]);
  });
});
