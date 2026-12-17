import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ---- fakes: database, credentials, Claude, Instagram (no network, nothing is ever sent) ----
type Op = { table: string; op: string; payload?: unknown };
const ops: Op[] = [];
let settings: Record<string, unknown> | null;
let takeCall: number | null;

function builder(table: string) {
  let kind = "select";
  let payload: unknown;
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in", "is", "order", "limit", "gte", "single", "maybeSingle"]) b[m] = () => b;
  for (const m of ["update", "upsert", "insert"]) b[m] = (p: unknown) => { kind = m; payload = p; ops.push({ table, op: m, payload: p }); return b; };
  b.then = (resolve: (v: unknown) => unknown) => {
    let data: unknown = null;
    if (table === "ig_sales_settings" && kind === "select") data = settings;
    else if (table === "ig_sales_threads" && kind === "select") data = [];
    else if (table === "ig_sales_threads") data = { id: "t1", status: "bot", last_handled_message_id: null, ...(payload as object) };
    else if (table === "plans") data = { trial_days: 14 };
    else if (kind === "select") data = [];
    return Promise.resolve(resolve({ data, error: null }));
  };
  return b;
}
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: (t: string) => builder(t), rpc: (name: string) => { ops.push({ table: name, op: "rpc" }); return Promise.resolve({ data: takeCall, error: null }); } }),
}));
vi.mock("@/lib/integrations", () => ({
  loadCredentials: async (p: string) => (p === "instagram_vayro" ? { config: { igUserId: "17841413759076643" }, secrets: { accessToken: "test-token" } } : p === "anthropic" ? { config: {}, secrets: { apiKey: "sk-ant-test" } } : null),
}));
const create = vi.fn();
vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error { status = 500; }
  class Anthropic { static APIError = APIError; beta = { messages: { create } }; }
  return { default: Anthropic };
});

const US = "17841413759076643";
const calls: { url: string; method: string }[] = [];
function fakeFetch(newestFromUs: boolean) {
  return vi.fn(async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url: url.pathname, method: init?.method ?? "GET" });
    if (url.pathname.endsWith("/conversations")) {
      return Response.json({ data: [{ id: "conv1", updated_time: "2099-01-01T10:00:00+0000", participants: { data: [{ id: US }, { id: "555", username: "cafe.x" }] } }] });
    }
    const now = Date.now();
    const data = [
      { id: "m1", message: "salam, chnowa vayro?", from: { id: "555" }, created_time: new Date(now - 60_000).toISOString() },
      ...(newestFromUs ? [{ id: "m2", message: "Ahla!", from: { id: US }, created_time: new Date(now).toISOString() }] : []),
    ].reverse();
    return Response.json({ id: "conv1", messages: { data } });
  });
}

beforeEach(() => {
  ops.length = 0; calls.length = 0; create.mockReset();
  settings = { enabled: true, mode: "draft", model: "claude-sonnet-5-5", hourly_cap: 20, daily_cap: 150 };
  takeCall = 1;
  create.mockResolvedValue({ stop_reason: "end_turn", usage: { input_tokens: 100, output_tokens: 20 }, content: [{ type: "text", text: '{"reply":"Ahla! Chnowa el business mte3ek?","handoff":false,"reason":""}' }] });
});
afterEach(() => vi.unstubAllGlobals());

describe("pollIgSales (trial mode)", () => {
  it("writes one draft for a new customer message and never sends anything", async () => {
    vi.stubGlobal("fetch", fakeFetch(false));
    const { pollIgSales } = await import("./server");
    const r = await pollIgSales();
    expect(r).toMatchObject({ ok: true, drafts: 1 });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]![0]).toMatchObject({ model: "claude-sonnet-5-5" });
    expect(calls.every((c) => c.method === "GET" && !c.url.endsWith("/messages"))).toBe(true);
    const draft = ops.find((o) => o.table === "ig_sales_drafts" && o.op === "insert");
    expect(draft?.payload).toMatchObject({ draft_text: "Ahla! Chnowa el business mte3ek?", handoff: false, answers_message_ids: ["m1"] });
    expect(ops.find((o) => o.table === "ig_sales_drafts" && o.op === "update")?.payload).toEqual({ status: "superseded" });
  });

  it("does nothing when our message is the newest", async () => {
    vi.stubGlobal("fetch", fakeFetch(true));
    const { pollIgSales } = await import("./server");
    expect(await pollIgSales()).toMatchObject({ ok: true, drafts: 0 });
    expect(create).not.toHaveBeenCalled();
  });

  it("respects the caps (no call reserved → no Claude call)", async () => {
    takeCall = null;
    vi.stubGlobal("fetch", fakeFetch(false));
    const { pollIgSales } = await import("./server");
    expect(await pollIgSales()).toMatchObject({ drafts: 0, capped: true });
    expect(create).not.toHaveBeenCalled();
  });

  it("is a no-op when the kill switch is off", async () => {
    settings = { ...settings!, enabled: false };
    const f = fakeFetch(false);
    vi.stubGlobal("fetch", f);
    const { pollIgSales } = await import("./server");
    expect(await pollIgSales()).toEqual({ ok: true, skipped: "disabled" });
    expect(f).not.toHaveBeenCalled();
  });

  it("marks the thread for Raed on a handoff", async () => {
    create.mockResolvedValue({ stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: '{"reply":"Raed bech yjewbek","handoff":true,"reason":"wants to pay"}' }] });
    vi.stubGlobal("fetch", fakeFetch(false));
    const { pollIgSales } = await import("./server");
    await pollIgSales();
    expect(ops.some((o) => o.table === "ig_sales_threads" && o.op === "update" && (o.payload as { status?: string }).status === "needs_raed")).toBe(true);
  });

  it("keeps the conversation after the ONBOARDING note: the concierge prepares la carte, Raed is not called", async () => {
    create.mockResolvedValue({ stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: '{"reply":"Behi! Ab3athli el logo","handoff":true,"reason":"ONBOARDING: logo reçu, couleur rouge, Maps manquant"}' }] });
    vi.stubGlobal("fetch", fakeFetch(false));
    const { pollIgSales } = await import("./server");
    await pollIgSales();
    const threadUpdates = ops.filter((o) => o.table === "ig_sales_threads" && o.op === "update").map((o) => o.payload as { status?: string; handoff_reason?: string });
    expect(threadUpdates.some((u) => u.status === "needs_raed")).toBe(false);
    expect(threadUpdates.some((u) => u.handoff_reason?.startsWith("ONBOARDING:"))).toBe(true);
    expect(ops.find((o) => o.table === "ig_sales_drafts" && o.op === "insert")?.payload).toMatchObject({ handoff: false, draft_text: "Behi! Ab3athli el logo" });
  });
});
