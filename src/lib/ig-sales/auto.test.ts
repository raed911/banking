import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTO_GRACE_MS, autoCutoff, autoDelayMs, autoSendDecision, type AutoDraft, type AutoThread, type IgMessage } from "./core";

const NOW = Date.parse("2026-12-17T12:00:00Z");
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();
const msg = (id: string, fromUs: boolean, msAgo: number): IgMessage => ({ id, text: "x", fromId: fromUs ? "us" : "c", fromUs, at: iso(msAgo) });
const draft = (over: Partial<AutoDraft> = {}): AutoDraft => ({ id: "d1", createdAt: iso(4 * 60_000), handoff: false, answersMessageIds: ["m1"], ...over });
const thread = (over: Partial<AutoThread> = {}): AutoThread => ({ status: "bot", messages: [msg("m1", false, 5 * 60_000)], lastCustomerMessageAt: iso(5 * 60_000), lastAutoSentAt: null, handoffLineSentAt: null, ...over });
const s = (over: Partial<Parameters<typeof autoSendDecision>[2]> = {}) => ({ autoSince: iso(3_600_000), hourlyCap: 20, dailyCap: 150, sentHour: 0, sentDay: 0, ...over });

describe("automatic mode rules", () => {
  it("waits 60 to 180 seconds, always the same for one draft", () => {
    for (const id of ["a", "d1", "9b2f1c3e-0000-4000-8000-000000000000"]) {
      expect(autoDelayMs(id)).toBeGreaterThanOrEqual(60_000);
      expect(autoDelayMs(id)).toBeLessThanOrEqual(180_000);
      expect(autoDelayMs(id)).toBe(autoDelayMs(id));
    }
  });
  it("sends a fresh reply to the customer's latest message", () => {
    expect(autoSendDecision(draft(), thread(), s(), NOW)).toEqual({ send: true });
  });
  it("is never on without a switch time", () => {
    expect(autoCutoff(null, NOW)).toBeNull();
    expect(autoSendDecision(draft(), thread(), s({ autoSince: null }), NOW)).toEqual({ send: false, reason: "too_old" });
  });
  it("does not mass-send the drafts that were waiting before the switch", () => {
    const justSwitched = s({ autoSince: iso(60_000) });
    // waiting for 2 hours → stays for a person; written 10 minutes before the switch → still in the grace period
    expect(autoSendDecision(draft({ createdAt: iso(2 * 3_600_000) }), thread(), justSwitched, NOW)).toEqual({ send: false, reason: "too_old" });
    expect(autoSendDecision(draft({ createdAt: iso(60_000 + AUTO_GRACE_MS + 1000) }), thread(), justSwitched, NOW)).toEqual({ send: false, reason: "too_old" });
    expect(autoSendDecision(draft({ createdAt: iso(10 * 60_000) }), thread(), justSwitched, NOW)).toEqual({ send: true });
  });
  it("never sends a draft older than half an hour, even long after the switch", () => {
    expect(autoSendDecision(draft({ createdAt: iso(40 * 60_000) }), thread(), s({ autoSince: iso(86_400_000) }), NOW)).toEqual({ send: false, reason: "too_old" });
  });
  it("waits a human-like moment after the customer's message", () => {
    const t = thread({ messages: [msg("m1", false, 20_000)], lastCustomerMessageAt: iso(20_000) });
    expect(autoSendDecision(draft({ createdAt: iso(5_000) }), t, s(), NOW)).toEqual({ send: false, reason: "wait" });
  });
  it("never sends twice in a row without a customer reply", () => {
    const answered = thread({ messages: [msg("m1", false, 5 * 60_000), msg("m2", true, 60_000)] });
    expect(autoSendDecision(draft(), answered, s(), NOW)).toEqual({ send: false, reason: "not_latest" });
    expect(autoSendDecision(draft(), thread({ lastAutoSentAt: iso(60_000) }), s(), NOW)).toEqual({ send: false, reason: "already_answered" });
    // the customer wrote again after the draft was written: this draft no longer answers the latest message
    const newer = thread({ messages: [msg("m1", false, 5 * 60_000), msg("m3", false, 4 * 60_000)], lastCustomerMessageAt: iso(4 * 60_000) });
    expect(autoSendDecision(draft(), newer, s(), NOW)).toEqual({ send: false, reason: "not_latest" });
  });
  it("respects the 24 h window", () => {
    const t = thread({ messages: [msg("m1", false, 25 * 3_600_000)], lastCustomerMessageAt: iso(25 * 3_600_000) });
    expect(autoSendDecision(draft(), t, s(), NOW)).toEqual({ send: false, reason: "window_closed" });
  });
  it("respects the hourly and daily caps", () => {
    expect(autoSendDecision(draft(), thread(), s({ sentHour: 20 }), NOW)).toEqual({ send: false, reason: "hourly_cap" });
    expect(autoSendDecision(draft(), thread(), s({ sentDay: 150 }), NOW)).toEqual({ send: false, reason: "daily_cap" });
  });
  it("stays silent on threads Raed handles, and sends the handoff line only once", () => {
    expect(autoSendDecision(draft(), thread({ status: "needs_raed" }), s(), NOW)).toEqual({ send: false, reason: "status" });
    expect(autoSendDecision(draft(), thread({ status: "raed_handles" }), s(), NOW)).toEqual({ send: false, reason: "status" });
    const handoff = draft({ handoff: true });
    expect(autoSendDecision(handoff, thread({ status: "needs_raed" }), s(), NOW)).toEqual({ send: true });
    expect(autoSendDecision(handoff, thread({ status: "bot" }), s(), NOW)).toEqual({ send: false, reason: "status" });
    expect(autoSendDecision(handoff, thread({ status: "needs_raed", handoffLineSentAt: iso(10 * 3_600_000), lastAutoSentAt: iso(10 * 3_600_000) }), s(), NOW)).toEqual({ send: false, reason: "handoff_line_sent" });
  });
});

// ---- the cron sender, with a fake database and a fake Instagram (nothing real is ever sent) ----
type Row = Record<string, unknown>;
let drafts: Row[];
let threadRow: Row;
let autoSentRows: Row[];
const updates: { table: string; payload: Row; filters: Record<string, unknown> }[] = [];
const inserts: { table: string; payload: Row }[] = [];

function builder(table: string) {
  let op = "select", payload: Row = {}, head = false;
  const filters: Record<string, unknown> = {};
  const b: Record<string, unknown> = {};
  b.select = (_c?: string, o?: { head?: boolean }) => { if (o?.head) head = true; return b; };
  for (const m of ["order", "limit", "gte"]) b[m] = () => b;
  b.eq = (k: string, v: unknown) => { filters[k] = v; return b; };
  b.is = (k: string, v: unknown) => { filters[`${k}:is`] = v; return b; };
  b.update = (p: Row) => { op = "update"; payload = p; return b; };
  b.insert = (p: Row) => { op = "insert"; payload = p; inserts.push({ table, payload: p }); return b; };
  const result = () => {
    if (op === "insert") return { data: null, error: null };
    if (op === "update") {
      updates.push({ table, payload, filters: { ...filters } });
      if (table === "ig_sales_drafts") {
        const d = drafts.find((x) => x.id === filters.id);
        // the claim only succeeds on a draft that is still pending and was never tried
        if (!d || (filters.status && d.status !== filters.status) || ("auto_attempted_at:is" in filters && d.auto_attempted_at)) return { data: null, error: null };
        Object.assign(d, payload);
        return { data: { id: d.id }, error: null };
      }
      return { data: null, error: null };
    }
    if (table === "ig_sales_drafts") {
      if (head) return { count: autoSentRows.length, data: null, error: null };
      if (filters.auto_sent) return { data: autoSentRows, error: null };
      return { data: drafts.filter((d) => d.status === "pending" && !d.auto_attempted_at), error: null };
    }
    if (table === "ig_sales_threads") return { data: threadRow, error: null };
    return { data: null, error: null };
  };
  b.maybeSingle = () => Promise.resolve(result());
  b.then = (resolve: (v: unknown) => unknown) => Promise.resolve(resolve(result()));
  return b;
}
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: (t: string) => builder(t) }) }));
vi.mock("@/lib/integrations", () => ({ loadCredentials: async () => null }));
vi.mock("@anthropic-ai/sdk", () => ({ default: class { static APIError = class extends Error {}; } }));

const creds = { igUserId: "us", token: "test-token" };
const settings = (over: Row = {}) => ({ enabled: true, mode: "auto", model: "claude-sonnet-5-5", hourly_cap: 20, daily_cap: 150, auto_since: new Date(Date.now() - 3_600_000).toISOString(), ...over });
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

beforeEach(() => {
  updates.length = 0; inserts.length = 0; autoSentRows = [];
  drafts = [{ id: "d1", thread_id: "t1", draft_text: "Ahla! Chnowa el business mte3ek?", handoff: false, answers_message_ids: ["m1"], created_at: ago(4 * 60_000), status: "pending", auto_attempted_at: null }];
  threadRow = { id: "t1", status: "bot", customer_igsid: "555", last_customer_message_at: ago(5 * 60_000), messages: [{ id: "m1", text: "salam", fromId: "555", fromUs: false, at: ago(5 * 60_000) }] };
});
afterEach(() => vi.unstubAllGlobals());

describe("autoSendDrafts", () => {
  it("claims the draft, sends it once and records it as an automatic send", async () => {
    const f = vi.fn(async () => Response.json({ message_id: "mid1" }));
    vi.stubGlobal("fetch", f);
    const { autoSendDrafts } = await import("./server");
    expect(await autoSendDrafts(settings(), creds)).toEqual({ sent: 1, stopped: false });
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toContain("/us/messages");
    expect(JSON.parse(String(init.body))).toEqual({ recipient: { id: "555" }, message: { text: "Ahla! Chnowa el business mte3ek?" } });
    expect(drafts[0]).toMatchObject({ status: "sent", auto_sent: true, sent_message_id: "mid1" });
    expect(inserts.some((i) => i.table === "audit_logs" && i.payload.action === "ig_sales.auto_sent")).toBe(true);
    // a second run finds nothing to send
    expect(await autoSendDrafts(settings(), creds)).toEqual({ sent: 0, stopped: false });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("leaves old pending drafts alone right after the switch", async () => {
    drafts[0]!.created_at = ago(3 * 3_600_000);
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const { autoSendDrafts } = await import("./server");
    expect(await autoSendDrafts(settings({ auto_since: ago(30_000) }), creds)).toEqual({ sent: 0, stopped: false });
    expect(f).not.toHaveBeenCalled();
    expect(drafts[0]!.status).toBe("pending");
  });

  it("does nothing without a switch time", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const { autoSendDrafts } = await import("./server");
    expect(await autoSendDrafts(settings({ auto_since: null }), creds)).toEqual({ sent: 0, stopped: false });
    expect(f).not.toHaveBeenCalled();
  });

  it("stops by itself when Instagram refuses, and never retries that draft", async () => {
    const f = vi.fn(async () => Response.json({ error: { message: "(#613) Calls to this api have exceeded the rate limit.", code: 613 } }, { status: 400 }));
    vi.stubGlobal("fetch", f);
    const { autoSendDrafts } = await import("./server");
    expect(await autoSendDrafts(settings(), creds)).toEqual({ sent: 0, stopped: true });
    expect(drafts[0]).toMatchObject({ status: "pending", auto_sent: false });
    expect(drafts[0]!.auto_attempted_at).toBeTruthy();
    const stop = updates.find((u) => u.table === "ig_sales_settings");
    expect(stop?.payload.mode).toBe("draft");
    expect(String(stop?.payload.last_poll_error)).toContain("auto mode stopped");
    expect(await autoSendDrafts(settings(), creds)).toEqual({ sent: 0, stopped: false });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("respects the hourly cap", async () => {
    autoSentRows = Array.from({ length: 20 }, () => ({ sent_at: ago(20 * 3_600_000), handoff: false }));
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const { autoSendDrafts } = await import("./server");
    expect(await autoSendDrafts(settings(), creds)).toEqual({ sent: 0, stopped: false });
    expect(f).not.toHaveBeenCalled();
  });
});

describe("Instagram refusals", () => {
  it("keep the raw code and subcode on the draft", async () => {
    const f = vi.fn(async () => Response.json({ error: { message: "(#10) This message is sent outside of allowed window.", code: 10, error_subcode: 2018278 } }, { status: 400 }));
    vi.stubGlobal("fetch", f);
    const { autoSendDrafts } = await import("./server");
    await autoSendDrafts(settings(), creds);
    expect(drafts[0]!.error).toBe("(#10) This message is sent outside of allowed window. [code 10, subcode 2018278, http 400]");
  });
});
