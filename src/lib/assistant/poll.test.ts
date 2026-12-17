import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InboundEvent } from "@/lib/meta/webhook";

// ---- fakes: an in-memory database, credentials, the page token, the assistant and Meta (no network, nothing is sent) ----
type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const ops: { table: string; op: string; payload?: unknown }[] = [];

const cmp = (a: unknown, b: unknown) => {
  const ta = Date.parse(String(a)), tb = Date.parse(String(b));
  return !Number.isNaN(ta) && !Number.isNaN(tb) ? ta - tb : String(a).localeCompare(String(b));
};
function orFilter(expr: string) {
  const preds = (expr.match(/(?:[^,"]|"[^"]*")+/g) ?? []).map((part) => {
    const [, col, op, raw] = /^(\w+)\.(is|lt|gt|eq)\.(.*)$/.exec(part)!;
    const val = raw!.replace(/^"|"$/g, "");
    return (r: Row) => (op === "is" ? r[col!] == null : r[col!] == null ? false : op === "eq" ? String(r[col!]) === val : op === "lt" ? cmp(r[col!], val) < 0 : cmp(r[col!], val) > 0);
  });
  return (r: Row) => preds.some((p) => p(r));
}
function builder(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  let mode = "select", payload: unknown, single: "one" | "maybe" | null = null, limit = Infinity, returning = false;
  let order: { col: string; asc: boolean } | null = null;
  const rows = () => (tables[table] ??= []);
  const b: Record<string, unknown> = {};
  const add = (f: (r: Row) => boolean) => { filters.push(f); return b; };
  Object.assign(b, {
    select: () => { if (mode !== "select") returning = true; return b; },
    eq: (c: string, v: unknown) => add((r) => r[c] === v),
    in: (c: string, vs: unknown[]) => add((r) => vs.includes(r[c])),
    is: (c: string, v: unknown) => add((r) => (v === null ? r[c] == null : r[c] === v)),
    not: (c: string, _op: string, v: unknown) => add((r) => (v === null ? r[c] != null : r[c] !== v)),
    gt: (c: string, v: unknown) => add((r) => r[c] != null && cmp(r[c], v) > 0),
    gte: (c: string, v: unknown) => add((r) => r[c] != null && cmp(r[c], v) >= 0),
    lt: (c: string, v: unknown) => add((r) => r[c] != null && cmp(r[c], v) < 0),
    or: (expr: string) => add(orFilter(expr)),
    order: (col: string, o?: { ascending?: boolean }) => { order = { col, asc: o?.ascending !== false }; return b; },
    limit: (n: number) => { limit = n; return b; },
    single: () => { single = "one"; return b; },
    maybeSingle: () => { single = "maybe"; return b; },
    update: (p: unknown) => { mode = "update"; payload = p; return b; },
    insert: (p: unknown) => { mode = "insert"; payload = p; return b; },
    then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve().then(run).then(resolve, reject),
  });
  function run() {
    if (mode === "insert") {
      for (const r of [payload].flat() as Row[]) rows().push({ ...r });
      ops.push({ table, op: "insert", payload });
      return { data: null, error: null };
    }
    let hit = rows().filter((r) => filters.every((f) => f(r)));
    if (mode === "update") {
      for (const r of hit) Object.assign(r, payload);
      ops.push({ table, op: "update", payload });
      if (!returning) return { data: null, error: null };
    }
    if (order) { const o = order as { col: string; asc: boolean }; hit = [...hit].sort((x, y) => (x[o.col] == null ? -1 : y[o.col] == null ? 1 : cmp(x[o.col], y[o.col])) * (o.asc ? 1 : -1)); }
    hit = hit.slice(0, limit).map((r) => ({ ...r }));
    if (single === "one") return hit[0] ? { data: hit[0], error: null } : { data: null, error: { message: "no rows" } };
    return { data: single ? hit[0] ?? null : hit, error: null };
  }
  return b;
}
let planOn = true;
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: (t: string) => builder(t), rpc: async (name: string) => ({ data: name === "assistant_active" ? planOn : null, error: null }) }),
}));
vi.mock("@/lib/integrations", () => ({
  loadCredentials: async (p: string) => (p === "meta" ? { config: { appId: "APP1", graphVersion: "v26.0", verifyToken: "verify-token-xyz" }, secrets: { appSecret: "app-secret-xyz-123" } }
    : p === "anthropic" ? { config: {}, secrets: { apiKey: "sk-ant-test-key" } }
    : p === "instagram_vayro" ? { config: { igUserId: "17841413759076643" }, secrets: { accessToken: "SYSTEM-TOKEN-SECRET-456" } } : null),
}));
const TOKEN = "PAGE-TOKEN-SECRET-123";
vi.mock("@/lib/crypto/vault", () => ({
  decryptSecret: (ct: string) => { if (ct !== "CIPHER") throw new Error("bad"); return TOKEN; },
}));

// the real storeInbound / respondToConversation are replaced by faithful stand-ins working on the fake tables
const storeInbound = vi.fn(async (ev: InboundEvent) => {
  const ch = tables.social_channels!.find((c) => c.platform === ev.platform && c.external_id === ev.accountId)!;
  let conv = tables.conversations!.find((c) => c.channel_id === ch.id && c.external_user_id === ev.userId);
  if (!conv) { conv = { id: `conv-${ev.userId}`, channel_id: ch.id, external_user_id: ev.userId, status: "bot", last_inbound_at: null, answered_inbound_at: null }; tables.conversations!.push(conv); }
  if (tables.conversation_messages!.some((m) => m.external_id === ev.mid)) return null;
  tables.conversation_messages!.push({ conversation_id: conv.id, external_id: ev.mid, direction: ev.echo ? "out" : "in", author: ev.echo ? "staff" : "customer", body: ev.text, created_at: ev.at.toISOString() });
  if (ev.echo) { conv.status = "human"; return null; }
  conv.last_inbound_at = ev.at.toISOString();
  return conv.id as string;
});
const respondToConversation = vi.fn(async (id: string) => {
  const conv = tables.conversations!.find((c) => c.id === id)!;
  conv.answered_inbound_at = conv.last_inbound_at; // the claim taken by the real one
  return { ok: true as const, sent: true };
});
vi.mock("./respond", () => ({
  storeInbound: (ev: InboundEvent) => storeInbound(ev),
  respondToConversation: (id: string) => respondToConversation(id),
  channelTokenAad: (id: string) => `social_channel:${id}`,
}));

const PAGE = "1706601755872549";
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const graphTime = (ms: number) => new Date(Math.floor((Date.now() - ms) / 1000) * 1000).toISOString().replace(".000Z", "+0000");

type Reply = { status?: number; body: unknown };
let meta: Record<string, Reply>;
const calls: { method: string; version: string; path: string; params: URLSearchParams; auth: string | null }[] = [];
function fakeFetch() {
  return vi.fn(async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const [, version = "", ...rest] = url.pathname.split("/");
    const path = rest.join("/");
    calls.push({ method, version, path, params: url.searchParams, auth: new Headers(init?.headers).get("authorization") });
    const r = meta[`${method} ${path}`] ?? { status: 404, body: { error: { message: "unknown path", code: 803 } } };
    return Response.json(r.body, { status: r.status ?? 200 });
  });
}

function channel(over: Row = {}): Row {
  return {
    id: "ch-fb", merchant_id: "m1", platform: "facebook", external_id: PAGE, page_id: PAGE, name: "Atelier", username: null, status: "active", token_ciphertext: "CIPHER",
    poll_since: ago(600_000), poll_cursor: null, last_polled_at: ago(120_000), poll_error: null, poll_error_at: null, poll_failures: 0, poll_backoff_until: null,
    subscription_status: "subscribed (messages)", subscription_checked_at: ago(60_000), subscribe_attempted_at: null, ...over,
  };
}
function thread(messages: { id: string; text: string; fromPage: boolean; msAgo: number }[]) {
  return { id: "t_1", messages: { data: messages.map((m) => ({ id: m.id, message: m.text, from: { id: m.fromPage ? PAGE : "PSID1" }, created_time: graphTime(m.msAgo) })).reverse() } };
}
const listing = (updatedMsAgo: number) => ({ data: [{ id: "t_1", updated_time: graphTime(updatedMsAgo), participants: { data: [{ id: "PSID1", name: "Amira" }, { id: PAGE, name: "Atelier" }] } }] });

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k];
  ops.length = 0; calls.length = 0; planOn = true;
  storeInbound.mockClear(); respondToConversation.mockClear();
  Object.assign(tables, {
    assistant_poll_settings: [{ id: true, enabled: true, enabled_since: ago(3600_000), run_started_at: null, last_run: {}, diagnose_requested_at: null, diagnose_merchant_id: null, last_diagnosis: null, last_diagnosis_at: null }],
    social_channels: [channel()],
    assistant_settings: [{ merchant_id: "m1", enabled: true, monthly_reply_cap: 800 }],
    merchants: [{ id: "m1", status: "active", name: "Atelier de Beauté" }],
    subscriptions: [{ merchant_id: "m1", status: "active", trial_ends_at: null, current_period_end: new Date(Date.now() + 30 * 86400_000).toISOString() }],
    assistant_usage: [], conversations: [], conversation_messages: [], system_logs: [],
  });
  meta = {
    [`GET ${PAGE}/conversations`]: { body: listing(30_000) },
    "GET t_1": { body: thread([{ id: "m_old", text: "old question", fromPage: false, msAgo: 900_000 }, { id: "m_new", text: "Salam, 9adech brushing?", fromPage: false, msAgo: 30_000 }]) },
  };
  vi.stubGlobal("fetch", fakeFetch());
});
afterEach(() => vi.unstubAllGlobals());

const settingsRow = () => tables.assistant_poll_settings![0]!;
const ch = () => tables.social_channels![0]!;

describe("pollAssistantChannels", () => {
  it("does nothing while switched off (the default)", async () => {
    settingsRow().enabled = false;
    const { pollAssistantChannels } = await import("./poll");
    expect(await pollAssistantChannels()).toEqual({ ok: true, skipped: "disabled" });
    expect(calls).toHaveLength(0);
  });

  it("starts a channel: poll_since set, the page subscribed once when it is not, no message read", async () => {
    Object.assign(ch(), { poll_since: null, subscription_checked_at: null, subscription_status: null });
    meta[`GET ${PAGE}/subscribed_apps`] = { body: { data: [{ id: "OTHER", name: "Inbox", subscribed_fields: ["messages"] }] } };
    meta[`POST ${PAGE}/subscribed_apps`] = { body: { success: true } };
    const { pollAssistantChannels } = await import("./poll");
    expect(await pollAssistantChannels()).toMatchObject({ ok: true, initialized: 1, read: 0, stored: 0 });
    const post = calls.find((c) => c.method === "POST");
    expect(post?.path).toBe(`${PAGE}/subscribed_apps`);
    expect(post?.params.get("subscribed_fields")).toBe("messages,messaging_postbacks,message_echoes");
    expect(calls.some((c) => c.path.endsWith("/conversations"))).toBe(false);
    expect(ch().poll_since).toBeTruthy();
    expect(ch().subscription_status).toContain("subscribed by the poller");
    expect(ch().subscribe_attempted_at).toBeTruthy();

    // a later daily check finds it unsubscribed again: not subscribed a second time
    ch().subscription_checked_at = ago(25 * 3600_000);
    calls.length = 0;
    await pollAssistantChannels();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
    expect(ch().subscription_status).toContain("already tried");
  });

  it("stores a new customer message like the webhook and answers it once; never the old backlog", async () => {
    const { pollAssistantChannels } = await import("./poll");
    const r = await pollAssistantChannels();
    expect(r).toMatchObject({ ok: true, read: 1, stored: 1, replies: { tried: 1, sent: 1 } });
    expect(storeInbound).toHaveBeenCalledTimes(1);
    expect(storeInbound.mock.calls[0]![0]).toEqual({ platform: "facebook", accountId: PAGE, userId: "PSID1", mid: "m_new", text: "Salam, 9adech brushing?", echo: false, at: expect.any(Date) });
    expect(respondToConversation).toHaveBeenCalledWith("conv-PSID1");
    expect(ch().poll_cursor).toBeTruthy();
    expect(ch().poll_error).toBeNull();
    expect((settingsRow().last_run as { stored: number }).stored).toBe(1);
    expect(settingsRow().run_started_at).toBeNull();

    // next run: nothing new, nothing stored or answered twice
    await pollAssistantChannels();
    expect(storeInbound).toHaveBeenCalledTimes(1);
    expect(respondToConversation).toHaveBeenCalledTimes(1);
    expect(calls.filter((c) => c.path === "t_1")).toHaveLength(1);
  });

  it("does not store or answer again what the webhook already stored and answered", async () => {
    tables.conversations!.push({ id: "conv-PSID1", channel_id: "ch-fb", external_user_id: "PSID1", status: "bot", last_inbound_at: ago(30_000), answered_inbound_at: ago(30_000) });
    tables.conversation_messages!.push({ conversation_id: "conv-PSID1", external_id: "m_new", direction: "in", author: "customer", body: "Salam, 9adech brushing?", created_at: ago(30_000) });
    const { pollAssistantChannels } = await import("./poll");
    expect(await pollAssistantChannels()).toMatchObject({ read: 1, stored: 0, replies: { tried: 0 } });
    expect(storeInbound).not.toHaveBeenCalled();
    expect(respondToConversation).not.toHaveBeenCalled();
  });

  it("steps back when a person of the business answered in Meta's inbox", async () => {
    meta[`GET ${PAGE}/conversations`] = { body: listing(100_000) };
    meta["GET t_1"] = { body: thread([{ id: "m_new", text: "Salam", fromPage: false, msAgo: 300_000 }, { id: "m_staff", text: "Ahla, 20 DT", fromPage: true, msAgo: 100_000 }]) };
    const { pollAssistantChannels } = await import("./poll");
    await pollAssistantChannels();
    expect(storeInbound.mock.calls.map((c) => [c[0].mid, c[0].echo])).toEqual([["m_new", false], ["m_staff", true]]);
    expect(tables.conversations![0]!.status).toBe("human");
    expect(respondToConversation).not.toHaveBeenCalled();
  });

  it("waits a run when an unknown page message is too recent to judge", async () => {
    meta["GET t_1"] = { body: thread([{ id: "m_new", text: "Salam", fromPage: false, msAgo: 90_000 }, { id: "m_page", text: "Oui", fromPage: true, msAgo: 20_000 }]) };
    meta[`GET ${PAGE}/conversations`] = { body: listing(20_000) };
    const { pollAssistantChannels } = await import("./poll");
    await pollAssistantChannels();
    expect(storeInbound.mock.calls.map((c) => c[0].mid)).toEqual(["m_new"]);
    expect(respondToConversation).not.toHaveBeenCalled();
    expect(ch().poll_cursor).toBeNull(); // read again next run
  });

  it("backs off a channel Meta limits, and leaves it alone meanwhile", async () => {
    meta[`GET ${PAGE}/conversations`] = { status: 403, body: { error: { message: "(#4) Application request limit reached", code: 4 } } };
    const { pollAssistantChannels } = await import("./poll");
    expect(await pollAssistantChannels()).toMatchObject({ ok: true, errors: 1 });
    expect(ch().poll_failures).toBe(1);
    expect(String(ch().poll_error)).toContain("rate_limit");
    const until = Date.parse(String(ch().poll_backoff_until)) - Date.now();
    expect(until).toBeGreaterThan(14 * 60_000);
    expect(until).toBeLessThanOrEqual(15 * 60_000);
    expect(tables.system_logs!.some((l) => l.source === "assistant.poll" && l.level === "warn")).toBe(true);
    calls.length = 0;
    await pollAssistantChannels();
    expect(calls).toHaveLength(0);
    expect((settingsRow().last_run as { channels: { state: string }[] }).channels[0]!.state).toBe("backoff");
  });

  it("pauses the channel when Meta refuses the replies (no Claude call for every next message)", async () => {
    const { GraphError } = await import("@/lib/meta/graph");
    respondToConversation.mockImplementationOnce(async () => { throw new GraphError("(#10) Cannot message users who are not admins, developers or testers of the app", 10, 403, 2018336); });
    const { pollAssistantChannels } = await import("./poll");
    expect(await pollAssistantChannels()).toMatchObject({ stored: 1, replies: { tried: 1, sent: 0, failed: 1 } });
    expect(String(ch().poll_error)).toContain("reply refused, permission");
    expect(Date.parse(String(ch().poll_backoff_until)) - Date.now()).toBeGreaterThan(59 * 60_000);
    expect(tables.system_logs!.find((l) => l.message === "assistant reply failed")?.context).toMatchObject({ error: "graph_10", subcode: 2018336 });
    calls.length = 0;
    await pollAssistantChannels();
    expect(calls).toHaveLength(0);
  });

  it("doubles the pause while Meta keeps refusing replies, and clears it once a reply goes through", async () => {
    const { GraphError } = await import("@/lib/meta/graph");
    const refuse = async (id: string) => {
      const conv = tables.conversations!.find((c) => c.id === id)!;
      conv.answered_inbound_at = conv.last_inbound_at; // claimed before Claude, then Meta refuses the send
      throw new GraphError("(#10) Cannot message users who are not admins, developers or testers of the app", 10, 403, 2018336);
    };
    const { pollAssistantChannels } = await import("./poll");
    respondToConversation.mockImplementationOnce(refuse);
    await pollAssistantChannels();
    expect(ch().poll_failures).toBe(1);

    // an hour later: reading works again, a new message comes, its reply is refused again → 2 h
    const nextMessage = (id: string, msAgo: number) => {
      ch().poll_backoff_until = ago(1000);
      meta[`GET ${PAGE}/conversations`] = { body: listing(msAgo) };
      meta["GET t_1"] = { body: thread([{ id, text: "w enti?", fromPage: false, msAgo }]) };
    };
    nextMessage("m_2", 10_000);
    respondToConversation.mockImplementationOnce(refuse);
    await pollAssistantChannels();
    expect(ch().poll_failures).toBe(2);
    expect(Date.parse(String(ch().poll_backoff_until)) - Date.now()).toBeGreaterThan(119 * 60_000);

    // Meta accepts again: the refusal is cleared
    nextMessage("m_3", 5_000);
    await pollAssistantChannels();
    expect(respondToConversation).toHaveBeenCalledTimes(3);
    expect(ch().poll_failures).toBe(0);
    expect(ch().poll_error).toBeNull();
  });

  it("does not poll a business whose assistant is off, and forgets where it stood", async () => {
    tables.assistant_settings![0]!.enabled = false;
    const { pollAssistantChannels } = await import("./poll");
    await pollAssistantChannels();
    expect(calls).toHaveLength(0);
    expect(ch().poll_since).toBeNull();
  });

  it("never runs twice at the same time", async () => {
    settingsRow().run_started_at = ago(10_000);
    const { pollAssistantChannels } = await import("./poll");
    expect(await pollAssistantChannels()).toEqual({ ok: true, skipped: "busy" });
    expect(calls).toHaveLength(0);
  });
});

describe("runAssistantPollRequests (diagnosis)", () => {
  it("writes a report once, with the token's scopes and never the token", async () => {
    settingsRow().diagnose_requested_at = ago(1000);
    meta["GET debug_token"] = { body: { data: { type: "PAGE", app_id: "APP1", application: "VAYRO", is_valid: true, expires_at: 0, data_access_expires_at: 1798000000, profile_id: PAGE,
      scopes: ["pages_show_list", "pages_messaging", "pages_manage_metadata", "pages_read_engagement"], granular_scopes: [{ scope: "pages_messaging", target_ids: [PAGE] }] } } };
    meta[`GET ${PAGE}/subscribed_apps`] = { body: { data: [{ id: "APP1", name: "VAYRO", subscribed_fields: ["messages", "message_echoes"] }] } };
    const { runAssistantPollRequests } = await import("./poll");
    expect(await runAssistantPollRequests()).toBe(true);
    const report = String(settingsRow().last_diagnosis);
    expect(report).toContain("GET /debug_token (called with the token itself)");
    expect(report).toContain('"app_matches_vayro_meta_app": true');
    expect(report).toContain('"pages_messaging": "granted for this account"');
    expect(report).toContain("instagram_manage_comments");
    expect(report).toContain('"vayro_app_subscribed_with_messages": true');
    expect(report).toContain('"conversations_on_first_page": 1');
    expect(report).not.toContain(TOKEN);
    expect(report).not.toContain("app-secret-xyz-123");
    const dbg = calls.find((c) => c.path === "debug_token")!;
    expect(dbg.params.get("input_token") === dbg.params.get("access_token")).toBe(true);
    expect(calls.every((c) => c.method === "GET")).toBe(true);
    expect(await runAssistantPollRequests()).toBe(false);
  });
});

// ---- an Instagram channel on VAYRO's system token (vayro-bot of «Vayro studio») ----
const IG = "17841464922346341";
const SYSTEM_TOKEN = "SYSTEM-TOKEN-SECRET-456";
const igChannel = (over: Row = {}): Row => channel({
  id: "ch-ig", platform: "instagram", external_id: IG, page_id: PAGE, name: "Atelier IG", username: "atelier_beaute_nassymahalima", token_source: "vayro_system", token_ciphertext: null,
  comments_since: null, comments_cursor: {}, comments_failures: 0, comments_backoff_until: null, ...over,
});
const igListing = (updatedMsAgo: number) => ({ data: [{ id: "t_ig", updated_time: graphTime(updatedMsAgo), participants: { data: [{ id: "IGSID1", username: "amira.tn" }, { id: IG, username: "atelier_beaute_nassymahalima" }] } }] });
const igThread = (messages: { id: string; text: string; fromUs: boolean; msAgo: number }[]) => ({
  id: "t_ig", messages: { data: messages.map((m) => ({ id: m.id, message: m.text, from: m.fromUs ? { id: IG, username: "atelier_beaute_nassymahalima" } : { id: "IGSID1", username: "amira.tn" }, created_time: graphTime(m.msAgo) })).reverse() },
});

describe("an Instagram channel on VAYRO's system token", () => {
  beforeEach(() => {
    tables.social_channels = [igChannel()];
    meta = {
      [`GET ${IG}/conversations`]: { body: igListing(30_000) },
      "GET t_ig": { body: igThread([{ id: "m_old", text: "old question", fromUs: false, msAgo: 900_000 }, { id: "m_ig", text: "Salam, 9adech brushing?", fromUs: false, msAgo: 30_000 }]) },
    };
  });

  it("reads the Instagram account's own conversations with the system token (no page token) and answers like the webhook", async () => {
    const { pollAssistantChannels } = await import("./poll");
    expect(await pollAssistantChannels()).toMatchObject({ ok: true, read: 1, stored: 1, errors: 0, replies: { tried: 1, sent: 1 } });
    expect(storeInbound.mock.calls.map((c) => c[0])).toEqual([{ platform: "instagram", accountId: IG, userId: "IGSID1", mid: "m_ig", text: "Salam, 9adech brushing?", echo: false, at: expect.any(Date) }]);
    expect(respondToConversation).toHaveBeenCalledWith("conv-IGSID1");
    const list = calls.find((c) => c.path === `${IG}/conversations`)!;
    expect(list.params.get("platform")).toBe("instagram");
    expect(calls.every((c) => c.version === "v21.0" && c.auth === `Bearer ${SYSTEM_TOKEN}` && !c.params.has("access_token") && !c.params.has("appsecret_proof"))).toBe(true);
    expect(calls.some((c) => c.path.startsWith(PAGE))).toBe(false);
    expect((settingsRow().last_run as { channels: { token?: string; state: string }[] }).channels[0]).toMatchObject({ token: "vayro_system", state: "polled" });
    expect(ch().poll_error).toBeNull();
  });

  it("subscribes the Instagram account to «Vayro studio» once when messages are missing", async () => {
    Object.assign(ch(), { poll_since: null, subscription_checked_at: null, subscription_status: null });
    meta[`GET ${IG}/subscribed_apps`] = { body: { data: [{ subscribed_fields: ["comments"] }] } };
    meta[`POST ${IG}/subscribed_apps`] = { body: { success: true } };
    const { pollAssistantChannels } = await import("./poll");
    expect(await pollAssistantChannels()).toMatchObject({ ok: true, initialized: 1 });
    const post = calls.filter((c) => c.method === "POST");
    expect(post).toHaveLength(1);
    expect(post[0]).toMatchObject({ version: "v21.0", path: `${IG}/subscribed_apps`, auth: `Bearer ${SYSTEM_TOKEN}` });
    expect(post[0]!.params.get("subscribed_fields")).toBe("messages");
    expect(ch().subscription_status).toBe("subscribed without messages (comments): subscribed by the poller with VAYRO's system token (messages)");
    expect(ch().subscribe_attempted_at).toBeTruthy();

    // the daily check: already subscribed, nothing more
    meta[`GET ${IG}/subscribed_apps`] = { body: { data: [{ subscribed_fields: ["messages", "comments"] }] } };
    ch().subscription_checked_at = ago(25 * 3600_000);
    calls.length = 0;
    await pollAssistantChannels();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
    expect(ch().subscription_status).toBe("subscribed (messages, comments)");
  });

  it("still subscribes once when the account's subscription cannot be read", async () => {
    Object.assign(ch(), { subscription_checked_at: null, subscription_status: null });
    meta[`GET ${IG}/subscribed_apps`] = { status: 400, body: { error: { message: "Unsupported get request", code: 100 } } };
    meta[`POST ${IG}/subscribed_apps`] = { body: { success: true } };
    const { pollAssistantChannels } = await import("./poll");
    await pollAssistantChannels();
    expect(calls.filter((c) => c.method === "POST").map((c) => c.path)).toEqual([`${IG}/subscribed_apps`]);
    expect(ch().subscription_status).toContain("check failed: Unsupported get request");
    expect(ch().subscription_status).toContain("subscribed by the poller with VAYRO's system token");
    expect(storeInbound).toHaveBeenCalledTimes(1); // the reading goes on
  });

  it("is an error on the channel, never a crash, when the system token is not saved", async () => {
    const integrations = await import("@/lib/integrations");
    const spy = vi.spyOn(integrations, "loadCredentials").mockImplementation(async (p: string) =>
      (p === "meta" ? { config: { appId: "APP1", graphVersion: "v26.0", verifyToken: "verify-token-xyz" }, secrets: { appSecret: "app-secret-xyz-123" } } : null) as never);
    const { pollAssistantChannels } = await import("./poll");
    expect(await pollAssistantChannels()).toMatchObject({ ok: true, read: 0 });
    expect(calls).toHaveLength(0);
    expect(ch().poll_error).toContain("system token is not saved");
    spy.mockRestore();
  });

  it("backs off on a Meta limit like a page channel, and never stores the system token", async () => {
    meta[`GET ${IG}/conversations`] = { status: 403, body: { error: { message: `(#4) limit reached for ${SYSTEM_TOKEN}`, code: 4 } } };
    const { pollAssistantChannels } = await import("./poll");
    expect(await pollAssistantChannels()).toMatchObject({ errors: 1 });
    expect(String(ch().poll_error)).toContain("rate_limit");
    expect(JSON.stringify(tables)).not.toContain(SYSTEM_TOKEN);
  });

  it("answers comments only while comments_enabled is on", async () => {
    ch().comments_since = ago(600_000);
    meta[`GET ${IG}/media`] = { body: { data: [{ id: "M1", caption: "Promo", timestamp: graphTime(86400_000), comments_count: 0 }] } };
    const { pollAssistantChannels } = await import("./poll");
    const off = await pollAssistantChannels();
    expect(off.comments).toBeUndefined();
    expect(calls.some((c) => c.path === `${IG}/media`)).toBe(false);

    Object.assign(settingsRow(), { comments_enabled: true, comments_enabled_since: ago(3600_000) });
    calls.length = 0;
    const on = await pollAssistantChannels();
    expect(on.comments).toEqual({ replied: 0, skipped: 0, flagged: 0, failed: 0 });
    expect(calls.filter((c) => c.path === `${IG}/media`)).toHaveLength(1);
    expect((settingsRow().last_run as { comments: { channels: { state: string }[] } }).comments.channels[0]).toMatchObject({ state: "checked" });
    expect(ch().comments_cursor).toEqual({ M1: 0 });
  });

  it("never runs comments for a channel on the page token", async () => {
    tables.social_channels = [channel()];
    meta[`GET ${PAGE}/conversations`] = { body: listing(30_000) };
    meta["GET t_1"] = { body: thread([{ id: "m_new", text: "Salam", fromPage: false, msAgo: 30_000 }]) };
    Object.assign(settingsRow(), { comments_enabled: true, comments_enabled_since: ago(3600_000) });
    const { pollAssistantChannels } = await import("./poll");
    const r = await pollAssistantChannels();
    expect(r.comments).toBeUndefined();
    expect(calls.some((c) => c.path.endsWith("/media"))).toBe(false);
  });

  it("diagnoses the channel through the system token, without ever printing it", async () => {
    settingsRow().diagnose_requested_at = ago(1000);
    meta["GET debug_token"] = { body: { data: { type: "SYSTEM_USER", app_id: "1143984845149867", application: "Vayro studio", is_valid: true, expires_at: 0,
      scopes: ["instagram_basic", "instagram_manage_messages", "instagram_manage_comments", "pages_show_list"], granular_scopes: [{ scope: "instagram_manage_comments", target_ids: [IG] }] } } };
    meta[`GET ${IG}`] = { body: { id: IG, username: "atelier_beaute_nassymahalima" } };
    meta[`GET ${IG}/subscribed_apps`] = { body: { data: [{ subscribed_fields: ["messages"] }] } };
    meta[`GET ${IG}/media`] = { body: { data: [{ id: "M1", timestamp: graphTime(86400_000), comments_count: 2 }] } };
    const { runAssistantPollRequests } = await import("./poll");
    expect(await runAssistantPollRequests()).toBe(true);
    const report = String(settingsRow().last_diagnosis);
    expect(report).toContain('"token_source": "vayro_system"');
    expect(report).toContain("token (VAYRO's system token)");
    expect(report).toContain('"system_token_saved": true');
    expect(report).toContain('"app_matches_vayro_studio": true');
    expect(report).toContain('"instagram_manage_comments": "granted for this account"');
    expect(report).toContain('"same_account": true');
    expect(report).toContain('"vayro_studio_subscribed_with_messages": true');
    expect(report).toContain('"conversations_on_first_page": 1');
    expect(report).toContain('"comments_count": 2');
    expect(report).toContain("comments (assistant_comment_replies)");
    expect(report).not.toContain(SYSTEM_TOKEN);
    expect(calls.every((c) => c.method === "GET" && c.version === "v21.0")).toBe(true);
    expect(calls.some((c) => c.path === "debug_token" && c.params.get("input_token") === SYSTEM_TOKEN)).toBe(true);
  });
});
