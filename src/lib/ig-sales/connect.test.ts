import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { verifyMetaSignature } from "@/lib/meta/webhook";
import { formatReport, igWebhookEvents, linkedPage, scrub } from "./webhook";

// ---- fakes: no network, no database ----
const rows: Record<string, unknown> = {};
function builder(table: string) {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "not", "or", "order", "limit", "update", "insert"]) b[m] = () => b;
  b.maybeSingle = () => Promise.resolve({ data: rows[table] ?? null, error: null });
  b.then = (resolve: (v: unknown) => unknown) => Promise.resolve(resolve({ data: rows[`${table}[]`] ?? [], error: null }));
  return b;
}
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: (t: string) => builder(t) }) }));
vi.mock("@/lib/integrations", () => ({ loadCredentials: async () => null }));

import { diagnoseIg, subscribeIgWebhook, type GraphFn, type IgConnection } from "./connect";

const US = "17841413759076643";
const TOKEN = "EAAG-system-user-token-0123456789abcdefghijklmnopqrstuvwxyz";
const PAGE_TOKEN = "EAAG-page-token-zyxwvutsrqponmlkjihgfedcba9876543210";
const SECRET = "0123456789abcdef0123456789abcdef";
const conn: IgConnection = { igUserId: US, token: TOKEN, appId: "1143984845149867", appSecret: SECRET, verifyToken: "verify-token-123456" };
const pagesAnswer = { data: [
  { id: "111", name: "Other", access_token: "EAAG-other-page-token-000000000000", instagram_business_account: { id: "999" } },
  { id: "222", name: "Vayro", access_token: PAGE_TOKEN, tasks: ["MESSAGING"], instagram_business_account: { id: US, username: "vayrocard.company" } },
] };

type Seen = { path: string; method: string; token?: string; params?: Record<string, string> };
function fakeGraph(over: Record<string, { ok: boolean; status: number; json: unknown }> = {}) {
  const seen: Seen[] = [];
  const g: GraphFn = async (path, call = {}) => {
    const method = call.method ?? "GET";
    seen.push({ path, method, token: call.token, params: call.params });
    const key = `${method} ${path}`;
    if (over[key]) return over[key]!;
    if (path === "me/accounts") return { ok: true, status: 200, json: pagesAnswer };
    if (path === "debug_token") return { ok: true, status: 200, json: { data: { type: "SYSTEM_USER", app_id: "1143984845149867", is_valid: true, scopes: ["instagram_basic", "instagram_manage_messages"], expires_at: 0 } } };
    if (path.endsWith("/subscriptions")) return { ok: true, status: 200, json: { data: [{ object: "instagram", callback_url: "https://x/api/ig-sales/webhook", active: true, fields: [{ name: "messages" }] }] } };
    return { ok: true, status: 200, json: method === "POST" ? { success: true } : { data: [] } };
  };
  return { g, seen };
}

beforeEach(() => { for (const k of Object.keys(rows)) delete rows[k]; });

describe("Instagram webhook body", () => {
  it("counts the messaging events of our account only", () => {
    const body = { object: "instagram", entry: [{ id: US, messaging: [{ sender: { id: "5" }, message: { mid: "m" } }, {}] }, { id: "42", messaging: [{}] }] };
    expect(igWebhookEvents(body, US)).toEqual({ object: "instagram", events: 2, foreign: 1 });
  });
  it("accepts the 'changes' form and ignores other objects and junk", () => {
    expect(igWebhookEvents({ object: "instagram", entry: [{ id: US, changes: [{ field: "messages" }, { field: "comments" }] }] }, US).events).toBe(1);
    expect(igWebhookEvents({ object: "user", entry: [{ id: US, messaging: [{}] }] }, US).events).toBe(0);
    expect(igWebhookEvents(null, US)).toEqual({ object: "?", events: 0, foreign: 0 });
    expect(igWebhookEvents({ object: "instagram", entry: "x" }, US).events).toBe(0);
  });
  it("is only trusted when signed with the app secret", () => {
    const raw = JSON.stringify({ object: "instagram", entry: [] });
    const sig = `sha256=${createHmac("sha256", SECRET).update(raw).digest("hex")}`;
    expect(verifyMetaSignature(raw, sig, SECRET)).toBe(true);
    expect(verifyMetaSignature(raw, sig, "another-secret")).toBe(false);
    expect(verifyMetaSignature(`${raw} `, sig, SECRET)).toBe(false);
    expect(verifyMetaSignature(raw, null, SECRET)).toBe(false);
  });
});

describe("scrub", () => {
  it("drops token fields and blanks known secrets wherever they appear", () => {
    const out = JSON.stringify(scrub({ access_token: TOKEN, nested: [{ token: "x", note: `sent with ${TOKEN}` }], app_secret: SECRET, id: "222" }, [TOKEN, SECRET]));
    expect(out).not.toContain(TOKEN);
    expect(out).not.toContain(SECRET);
    expect(out).not.toContain("access_token");
    expect(out).toContain("[hidden]");
    expect(out).toContain("222");
  });
  it("finds the Page linked to our Instagram account", () => {
    expect(linkedPage(pagesAnswer.data, US)?.id).toBe("222");
    expect(linkedPage(pagesAnswer.data, "1")).toBeNull();
  });
  it("formats the steps as plain text", () => {
    const text = formatReport("t", [{ step: "a", ok: true, answer: { x: 1 } }, { step: "b", ok: false, answer: "no" }], new Date(0));
    expect(text).toContain("[OK] a");
    expect(text).toContain("[FAILED] b\nno");
  });
});

describe("«ربط الاستقبال»", () => {
  it("subscribes the Instagram account and the linked Page with the Page's own token, without showing any token", async () => {
    const { g, seen } = fakeGraph();
    const r = await subscribeIgWebhook(conn, g);
    expect(r.ok).toBe(true);
    const posts = seen.filter((s) => s.method === "POST");
    expect(posts.map((p) => p.path)).toEqual([`${US}/subscribed_apps`, "222/subscribed_apps"]);
    expect(posts[0]!.token).toBe(TOKEN);
    expect(posts[1]!.token).toBe(PAGE_TOKEN);
    expect(posts.every((p) => p.params?.subscribed_fields === "messages")).toBe(true);
    for (const secret of [TOKEN, PAGE_TOKEN, SECRET, "EAAG-other-page-token-000000000000"]) expect(r.report).not.toContain(secret);
    expect(r.report).toContain("subscribed through: instagram account + facebook page");
  });
  it("reports Meta's exact refusal and still tries the Page", async () => {
    const refusal = { error: { message: "(#100) Tried accessing nonexisting field (subscribed_apps)", code: 100, type: "GraphMethodException" } };
    const { g } = fakeGraph({ [`POST ${US}/subscribed_apps`]: { ok: false, status: 400, json: refusal } });
    const r = await subscribeIgWebhook(conn, g);
    expect(r.ok).toBe(true);
    expect(r.report).toContain("[FAILED] POST /17841413759076643/subscribed_apps");
    expect(r.report).toContain("nonexisting field");
    expect(r.report).toContain("subscribed through: facebook page");
  });
  it("says so when no Page of the token is linked to the account", async () => {
    const { g, seen } = fakeGraph({
      [`POST ${US}/subscribed_apps`]: { ok: false, status: 400, json: { error: { message: "no", code: 100 } } },
      "GET me/accounts": { ok: true, status: 200, json: { data: [pagesAnswer.data[0]] } },
    });
    const r = await subscribeIgWebhook(conn, g);
    expect(r.ok).toBe(false);
    expect(seen.filter((s) => s.method === "POST")).toHaveLength(1);
    expect(r.report).toContain("no Page managed by this token is linked");
    expect(r.report).toContain("no subscription could be made");
  });
});

describe("«تشخيص»", () => {
  it("only reads, and shows token facts, Page, subscriptions and the last refused send without any secret", async () => {
    rows["ig_sales_drafts[]"] = [{ error: "(#10) outside allowed window [code 10, subcode 2534022, http 400]", status: "pending", created_at: "2026-12-17T09:00:00Z", sent_at: null, thread_id: "t1" }];
    rows.ig_sales_settings = { enabled: true, mode: "auto", last_polled_at: null, last_poll_error: null, last_webhook_at: null };
    const { g, seen } = fakeGraph();
    const text = await diagnoseIg(conn, "https://vayrocard.company/api/ig-sales/webhook", g);
    expect(seen.every((s) => s.method === "GET")).toBe(true);
    const dbg = seen.find((s) => s.path === "debug_token")!;
    expect(dbg.params).toEqual({ input_token: TOKEN, access_token: `1143984845149867|${SECRET}` });
    expect(text).toContain("SYSTEM_USER");
    expect(text).toContain("instagram_manage_messages");
    expect(text).toContain('"linked_page": "222"');
    expect(text).toContain("subcode 2534022");
    expect(text).toContain("https://vayrocard.company/api/ig-sales/webhook");
    expect(text).toContain('"app_secret_saved": true');
    for (const secret of [TOKEN, PAGE_TOKEN, SECRET, conn.verifyToken!]) expect(text).not.toContain(secret);
  });
  it("for the Reels: whether the token may publish (asked to the token itself), the publishing quota and the queue, without any secret", async () => {
    const self = { data: { type: "SYSTEM_USER", app_id: "1143984845149867", is_valid: true, expires_at: 0, scopes: ["instagram_basic", "instagram_content_publish", "instagram_manage_messages"] } };
    const quota = { data: [{ quota_usage: 2, config: { quota_total: 100, quota_duration: 86400 } }] };
    const { g, seen } = fakeGraph({ [`GET ${US}/content_publishing_limit`]: { ok: true, status: 200, json: quota } });
    const g2: GraphFn = (path, call = {}) => (path === "debug_token" && call.params?.access_token === TOKEN ? (seen.push({ path, method: "GET", params: call.params }), Promise.resolve({ ok: true, status: 200, json: self })) : g(path, call));
    const soon = new Date(Date.now() + 90 * 60_000).toISOString();
    rows["ig_publish_queue[]"] = [
      { name: "d7-gym", status: "scheduled", publish_at: soon, started_at: null, published_at: null, permalink: null, error: null, attempts: 0, container_id: null, updated_at: soon },
      { name: "d6-cafe", status: "published", publish_at: "2026-12-17T18:00:00Z", started_at: "2026-12-17T18:00:10Z", published_at: "2026-12-17T18:03:00Z", permalink: "https://www.instagram.com/reel/DPub1/", error: null, attempts: 1, container_id: "C1", updated_at: "2026-12-17T18:03:00Z" },
    ];
    const text = await diagnoseIg(conn, "https://vayrocard.company/api/ig-sales/webhook", g2);
    expect(seen.every((s) => s.method === "GET")).toBe(true);
    expect(seen.filter((s) => s.path === "debug_token").map((s) => s.params?.access_token)).toEqual([`1143984845149867|${SECRET}`, TOKEN]);
    expect(seen.find((s) => s.path === `${US}/content_publishing_limit`)?.params).toEqual({ fields: "quota_usage,config" });
    expect(text).toContain("[OK] instagram_content_publish: yes");
    expect(text).toContain('"quota_total": 100');
    expect(text).toContain('"scheduled": 1');
    expect(text).toContain('"name": "d7-gym"');
    expect(text).toContain("https://www.instagram.com/reel/DPub1/");
    for (const secret of [TOKEN, PAGE_TOKEN, SECRET, conn.verifyToken!]) expect(text).not.toContain(secret);
  });
  it("says plainly when the token may not publish Reels", async () => {
    const { g } = fakeGraph();
    const text = await diagnoseIg(conn, "https://x/api/ig-sales/webhook", g);
    expect(text).toContain("[FAILED] instagram_content_publish: no");
    expect(text).toContain("replace it with one that has instagram_content_publish");
  });
  it("without the app secret it says what is missing and asks the token about itself", async () => {
    const { g, seen } = fakeGraph({ "GET debug_token": { ok: false, status: 400, json: { error: { message: "(#100) You must provide an app access token", code: 100 } } } });
    const text = await diagnoseIg({ ...conn, appSecret: null }, "https://x/api/ig-sales/webhook", g);
    expect(seen.find((s) => s.path === "debug_token")!.params!.access_token).toBe(TOKEN);
    expect(seen.some((s) => s.path === "me/permissions")).toBe(true);
    expect(seen.some((s) => s.path.endsWith("/subscriptions"))).toBe(false);
    expect(text).toContain("needs the App Secret");
    expect(text).not.toContain(TOKEN);
  });
});
