import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type Row } from "../../../tests/stubs/fake-db";
import type { Readiness } from "./entitlement";

// ---- fakes: database, credentials, Claude and Instagram (no network: nothing is posted, Claude is never called) ----
let db: ReturnType<typeof fakeDb>;
let takeOk = true;
const rpcCalls: { name: string; args: Record<string, unknown> }[] = [];
const client = () => ({
  ...db.client,
  rpc: async (name: string, args: Record<string, unknown>) => { rpcCalls.push({ name, args }); return { data: name === "assistant_take_reply" ? takeOk : null, error: null }; },
});
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => client() }));
const SYSTEM_TOKEN = "SYSTEM-TOKEN-SECRET-456";
vi.mock("@/lib/integrations", () => ({
  loadCredentials: async (p: string) => (p === "instagram_vayro" ? { config: { igUserId: "17841413759076643" }, secrets: { accessToken: "SYSTEM-TOKEN-SECRET-456" } }
    : p === "anthropic" ? { config: { model: "test-model" }, secrets: { apiKey: "sk-ant-test" } } : null),
}));
const create = vi.fn();
vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error { status = 529; }
  class Anthropic { static APIError = APIError; beta = { messages: { create } }; }
  return { default: Anthropic };
});

const IG = "17841464922346341";
const NOW = Date.now();
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const graphTime = (ms: number) => new Date(Math.floor((NOW - ms) / 1000) * 1000).toISOString().replace(".000Z", "+0000");

type Reply = { status?: number; body: unknown };
let graph: Record<string, Reply>;
const calls: { method: string; version: string; path: string; params: URLSearchParams; auth: string | null }[] = [];
function fakeFetch() {
  return vi.fn(async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const [, version = "", ...rest] = url.pathname.split("/");
    const path = rest.join("/");
    calls.push({ method, version, path, params: url.searchParams, auth: new Headers(init?.headers).get("authorization") });
    const r = graph[`${method} ${path}`] ?? { status: 404, body: { error: { message: "unknown path", code: 803 } } };
    return Response.json(r.body, { status: r.status ?? 200 });
  });
}

const media = (count: number) => ({ data: [{ id: "M1", caption: "Promo brushing", timestamp: graphTime(86400_000), permalink: "https://www.instagram.com/p/M1/", comments_count: count }] });
type C = { id: string; text: string; msAgo: number; user?: string; from?: string; replies?: unknown[] };
const comments = (...cs: C[]) => ({
  data: cs.map((c) => ({
    id: c.id, text: c.text, timestamp: graphTime(c.msAgo), username: c.user ?? "amira.tn", from: { id: c.from ?? `U-${c.id}`, username: c.user ?? "amira.tn" }, like_count: 0,
    ...(c.replies ? { replies: { data: c.replies } } : {}),
  })),
});
const usage = { input_tokens: 900, output_tokens: 40, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
const decision = (d: object, stop_reason = "end_turn") => ({ content: [{ type: "text", text: JSON.stringify(d) }], stop_reason, usage });
const reply = (text: string) => decision({ action: "reply", reply: text, reason: "simple question" });

const ready = new Map<string, Readiness>([["m1", { poll: true, reply: true, reason: "ok" }]]);
const channelRow = (over: Row = {}): Row => ({
  id: "ch-ig", merchant_id: "m1", platform: "instagram", external_id: IG, page_id: "1706601755872549", name: "Atelier", username: "atelier_beaute_nassymahalima",
  token_source: "vayro_system", comments_since: ago(3600_000), comments_cursor: {}, comments_failures: 0, comments_backoff_until: null, comments_error: null, ...over,
});

async function run(over: { ready?: Map<string, Readiness>; elapsed?: () => number } = {}) {
  const { answerComments } = await import("./comments");
  const { igCreds } = await import("@/lib/ig-sales/graph");
  return answerComments(client() as never, {
    channels: db.tables.social_channels as never, ready: over.ready ?? ready, sys: await igCreds(), switches: [ago(7200_000), null], elapsed: over.elapsed ?? (() => 0), now: NOW,
  });
}
const handled = () => db.tables.assistant_comment_replies!;
const posts = () => calls.filter((c) => c.method === "POST");
const ch = () => db.tables.social_channels![0]!;

beforeEach(() => {
  db = fakeDb({
    social_channels: [channelRow()],
    assistant_comment_replies: [],
    assistant_settings: [{ merchant_id: "m1", enabled: true, business_info: "Brushing 20 DT. Adresse : Jardins d'El Menzah.", tone: "chaleureux", monthly_reply_cap: 800 }],
    merchants: [{ id: "m1", name: "Atelier de Beauté", status: "active" }],
    system_logs: [],
  }, {
    unique: { assistant_comment_replies: (a, b) => a.comment_id === b.comment_id },
    defaults: { assistant_comment_replies: { input_tokens: 0, output_tokens: 0, reply_text: null, reply_id: null } },
  });
  takeOk = true;
  rpcCalls.length = 0;
  calls.length = 0;
  create.mockReset();
  graph = {
    [`GET ${IG}/media`]: { body: media(3) },
    "GET M1/comments": { body: comments(
      { id: "C_new", text: "9adech el brushing?", msAgo: 5 * 60_000 },
      { id: "C_ours", text: "Merci à toutes !", msAgo: 10 * 60_000, user: "atelier_beaute_nassymahalima", from: IG },
      { id: "C_old", text: "Belle promo", msAgo: 2 * 3600_000 },
    ) },
    "POST C_new/replies": { body: { id: "R_100" } },
  };
  vi.stubGlobal("fetch", fakeFetch());
});
afterEach(() => vi.unstubAllGlobals());

describe("answerComments", () => {
  it("starts a channel without its backlog: the first run only notes the time", async () => {
    ch().comments_since = null;
    const r = await run();
    expect(r.channels).toEqual([expect.objectContaining({ id: "ch-ig", state: "initialized" })]);
    expect(ch().comments_since).toBeTruthy();
    expect(calls).toHaveLength(0);
    expect(create).not.toHaveBeenCalled();
  });

  it("answers a new question once, with the system token, and counts the reply like a DM reply", async () => {
    create.mockResolvedValueOnce(reply("Le brushing est à 20 DT 😊 Écrivez-nous en DM pour réserver."));
    const r = await run();
    expect(r).toMatchObject({ replied: 1, flagged: 0, failed: 0 });
    expect(create).toHaveBeenCalledTimes(1);
    const req = create.mock.calls[0]![0];
    expect(req).toMatchObject({ model: "test-model", max_tokens: 1024, output_config: { effort: "low", format: { type: "json_schema" } } });
    expect(req.system[0].text).toContain("Brushing 20 DT. Adresse : Jardins d'El Menzah.");
    expect(req.messages).toEqual([{ role: "user", content: expect.stringContaining('"comment":"9adech el brushing?"') }]);

    expect(posts()).toHaveLength(1);
    expect(posts()[0]).toMatchObject({ version: "v21.0", path: "C_new/replies", auth: `Bearer ${SYSTEM_TOKEN}` });
    expect(posts()[0]!.params.get("message")).toBe("Le brushing est à 20 DT 😊 Écrivez-nous en DM pour réserver.");
    expect(calls.every((c) => c.version === "v21.0" && c.auth === `Bearer ${SYSTEM_TOKEN}` && !c.params.has("access_token"))).toBe(true);
    expect(rpcCalls).toEqual([{ name: "assistant_take_reply", args: { p_merchant: "m1", p_input: 900, p_output: 40 } }]);
    // only the new comment: never the account's own, never the one from before comments started
    expect(handled()).toEqual([expect.objectContaining({
      channel_id: "ch-ig", merchant_id: "m1", comment_id: "C_new", media_id: "M1", author_username: "amira.tn", comment_text: "9adech el brushing?", action: "replied",
      reply_text: "Le brushing est à 20 DT 😊 Écrivez-nous en DM pour réserver.", reply_id: "R_100", input_tokens: 900, output_tokens: 40,
    })]);
    expect(ch()).toMatchObject({ comments_cursor: { M1: 3 }, comments_error: null, comments_failures: 0 });

    // next run: same comment count, the comments are not even read
    calls.length = 0;
    await run();
    expect(calls.map((c) => c.path)).toEqual([`${IG}/media`]);
    // a new comment elsewhere changes the count: the answered one is never answered twice
    graph[`GET ${IG}/media`] = { body: media(4) };
    await run();
    expect(calls.map((c) => c.path)).toEqual([`${IG}/media`, `${IG}/media`, "M1/comments"]);
    expect(create).toHaveBeenCalledTimes(1);
    expect(posts()).toHaveLength(0);
    expect(handled()).toHaveLength(1);
    expect(ch().comments_cursor).toEqual({ M1: 4 });
  });

  it("flags complaints for the team and skips what needs no answer, without posting anything", async () => {
    graph["GET M1/comments"] = { body: comments(
      { id: "C_bad", text: "Service nul, j'ai attendu une heure", msAgo: 6 * 60_000 },
      { id: "C_spam", text: "Gagnez des followers ici", msAgo: 4 * 60_000 },
      { id: "C_done", text: "Merci", msAgo: 3 * 60_000, replies: [{ id: "R", username: "atelier_beaute_nassymahalima", from: { id: IG } }] },
    ) };
    create
      .mockResolvedValueOnce(decision({ action: "flag", reply: "", reason: "complaint" }))
      .mockResolvedValueOnce(decision({ action: "skip", reply: "", reason: "spam" }));
    const r = await run();
    expect(r).toMatchObject({ replied: 0, flagged: 1, skipped: 2 });
    expect(posts()).toHaveLength(0);
    expect(rpcCalls).toHaveLength(0);
    expect(create).toHaveBeenCalledTimes(2);
    const byId = Object.fromEntries(handled().map((h) => [h.comment_id, h]));
    expect(byId.C_bad).toMatchObject({ action: "flagged", reason: "complaint", reply_text: null, input_tokens: 900 });
    expect(byId.C_spam).toMatchObject({ action: "skipped", reason: "spam" });
    expect(byId.C_done).toMatchObject({ action: "skipped", reason: "already answered by the account", input_tokens: 0 });
    expect(db.tables.system_logs).toContainEqual(expect.objectContaining({
      level: "warn", source: "assistant.comments", message: "Instagram comment flagged for the team",
      context: expect.objectContaining({ comment_id: "C_bad", author: "@amira.tn", permalink: "https://www.instagram.com/p/M1/", reason: "complaint", text: "Service nul, j'ai attendu une heure" }),
    }));
  });

  it("never posts an unsafe reply: a link or another account becomes a flag", async () => {
    create.mockResolvedValueOnce(reply("Réservez sur https://autre-site.example"));
    const r = await run();
    expect(r).toMatchObject({ replied: 0, flagged: 1 });
    expect(posts()).toHaveLength(0);
    expect(rpcCalls).toHaveLength(0);
    expect(handled()[0]).toMatchObject({ comment_id: "C_new", action: "flagged", reason: "not posted: the reply contained a link" });
  });

  it("posts at most 5 replies a run; the rest waits for the next run", async () => {
    graph["GET M1/comments"] = { body: comments(...Array.from({ length: 7 }, (_, i) => ({ id: `C${i}`, text: `Bravo ${i}`, msAgo: (20 - i) * 60_000 }))) };
    for (let i = 0; i < 7; i++) graph[`POST C${i}/replies`] = { body: { id: `R${i}` } };
    create.mockImplementation(async () => reply("Merci beaucoup !"));
    const first = await run();
    expect(first).toMatchObject({ replied: 5 });
    expect(first.channels[0]).toMatchObject({ waiting: 2 });
    expect(posts().map((c) => c.path)).toEqual(["C0/replies", "C1/replies", "C2/replies", "C3/replies", "C4/replies"]); // oldest first
    expect(ch().comments_cursor).toEqual({}); // the post is read again

    calls.length = 0;
    const second = await run();
    expect(second).toMatchObject({ replied: 2 });
    expect(posts().map((c) => c.path)).toEqual(["C5/replies", "C6/replies"]);
    expect(ch().comments_cursor).toEqual({ M1: 3 });
  });

  it("asks nothing once the channel posted 20 replies in the last hour", async () => {
    for (let i = 0; i < 20; i++) handled().push({ id: `h${i}`, channel_id: "ch-ig", merchant_id: "m1", comment_id: `H${i}`, action: "replied", input_tokens: 900, created_at: ago(10 * 60_000) });
    const r = await run();
    expect(r.channels[0]).toMatchObject({ state: "checked", replied: 0, waiting: 1 });
    expect(create).not.toHaveBeenCalled();
    expect(posts()).toHaveLength(0);
  });

  it("does not post once the business's monthly reply cap is reached", async () => {
    takeOk = false;
    graph["GET M1/comments"] = { body: comments({ id: "C_a", text: "Prix ?", msAgo: 6 * 60_000 }, { id: "C_b", text: "Adresse ?", msAgo: 5 * 60_000 }) };
    create.mockImplementation(async () => reply("Écrivez-nous en DM."));
    const r = await run();
    expect(r).toMatchObject({ replied: 0, skipped: 1 });
    expect(create).toHaveBeenCalledTimes(1); // no more Claude calls once capped
    expect(posts()).toHaveLength(0);
    expect(handled()[0]).toMatchObject({ comment_id: "C_a", action: "skipped", reason: "not posted: monthly reply cap reached" });
    expect(handled().some((h) => h.comment_id === "C_b")).toBe(false);
  });

  it("pauses the channel's comments after a Meta limit, and leaves them alone meanwhile", async () => {
    graph[`GET ${IG}/media`] = { status: 403, body: { error: { message: "(#4) Application request limit reached", code: 4 } } };
    const r = await run();
    expect(r.channels[0]).toMatchObject({ state: "error", error: expect.stringContaining("rate_limit") });
    expect(ch().comments_failures).toBe(1);
    const until = Date.parse(String(ch().comments_backoff_until)) - NOW;
    expect(until).toBeGreaterThan(14 * 60_000);
    expect(until).toBeLessThanOrEqual(15 * 60_000);
    expect(db.tables.system_logs).toContainEqual(expect.objectContaining({ level: "warn", source: "assistant.comments", message: "comments paused after a Meta error" }));
    calls.length = 0;
    const again = await run();
    expect(again.channels[0]).toMatchObject({ state: "backoff" });
    expect(calls).toHaveLength(0);
  });

  it("pauses too when no post's comments can be read (a refused field), instead of asking again every run", async () => {
    graph["GET M1/comments"] = { status: 400, body: { error: { message: "(#100) Tried accessing nonexisting field (from)", code: 100 } } };
    const r = await run();
    expect(r.channels[0]).toMatchObject({ state: "error", error: expect.stringContaining("reading the comments, other: (#100) Tried accessing nonexisting field") });
    expect(Date.parse(String(ch().comments_backoff_until)) - NOW).toBeGreaterThan(29 * 60_000);
    expect(create).not.toHaveBeenCalled();
  });

  it("stops the channel's comments when Meta refuses a reply (permission), without asking Claude for the others", async () => {
    graph["GET M1/comments"] = { body: comments({ id: "C_a", text: "Prix ?", msAgo: 6 * 60_000 }, { id: "C_b", text: "Adresse ?", msAgo: 5 * 60_000 }) };
    graph["POST C_a/replies"] = { status: 403, body: { error: { message: "(#10) Application does not have permission for this action", code: 10 } } };
    create.mockImplementation(async () => reply("Le brushing est à 20 DT."));
    const r = await run();
    expect(r).toMatchObject({ replied: 0, failed: 1 });
    expect(create).toHaveBeenCalledTimes(1);
    expect(handled()).toEqual([expect.objectContaining({ comment_id: "C_a", action: "failed", reply_text: "Le brushing est à 20 DT.", reason: expect.stringContaining("not posted, permission") })]);
    expect(ch().comments_error).toContain("replying, permission");
    expect(Date.parse(String(ch().comments_backoff_until)) - NOW).toBeGreaterThan(59 * 60_000);
    expect(JSON.stringify(db.tables)).not.toContain(SYSTEM_TOKEN);
  });

  it("releases the comment when Claude does not answer, and answers it on a later run", async () => {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    create.mockRejectedValueOnce(new Anthropic.APIError("overloaded" as never, undefined as never, undefined as never, undefined as never));
    const r = await run();
    expect(r.channels[0]).toMatchObject({ state: "checked", error: "Claude unavailable (http 529)", waiting: 1 });
    expect(handled()).toHaveLength(0);
    expect(posts()).toHaveLength(0);
    expect(ch().comments_cursor).toEqual({});

    create.mockResolvedValueOnce(reply("Le brushing est à 20 DT."));
    expect(await run()).toMatchObject({ replied: 1 });
    expect(handled()).toEqual([expect.objectContaining({ comment_id: "C_new", action: "replied" })]);
  });

  it("only Instagram channels on the system token, only for businesses the poller serves", async () => {
    db.tables.social_channels!.push(channelRow({ id: "ch-page", token_source: "page" }), channelRow({ id: "ch-fb", platform: "facebook", token_source: "vayro_system" }));
    const off = new Map<string, Readiness>([["m1", { poll: false, reply: false, reason: "assistant_disabled" }]]);
    const r = await run({ ready: off });
    expect(r.channels).toEqual([expect.objectContaining({ id: "ch-ig", state: "not_ready" })]);
    expect(ch().comments_since).toBeNull(); // switching back on never answers what came meanwhile
    expect(calls).toHaveLength(0);
  });

  it("leaves the comments to the next run when the poller run is already late", async () => {
    const r = await run({ elapsed: () => 37_000 });
    expect(r.channels[0]).toMatchObject({ state: "next_run" });
    expect(calls).toHaveLength(0);
  });
});
