import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type Row } from "../../../tests/stubs/fake-db";

// ---- fakes: database, storage, credentials, Instagram (no network: nothing is ever published) ----
const US = "17841413759076643";
const TOKEN = "EAAG-system-user-token-0123456789abcdefghijklmnopqrstuvwxyz";
const SIGNATURE = "eyJhbGciOiJIUzI1NiJ9.c2lnbmVkLXVybA.c2lnbmF0dXJl";
const signedUrl = (path: string) => `https://tosdplimvzlzcooxxezx.supabase.co/storage/v1/object/sign/studio/${path}?token=${SIGNATURE}`;

const mocks = vi.hoisted(() => ({ loadCredentials: vi.fn(), client: null as unknown }));
vi.mock("@/lib/integrations", () => ({ loadCredentials: mocks.loadCredentials }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => mocks.client }));

import { runIgPublisher } from "./publish";
import { MISSED_SLOT_ERROR, TOKEN_ERROR } from "./publish-core";

const MIN = 60_000, HOUR = 3_600_000;
const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();
const CAPTION = "Ta carte fidélité dans le wallet ✨ #vayro";

let db: ReturnType<typeof fakeDb>;
const signed: { path: string; expiresIn: number }[] = [];
let storageFiles: Set<string>;

function setup(rows: Row[]) {
  db = fakeDb({ ig_publish_queue: rows, system_logs: [] });
  storageFiles = new Set(["out/vayro-d6.mp4", "out/vayro-d6-cover.jpg"]);
  mocks.client = {
    ...db.client,
    storage: {
      from: (bucket: string) => ({
        createSignedUrl: async (path: string, expiresIn: number) => {
          signed.push({ path, expiresIn });
          return bucket === "studio" && storageFiles.has(path)
            ? { data: { signedUrl: signedUrl(path) }, error: null }
            : { data: null, error: Object.assign(new Error("Object not found"), { status: 400 }) };
        },
      }),
    },
  };
}
const queue = () => db.tables.ig_publish_queue!;
const logs = () => db.tables.system_logs!;

function reel(over: Row = {}): Row {
  return {
    id: "r1", name: "d6-cafe", video_path: "out/vayro-d6.mp4", cover_path: "out/vayro-d6-cover.jpg", caption: CAPTION,
    publish_at: iso(MIN), status: "scheduled", container_id: null, media_id: null, permalink: null, error: null, attempts: 0,
    started_at: null, published_at: null, created_at: iso(HOUR), updated_at: iso(HOUR), ...over,
  };
}
/** A reel whose container was created 5 minutes ago (the previous runs). */
const processing = (over: Row = {}) => reel({ status: "processing", container_id: "C1", attempts: 1, started_at: iso(5 * MIN), updated_at: iso(3 * MIN), publish_at: iso(6 * MIN), ...over });

type Hit = { method: string; path: string; params: Record<string, string>; body: Record<string, unknown> | null; auth: string | null };
let hits: Hit[];
type Answer = Response | ((h: Hit) => Response | Promise<Response>);
let graph: Record<string, Answer>;
const json = (body: unknown, status = 200) => Response.json(body, { status });
const refusal = (message: string, code: number, subcode?: number, status = 400) => json({ error: { message, type: "OAuthException", code, ...(subcode ? { error_subcode: subcode } : {}) } }, status);
const ourPost = (over: Record<string, unknown> = {}) => ({ id: "M1", caption: CAPTION, timestamp: iso(MIN), permalink: "https://www.instagram.com/reel/DPub1/", media_product_type: "REELS", ...over });

beforeEach(() => {
  hits = []; signed.length = 0; graph = {};
  mocks.loadCredentials.mockReset();
  mocks.loadCredentials.mockImplementation(async (p: string) => (p === "instagram_vayro" ? { config: { igUserId: US }, secrets: { accessToken: TOKEN } } : null));
  vi.stubGlobal("fetch", vi.fn(async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    const h: Hit = {
      method: init?.method ?? "GET", path: url.pathname.replace(/^\/v[\d.]+\//, ""), params: Object.fromEntries(url.searchParams),
      body: init?.body ? JSON.parse(String(init.body)) : null, auth: (init?.headers as Record<string, string> | undefined)?.Authorization ?? null,
    };
    hits.push(h);
    const a = graph[`${h.method} ${h.path}`];
    if (!a) return refusal(`unexpected call ${h.method} ${h.path}`, 100);
    return typeof a === "function" ? a(h) : a.clone();
  }));
});
afterEach(() => vi.unstubAllGlobals());

const run = () => runIgPublisher(Date.now() + 20_000);
const publishes = () => hits.filter((h) => h.method === "POST" && h.path === `${US}/media_publish`);
const noSecretAnywhere = () => {
  const stored = JSON.stringify([queue(), logs()]);
  expect(stored).not.toContain(TOKEN);
  expect(stored).not.toContain(SIGNATURE);
  expect(stored).not.toContain("supabase.co");
};

describe("runIgPublisher", () => {
  it("does nothing, without reading the token or calling Instagram, when no reel is due", async () => {
    setup([reel({ publish_at: iso(-HOUR) }), reel({ id: "r2", name: "old", status: "published", media_id: "M0" }), reel({ id: "r3", name: "x", status: "cancelled" })]);
    expect(await run()).toEqual({ ok: true, missed: 0, checked: 0, started: 0, published: 0, failed: 0 });
    expect(hits).toHaveLength(0);
    expect(mocks.loadCredentials).not.toHaveBeenCalled();
    expect(queue()[0]).toMatchObject({ status: "scheduled", attempts: 0 });
  });

  it("starts a due reel: claims it, signs the video and the cover for 2 h, creates a Reels container, and publishes nothing yet", async () => {
    setup([reel()]);
    graph[`POST ${US}/media`] = json({ id: "C1" });
    expect(await run()).toMatchObject({ ok: true, started: 1, published: 0 });
    expect(signed).toEqual([{ path: "out/vayro-d6.mp4", expiresIn: 7200 }, { path: "out/vayro-d6-cover.jpg", expiresIn: 7200 }]);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ method: "POST", path: `${US}/media`, auth: `Bearer ${TOKEN}` });
    expect(hits[0]!.body).toEqual({ media_type: "REELS", video_url: signedUrl("out/vayro-d6.mp4"), caption: CAPTION, share_to_feed: true, cover_url: signedUrl("out/vayro-d6-cover.jpg") });
    expect(hits[0]!.params).toEqual({});
    expect(queue()[0]).toMatchObject({ status: "processing", attempts: 1, container_id: "C1", error: null });
    expect(queue()[0]!.started_at).toBeTruthy();
    expect(logs().map((l) => [l.source, l.level, l.message])).toEqual([["ig-publish", "info", "container created: d6-cafe"]]);
    noSecretAnywhere();
  });

  it("starts at most one reel per run, the earliest slot first", async () => {
    setup([reel({ id: "r2", name: "second", publish_at: iso(MIN) }), reel({ id: "r1", name: "first", publish_at: iso(5 * MIN) })]);
    graph[`POST ${US}/media`] = json({ id: "C1" });
    await run();
    expect(queue().find((r) => r.name === "first")).toMatchObject({ status: "processing", container_id: "C1" });
    expect(queue().find((r) => r.name === "second")).toMatchObject({ status: "scheduled", attempts: 0 });
  });

  it("publishes a ready reel once: container FINISHED → no post of it yet → media_publish → post and permalink saved", async () => {
    setup([processing()]);
    graph["GET C1"] = json({ status_code: "FINISHED", status: "Finished: Media has been uploaded and it is ready to be published.", id: "C1" });
    graph[`GET ${US}/media`] = json({ data: [ourPost({ id: "OLD", caption: "another post", timestamp: iso(2 * HOUR) })] });
    graph[`POST ${US}/media_publish`] = json({ id: "M1" });
    graph["GET M1"] = json({ id: "M1", permalink: "https://www.instagram.com/reel/DPub1/", shortcode: "DPub1", timestamp: iso(0), media_product_type: "REELS", media_type: "VIDEO" });
    expect(await run()).toMatchObject({ ok: true, checked: 1, published: 1 });
    expect(hits.map((h) => `${h.method} ${h.path}`)).toEqual(["GET C1", `GET ${US}/media`, `POST ${US}/media_publish`, "GET M1"]);
    expect(hits[0]!.params.fields).toBe("status_code,status");
    expect(publishes()[0]!.params).toEqual({ creation_id: "C1" });
    expect(hits[3]!.params.fields).toBe("permalink,shortcode,timestamp,media_product_type,media_type");
    expect(queue()[0]).toMatchObject({ status: "published", media_id: "M1", permalink: "https://www.instagram.com/reel/DPub1/", error: null });
    expect(queue()[0]!.published_at).toBeTruthy();
    expect(logs().at(-1)).toMatchObject({ level: "info", message: "reel published: d6-cafe" });
    // never again: the next runs leave a published reel alone
    queue()[0]!.updated_at = iso(5 * MIN);
    hits = [];
    await run();
    expect(hits).toHaveLength(0);
    noSecretAnywhere();
  });

  it("waits while Instagram processes the video, and gives the reel up 30 min after its start", async () => {
    setup([processing()]);
    graph["GET C1"] = json({ status_code: "IN_PROGRESS", status: "In Progress: Media is still being processed." });
    await run();
    expect(queue()[0]).toMatchObject({ status: "processing", error: null });
    expect(publishes()).toHaveLength(0);

    setup([processing({ started_at: iso(31 * MIN) })]);
    expect(await run()).toMatchObject({ failed: 1 });
    expect(queue()[0]).toMatchObject({ status: "failed", error: "container still IN_PROGRESS 30 min after the start" });
    expect(logs().at(-1)).toMatchObject({ level: "error", message: "reel failed: d6-cafe" });
  });

  it("fails a reel whose container is in ERROR, with Instagram's reason", async () => {
    setup([processing()]);
    graph["GET C1"] = json({ status_code: "ERROR", status: "Error: Media upload has failed with error code 2207026" });
    await run();
    expect(queue()[0]).toMatchObject({ status: "failed", error: "container ERROR: Error: Media upload has failed with error code 2207026" });
    expect(publishes()).toHaveLength(0);
  });

  it("records a publish whose answer was lost (container PUBLISHED) from the account's posts, never publishing again", async () => {
    setup([processing({ error: "publish not confirmed: no answer from Instagram (timeout)" })]);
    graph["GET C1"] = json({ status_code: "PUBLISHED", status: "Published" });
    graph[`GET ${US}/media`] = json({ data: [ourPost({ id: "M9", permalink: "https://www.instagram.com/reel/DLost/" })] });
    expect(await run()).toMatchObject({ published: 1 });
    expect(publishes()).toHaveLength(0);
    expect(queue()[0]).toMatchObject({ status: "published", media_id: "M9", permalink: "https://www.instagram.com/reel/DLost/", error: null });
  });

  it("finds its post on the account before publishing (the container still said FINISHED), and does not publish again", async () => {
    setup([processing(), reel({ id: "r0", name: "earlier", status: "published", media_id: "M0", published_at: iso(HOUR) })]);
    graph["GET C1"] = json({ status_code: "FINISHED" });
    // M0 has the same caption but is another queued reel's post; M1 is ours
    graph[`GET ${US}/media`] = json({ data: [ourPost({ id: "M0" }), ourPost({ id: "M1" })] });
    await run();
    expect(publishes()).toHaveLength(0);
    expect(queue()[0]).toMatchObject({ status: "published", media_id: "M1" });
  });

  it("does not repeat a publish that got no answer: the next run checks the container and the account first", async () => {
    setup([processing()]);
    graph["GET C1"] = json({ status_code: "FINISHED" });
    graph[`GET ${US}/media`] = json({ data: [] });
    graph[`POST ${US}/media_publish`] = () => { throw new TypeError("fetch failed"); };
    await run();
    expect(queue()[0]).toMatchObject({ status: "processing", media_id: null, error: "publish not confirmed: no answer from Instagram (network error)" });
    expect(logs().at(-1)).toMatchObject({ level: "warn", message: "reel waits: d6-cafe" });
    // two minutes later: Instagram did publish it
    queue()[0]!.updated_at = iso(2 * MIN);
    graph["GET C1"] = json({ status_code: "PUBLISHED" });
    graph[`GET ${US}/media`] = json({ data: [ourPost()] });
    await run();
    expect(publishes()).toHaveLength(1);
    expect(queue()[0]).toMatchObject({ status: "published", media_id: "M1" });
  });

  it("a publish refused for now (not ready) keeps the same container and is published on the next run, never a second container", async () => {
    setup([processing()]);
    graph["GET C1"] = json({ status_code: "FINISHED" });
    graph[`GET ${US}/media`] = json({ data: [] });
    graph[`POST ${US}/media_publish`] = refusal("Media ID is not available", 9007, 2207027);
    await run();
    expect(queue()[0]).toMatchObject({ status: "processing", container_id: "C1", attempts: 1 });
    expect(String(queue()[0]!.error)).toMatch(/^publish refused for now: Media ID is not available \[code 9007, subcode 2207027/);
    queue()[0]!.updated_at = iso(2 * MIN);
    graph[`POST ${US}/media_publish`] = json({ id: "M1" });
    graph["GET M1"] = json({ permalink: "https://www.instagram.com/reel/DPub1/" });
    await run();
    expect(publishes()).toHaveLength(2);
    expect(hits.some((h) => h.method === "POST" && h.path === `${US}/media`)).toBe(false);
    expect(queue()[0]).toMatchObject({ status: "published", media_id: "M1", permalink: "https://www.instagram.com/reel/DPub1/" });
  });

  it("leaves a reel another run touched within the last minute, and of two runs only one publishes", async () => {
    setup([processing({ updated_at: iso(10_000) })]);
    await run();
    expect(hits).toHaveLength(0);

    setup([processing()]);
    graph["GET C1"] = json({ status_code: "FINISHED" });
    // another run changes the row between this run's read and its claim of the publish step
    graph[`GET ${US}/media`] = () => { queue()[0]!.updated_at = new Date().toISOString(); return json({ data: [] }); };
    graph[`POST ${US}/media_publish`] = json({ id: "M1" });
    await run();
    expect(publishes()).toHaveLength(0);
    expect(queue()[0]).toMatchObject({ status: "processing", media_id: null });
  });

  it("a token without instagram_content_publish (#10, #200) fails the reel with a clear reason", async () => {
    for (const [code, message] of [[10, "(#10) Application does not have permission for this action"], [200, "API access blocked."]] as const) {
      setup([reel()]);
      graph[`POST ${US}/media`] = refusal(message, code, undefined, 403);
      await run();
      expect(queue()[0]!.status).toBe("failed");
      expect(String(queue()[0]!.error)).toContain(`${TOKEN_ERROR}: ${message} [code ${code}`);
      noSecretAnywhere();
    }
  });

  it("puts a reel back in the queue on a passing error, and fails it at the third container", async () => {
    setup([reel()]);
    graph[`POST ${US}/media`] = refusal("An unexpected error has occurred. Please retry your request later.", 2, undefined, 500);
    await run();
    expect(queue()[0]).toMatchObject({ status: "scheduled", attempts: 1, container_id: null });
    expect(String(queue()[0]!.error)).toContain("code 2");
    expect(logs().at(-1)).toMatchObject({ level: "warn", message: "reel back in the queue: d6-cafe" });

    setup([reel({ attempts: 2 })]);
    await run();
    expect(queue()[0]).toMatchObject({ status: "failed", attempts: 3 });
    expect(String(queue()[0]!.error)).toContain("(after 3 attempts)");
  });

  it("never keeps the signed URL or the token, even when Instagram echoes them", async () => {
    setup([reel()]);
    graph[`POST ${US}/media`] = (h) => refusal(`The media could not be fetched from this uri: ${String(h.body?.video_url)} ${TOKEN}`, 9004, 2207052);
    await run();
    expect(queue()[0]).toMatchObject({ status: "scheduled", attempts: 1 });
    expect(queue()[0]!.error).toBe("The media could not be fetched from this uri: [hidden] [hidden] [code 9004, subcode 2207052, http 400]");
    noSecretAnywhere();
  });

  it("never publishes a slot missed by more than 12 h: failed, for the owner to reschedule", async () => {
    setup([reel({ publish_at: iso(13 * HOUR) })]);
    expect(await run()).toMatchObject({ missed: 1, started: 0 });
    expect(queue()[0]).toMatchObject({ status: "failed", error: MISSED_SLOT_ERROR, attempts: 0 });
    expect(hits).toHaveLength(0);
    expect(logs()[0]).toMatchObject({ source: "ig-publish", level: "warn", message: "missed slot: d6-cafe" });
  });

  it("fails a reel whose video is not in the studio bucket, before any Instagram call", async () => {
    setup([reel({ video_path: "out/missing.mp4" })]);
    await run();
    expect(queue()[0]).toMatchObject({ status: "failed", error: "not found in the studio bucket: out/missing.mp4" });
    expect(hits).toHaveLength(0);
  });

  it("sends a reel claimed by a run that was cut off (no container saved) back to the queue", async () => {
    setup([processing({ container_id: null, started_at: iso(10 * MIN), updated_at: iso(10 * MIN) })]);
    await run();
    expect(queue()[0]).toMatchObject({ status: "scheduled", attempts: 1, error: "the run was interrupted before the container was saved" });
    expect(hits).toHaveLength(0);
  });

  it("without the token saved, says so and touches nothing", async () => {
    setup([reel()]);
    mocks.loadCredentials.mockResolvedValue(null);
    expect(await run()).toMatchObject({ ok: false, skipped: "instagram_not_configured" });
    expect(queue()[0]).toMatchObject({ status: "scheduled", attempts: 0 });
    expect(hits).toHaveLength(0);
  });
});
