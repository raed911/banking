import { describe, expect, it } from "vitest";
import {
  CONTAINER_TIMEOUT_MS, MAX_ATTEMPTS, MISSED_SLOT_ERROR, MISSED_SLOT_MS, RETRY_WINDOW_MS, TOKEN_ERROR,
  afterContainerFailure, afterStartFailure, classifyProblem, cleanError, containerStep, findOurPost, isDue, isImagePath, isMissedSlot, parsePosts, pickDue, queueSummary,
  type Post,
} from "./publish-core";

const NOW = Date.parse("2026-12-17T18:00:00Z");
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();
const MIN = 60_000, HOUR = 3_600_000;
const TOKEN = "EAAG-system-user-token-0123456789abcdefghijklmnopqrstuvwxyz";
const SIGNED = "https://tosdplimvzlzcooxxezx.supabase.co/storage/v1/object/sign/studio/out/vayro-d6.mp4?token=eyJhbGciOiJIUzI1NiJ9.c2lnbmVk.c2lnbmF0dXJl";

describe("the slot", () => {
  it("is missed only when more than 12 h in the past", () => {
    expect(isMissedSlot(iso(MISSED_SLOT_MS), NOW)).toBe(false);
    expect(isMissedSlot(iso(MISSED_SLOT_MS + 1), NOW)).toBe(true);
    expect(isMissedSlot(iso(-HOUR), NOW)).toBe(false);
    expect(isMissedSlot("not a date", NOW)).toBe(false);
  });
  it("is due once reached, while still waiting, and not missed", () => {
    expect(isDue({ status: "scheduled", publish_at: iso(0) }, NOW)).toBe(true);
    expect(isDue({ status: "scheduled", publish_at: iso(MIN) }, NOW)).toBe(true);
    expect(isDue({ status: "scheduled", publish_at: iso(-MIN) }, NOW)).toBe(false);
    expect(isDue({ status: "scheduled", publish_at: iso(13 * HOUR) }, NOW)).toBe(false);
    for (const status of ["processing", "published", "failed", "cancelled"]) expect(isDue({ status, publish_at: iso(MIN) }, NOW)).toBe(false);
  });
  it("starts the earliest due reel, one at a time", () => {
    const rows = [
      { name: "later", status: "scheduled", publish_at: iso(MIN) },
      { name: "future", status: "scheduled", publish_at: iso(-MIN) },
      { name: "earliest", status: "scheduled", publish_at: iso(2 * HOUR) },
      { name: "missed", status: "scheduled", publish_at: iso(20 * HOUR) },
      { name: "busy", status: "processing", publish_at: iso(3 * HOUR) },
      { name: "cancelled", status: "cancelled", publish_at: iso(4 * HOUR) },
    ];
    expect(pickDue(rows, NOW)?.name).toBe("earliest");
    expect(pickDue(rows.filter((r) => r.name !== "earliest" && r.name !== "later"), NOW)).toBeNull();
    expect(pickDue([], NOW)).toBeNull();
  });
});

describe("Instagram's refusals", () => {
  it("permission and token errors (#10, #200-299, 190) say the token must be replaced, with Meta's code", () => {
    for (const [code, message] of [[10, "(#10) Application does not have permission for this action"], [200, "API access blocked."], [270, "(#270) This Ads API request is not allowed"], [190, "Error validating access token: Session has expired"], [3, "(#3) Application does not have the capability to make this API call."]] as const) {
      const f = classifyProblem({ message, code, status: 400 });
      expect(f.kind).toBe("permission");
      expect(f.text.startsWith(`${TOKEN_ERROR}: `)).toBe(true);
      expect(f.text).toContain(`code ${code}`);
    }
  });
  it("passing errors (unknown, service, rate limits, not ready, no answer) are tried again", () => {
    const passing = [
      { message: "An unexpected error has occurred. Please retry your request later.", code: 2, status: 500 },
      { message: "An unknown error occurred", code: 1, status: 500 },
      { message: "(#4) Application request limit reached", code: 4, status: 400 },
      { message: "(#17) User request limit reached", code: 17, status: 400 },
      { message: "(#32) Page request limit reached", code: 32, status: 400 },
      { message: "Calls within one hour exceeded", code: 613, status: 400 },
      { message: "Media ID is not available", code: 9007, subcode: 2207027, status: 400 },
      { message: "The media could not be fetched from this uri", code: 9004, subcode: 2207052, status: 400 },
      { message: "Instagram server error", code: 100, subcode: 2207001, status: 400 },
      { message: "graph_502", status: 502 },
      { message: "too many", status: 429 },
    ];
    for (const p of passing) expect(classifyProblem(p).kind).toBe("transient");
    expect(classifyProblem({ noAnswer: "timeout" })).toEqual({ kind: "transient", text: "no answer from Instagram (timeout)" });
    expect(classifyProblem({ noAnswer: "network_error" }).text).toBe("no answer from Instagram (network error)");
  });
  it("anything else ends the reel, with Meta's code, subcode and message", () => {
    const f = classifyProblem({ message: "The video format is not supported. Please check spec for supported video formats", code: 352, subcode: 2207026, status: 400 });
    expect(f).toEqual({ kind: "fatal", text: "The video format is not supported. Please check spec for supported video formats [code 352, subcode 2207026, http 400]" });
    expect(classifyProblem({ message: "You reached maximum number of posts that is allowed to be published by Content Publishing API", code: 9, subcode: 2207042, status: 400 }).kind).toBe("fatal");
    expect(classifyProblem({ message: "Invalid parameter", code: 100, status: 400 }).kind).toBe("fatal");
  });
  it("never keeps a token or a signed URL, even when Meta echoes them", () => {
    const f = classifyProblem({ message: `The media could not be fetched from this uri: ${SIGNED} (token ${TOKEN})`, code: 9004, subcode: 2207052, status: 400 }, [TOKEN, SIGNED]);
    expect(f.text).not.toContain(TOKEN);
    expect(f.text).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(f.text).not.toContain("supabase.co");
    expect(cleanError(`see ${SIGNED} now`)).toBe("see [url] now");
    expect(cleanError("x?access_token=abc123456&y=1 token=zzzzzz")).toBe("x?access_token=[hidden]&y=1 token=[hidden]");
    expect(cleanError("a".repeat(900))).toHaveLength(500);
  });
});

describe("what happens to a reel after a problem", () => {
  const passing = { kind: "transient" as const, text: "no answer from Instagram (timeout)" };
  it("before its container exists: back in the queue, 3 containers at most", () => {
    expect(afterStartFailure(passing, 1)).toEqual({ status: "scheduled", error: passing.text });
    expect(afterStartFailure(passing, MAX_ATTEMPTS - 1).status).toBe("scheduled");
    expect(afterStartFailure(passing, MAX_ATTEMPTS)).toEqual({ status: "failed", error: `${passing.text} (after 3 attempts)` });
    expect(afterStartFailure({ kind: "permission", text: `${TOKEN_ERROR}: x` }, 1)).toEqual({ status: "failed", error: `${TOKEN_ERROR}: x` });
    expect(afterStartFailure({ kind: "fatal", text: "bad video" }, 1)).toEqual({ status: "failed", error: "bad video" });
  });
  it("once its container exists: never back in the queue (no second container), tried again for 2 h", () => {
    expect(afterContainerFailure(passing, iso(10 * MIN), NOW)).toEqual({ status: "processing", error: passing.text });
    const late = afterContainerFailure(passing, iso(RETRY_WINDOW_MS + 1), NOW);
    expect(late.status).toBe("failed");
    expect(late.error).toContain("check the account before rescheduling");
    expect(afterContainerFailure({ kind: "permission", text: TOKEN_ERROR }, iso(MIN), NOW)).toEqual({ status: "failed", error: TOKEN_ERROR });
    expect(afterContainerFailure({ kind: "fatal", text: "gone" }, iso(MIN), NOW).status).toBe("failed");
  });
});

describe("the container's status", () => {
  const reel = { publish_at: iso(10 * MIN), started_at: iso(5 * MIN) };
  it("FINISHED → publish; PUBLISHED → already published (never again)", () => {
    expect(containerStep(reel, "FINISHED", "Finished: Media has been uploaded and it is ready to be published.", NOW)).toEqual({ do: "publish" });
    expect(containerStep(reel, "PUBLISHED", "Published", NOW)).toEqual({ do: "published" });
  });
  it("ERROR / EXPIRED → failed with Instagram's reason", () => {
    expect(containerStep(reel, "ERROR", "Error: Media upload has failed with error code 2207026", NOW)).toEqual({ do: "fail", error: "container ERROR: Error: Media upload has failed with error code 2207026" });
    expect(containerStep(reel, "EXPIRED", null, NOW)).toEqual({ do: "fail", error: "container EXPIRED" });
  });
  it("IN_PROGRESS → wait, and fail 30 min after the start", () => {
    expect(containerStep(reel, "IN_PROGRESS", "In Progress", NOW)).toEqual({ do: "wait" });
    expect(containerStep({ ...reel, started_at: iso(CONTAINER_TIMEOUT_MS + 1) }, "IN_PROGRESS", null, NOW)).toEqual({ do: "fail", error: "container still IN_PROGRESS 30 min after the start" });
    expect(containerStep(reel, undefined, undefined, NOW)).toEqual({ do: "wait" });
  });
  it("a ready reel whose slot is more than 12 h in the past is not published", () => {
    expect(containerStep({ publish_at: iso(MISSED_SLOT_MS + MIN), started_at: iso(MIN) }, "FINISHED", null, NOW)).toEqual({ do: "fail", error: MISSED_SLOT_ERROR });
  });
});

describe("a publish whose answer was lost", () => {
  const caption = "VAYRO · la carte fidélité\n\n#tunis #fidelite";
  const reel = { caption, started_at: iso(10 * MIN) };
  const post = (over: Partial<Post>): Post => ({ id: "M1", caption, timestamp: iso(5 * MIN), permalink: "https://www.instagram.com/reel/abc/", mediaProductType: "REELS", ...over });
  it("is found among the latest posts by its caption, after its start", () => {
    expect(findOurPost([post({ id: "OLD", caption: "other" }), post({ caption: "  VAYRO · la carte fidélité #tunis   #fidelite " })], reel, new Set())?.id).toBe("M1");
  });
  it("is never confused with an older post, another reel's post, or a post that is not a reel", () => {
    expect(findOurPost([post({ timestamp: iso(30 * MIN) })], reel, new Set())).toBeNull();
    expect(findOurPost([post({})], reel, new Set(["M1"]))).toBeNull();
    expect(findOurPost([post({ mediaProductType: "FEED" })], reel, new Set())).toBeNull();
    // a queued picture is looked for among the feed posts, never among the reels
    expect(findOurPost([post({ mediaProductType: "FEED" })], { ...reel, video_path: "out/post.jpg" }, new Set())?.id).toBe("M1");
    expect(findOurPost([post({})], { ...reel, video_path: "out/post.jpg" }, new Set())).toBeNull();
    expect(isImagePath("out/a.JPG") && isImagePath("out/a.jpeg") && !isImagePath("out/a.mp4") && !isImagePath("out/a.png") && !isImagePath(null)).toBe(true);
    expect(findOurPost([post({ timestamp: null })], reel, new Set())).toBeNull();
    expect(findOurPost([post({})], { caption, started_at: null }, new Set())).toBeNull();
  });
  it("reads Instagram's list safely", () => {
    expect(parsePosts({ data: [{ id: "1", caption: "a", timestamp: "2026-12-17T17:55:00+0000", permalink: "p", media_product_type: "REELS" }, { caption: "no id" }, null, 5] }))
      .toEqual([{ id: "1", caption: "a", timestamp: "2026-12-17T17:55:00+0000", permalink: "p", mediaProductType: "REELS" }]);
    expect(parsePosts(null)).toEqual([]);
    expect(parsePosts({ data: "x" })).toEqual([]);
  });
});

describe("queue summary (diagnosis)", () => {
  it("counts per status, the next slot, what is being published and the last outcomes", () => {
    const row = (name: string, status: string, over: Record<string, unknown> = {}) => ({ name, status, publish_at: iso(0), started_at: null, published_at: null, permalink: null, error: null, attempts: 0, container_id: null, updated_at: iso(0), ...over });
    const s = queueSummary([
      row("d7", "scheduled", { publish_at: iso(-2 * HOUR) }),
      row("d8", "scheduled", { publish_at: iso(-26 * HOUR) }),
      row("d6", "processing", { started_at: iso(3 * MIN), attempts: 1, container_id: "C6" }),
      row("d5", "published", { published_at: iso(HOUR), permalink: "https://www.instagram.com/reel/d5/" }),
      row("d4", "failed", { error: MISSED_SLOT_ERROR, updated_at: iso(2 * HOUR) }),
    ], NOW);
    expect(s.counts).toEqual({ scheduled: 2, processing: 1, published: 1, failed: 1, cancelled: 0 });
    expect(s.next_due).toEqual({ name: "d7", publish_at: iso(-2 * HOUR), due_in_minutes: 120 });
    expect(s.processing).toEqual([{ name: "d6", started_at: iso(3 * MIN), attempts: 1, has_container: true, error: null }]);
    expect(s.last_published).toEqual([{ name: "d5", published_at: iso(HOUR), permalink: "https://www.instagram.com/reel/d5/" }]);
    expect(s.last_failed[0]).toMatchObject({ name: "d4", error: MISSED_SLOT_ERROR });
    expect(queueSummary([], NOW)).toMatchObject({ next_due: null, processing: [], last_published: [], last_failed: [] });
  });
});
