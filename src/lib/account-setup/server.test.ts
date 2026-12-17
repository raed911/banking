// @vitest-environment node
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb, type Row } from "../../../tests/stubs/fake-db";
import { OWNER_TOKEN } from "./core";

// ---- fakes: database, storage, Instagram, the campaign sender (nothing real is ever written, sent or called) ----
const h = vi.hoisted(() => ({ processCampaign: vi.fn(), refreshWalletMerchant: vi.fn() }));
let db: ReturnType<typeof fakeDb>;
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db.client }));
vi.mock("@/lib/integrations", () => ({ loadCredentials: async (p: string) => (p === "instagram_vayro" ? { config: { igUserId: "us" }, secrets: { accessToken: "test-token" } } : null) }));
vi.mock("@anthropic-ai/sdk", () => ({ default: class { static APIError = class extends Error {}; } }));
vi.mock("@/lib/jobs", () => ({ processCampaign: h.processCampaign }));
vi.mock("@/lib/wallet/sync", () => ({ refreshWalletMerchant: h.refreshWalletMerchant }));
vi.mock("@/lib/brand", () => ({ baseUrlForMerchant: async () => "https://vayro.tn" }));

const HOUR = 3_600_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const SYSTEM = { id: null, type: "system" as const };
const OWNER = "Abc_def-123456789012345678";
const OWNER_LINK = `https://vayro.tn/join/abcd2345?owner=${OWNER}`;
const DESIGN = {
  version: 1, program_name: "Carte fidélité Café Zitouna", card_type: "stamps", stamps_required: 8, points_per_unit: 1, reward_title: "Un café offert", reward_cost: 8,
  palette: { background: "#1F3B2D", foreground: "#FFFFFF", label: "#E8C872", accent: "#E8C872" }, stamp: { style: "icon", icon: "coffee" }, glow: true, hero_strip: false,
  messages: { birthday: "Joyeux anniversaire {prenom} !", winback: "{prenom}, votre carte {commerce} vous attend !", review: "Merci {prenom} ! Votre avis compte : {avis}", proximity: "Vous êtes tout près de {commerce} !" },
  winback_days: 30, followup_dm: "Ahla! la carte متاعك حاضرة ✅\n{{join_link}}\nQollna chnowa ra2yek", test_notification: "Bonjour {prenom} ! Voilà comment vos clients reçoivent vos messages.", rationale: "test",
};

function world(over: { run?: Row; merchant?: Row; thread?: Row; settings?: Row; tables?: Record<string, Row[]> } = {}) {
  db = fakeDb({
    account_setup_runs: [{
      id: "r1", merchant_id: "m1", thread_id: "t1", status: "designed", revision: 1, source: "auto",
      inputs: { business_type: "cafe", colour_hint: "", maps_url: "https://maps.app.goo.gl/AbC123", review_url: "", tone: "", notes: "", transcript: "" }, instruction: null,
      logo: { path: "m1/setup/r1/logo.png", square_path: "m1/setup/r1/logo-square.png", width: 600, height: 600, low_res: false, has_alpha: true, background: null, ink: "#C8A060", cache: {} },
      location: { lat: 36.8, lng: 10.18, radius_m: 100 }, design: DESIGN, designed_at: ago(60_000), applied: null, applied_at: null, auto: null, test_push: null, error: null,
      owner_token: null, owner_card_id: null, owner_enrolled_at: null, ...over.run,
    }],
    merchants: [{ id: "m1", name: "Café Zitouna", city: "Tunis", industry: "cafe", status: "active", logo_path: null, maps_url: null, review_url: null, ...over.merchant }],
    ig_sales_threads: [{ id: "t1", status: "bot", handoff_reason: null, customer_igsid: "555", last_customer_message_at: ago(HOUR), messages: [{ id: "x1", text: "behi", fromId: "555", fromUs: false, at: ago(HOUR) }], ...over.thread }],
    ig_sales_settings: [{ id: true, enabled: true, concierge_auto: true, hourly_cap: 20, daily_cap: 150, mode: "draft", last_poll_error: null, ...over.settings }],
    customers: [], loyalty_cards: [], loyalty_programs: [], card_designs: [], rewards: [], enrollment_links: [], locations: [], automations: [], audit_logs: [],
    account_setup_assets: [], ig_sales_drafts: [], system_logs: [], campaigns: [], campaign_deliveries: [], wallet_passes: [], subscriptions: [],
    ...over.tables,
  }, {
    unique: {
      ig_sales_drafts: (a, b) => a.kind === "concierge" && b.kind === "concierge" && a.setup_run_id === b.setup_run_id,
      account_setup_runs: (a, b) => a.source === "auto" && b.source === "auto" && !!a.thread_id && a.thread_id === b.thread_id,
    },
    upsertKey: { card_designs: "program_id" },
    defaults: {
      ig_sales_drafts: { kind: "reply", status: "pending", auto_sent: false, auto_attempted_at: null, error: null },
      rewards: { is_milestone: false, is_active: true }, enrollment_links: { is_active: true }, locations: { is_active: true },
      campaign_deliveries: { status: "pending" },
    },
  });
  return db.tables as Record<string, Row[]>;
}
/** A run the concierge applied: its owner link is ready, the message not written yet. */
const applied = (over: Row = {}): Row => ({ status: "applied", applied_at: ago(60_000), owner_token: OWNER, auto: { state: "applied", reason: "new_merchant" }, applied: { program_id: "p1", owner_link: OWNER_LINK, join_link: "https://vayro.tn/join/abcd2345", design: DESIGN }, ...over });
const instagram = (reply: () => Response = () => Response.json({ message_id: "mid9" })) => { const f = vi.fn(async () => reply()); vi.stubGlobal("fetch", f); return f; };
const sentText = (f: ReturnType<typeof vi.fn>, i = 0) => JSON.parse(String((f.mock.calls[i] as unknown as [URL, RequestInit])[1].body)).message.text as string;

/** A run whose owner enrolled their own card, now in their Wallet. */
const owned = (over: Row = {}) => ({
  run: applied({ owner_card_id: "c1", owner_enrolled_at: ago(5 * 60_000), ...over }),
  tables: {
    loyalty_cards: [{ id: "c1", merchant_id: "m1", program_id: "p1", customer_id: "cu1", status: "active", customer: { marketing_consent: true, deleted_at: null } }],
    wallet_passes: [{ id: "w1", card_id: "c1", platform: "apple", installed_at: ago(3 * 60_000), removed_at: null }],
    subscriptions: [{ merchant_id: "m1", status: "trialing", trial_ends_at: new Date(Date.now() + 10 * 86400000).toISOString(), current_period_end: null }],
  },
});
const delivered = () => h.processCampaign.mockImplementation(async (id: string) => {
  for (const d of db.tables.campaign_deliveries!) if (d.campaign_id === id) d.status = "sent";
  return { ok: true };
});

beforeEach(() => {
  h.processCampaign.mockReset();
  h.refreshWalletMerchant.mockReset();
  // nothing may reach the network unless a test says so
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network used in a test"); }));
});
afterEach(() => vi.unstubAllGlobals());

describe("applyRun", () => {
  it("writes a brand-new account through the merchant's own validators", async () => {
    const t = world();
    const { applyRun } = await import("./server");
    const r = await applyRun("r1", { actor: SYSTEM });
    expect(r).toMatchObject({ ok: true, skipped: ["welcome_builtin"], kept: [] });
    expect(t.loyalty_programs).toHaveLength(1);
    const program = t.loyalty_programs![0]!;
    expect(program).toMatchObject({ merchant_id: "m1", name: "Carte fidélité Café Zitouna", type: "stamps", stamps_required: 8, points_per_unit: null, status: "active" });
    expect(t.card_designs).toEqual([expect.objectContaining({ program_id: program.id, background_color: "#1F3B2D", foreground_color: "#FFFFFF", stamp_icon: "coffee", logo_text: "Café Zitouna", logo_path: "m1/setup/r1/logo-square.png", strip_path: null, stamp_image_path: null, background_glow: true })]);
    expect(t.rewards).toEqual([expect.objectContaining({ program_id: program.id, name: "Un café offert", cost: 8, is_active: true })]);
    expect(t.enrollment_links).toEqual([expect.objectContaining({ program_id: program.id, require_phone: true, collect_birthday: true })]);
    const code = String(t.enrollment_links![0]!.code);
    expect(code).toMatch(/^[a-hj-km-np-z2-9]{8}$/);
    expect(t.locations).toEqual([expect.objectContaining({ merchant_id: "m1", latitude: 36.8, longitude: 10.18, geo_radius_m: 100, geo_enabled: true, geo_message: "Vous êtes tout près de {commerce} !" })]);
    expect(t.automations!.map((a) => [a.kind, a.enabled, a.message])).toEqual([
      ["winback", true, DESIGN.messages.winback], ["birthday", true, DESIGN.messages.birthday], ["review", true, DESIGN.messages.review],
    ]);
    // the Maps place page is where the clients leave their review
    expect(t.merchants![0]).toMatchObject({ maps_url: "https://maps.app.goo.gl/AbC123", review_url: "https://maps.app.goo.gl/AbC123", logo_path: "m1/setup/r1/logo-square.png" });
    const run = t.account_setup_runs![0]!;
    expect(run.status).toBe("applied");
    expect(String(run.owner_token)).toMatch(OWNER_TOKEN);
    expect(run.applied).toMatchObject({ program_id: program.id, join_link: `https://vayro.tn/join/${code}`, owner_link: `https://vayro.tn/join/${code}?owner=${run.owner_token}`, link_code: code });
    expect(t.audit_logs!.map((a) => a.action)).toContain("account_setup.applied");
    expect(h.refreshWalletMerchant).not.toHaveBeenCalled();
  });

  it("is idempotent: applying again updates what the first apply made", async () => {
    const t = world();
    const { applyRun } = await import("./server");
    expect(await applyRun("r1", { actor: SYSTEM })).toMatchObject({ ok: true });
    const token = t.account_setup_runs![0]!.owner_token;
    const changed = { ...DESIGN, reward_title: "Un croissant offert", messages: { ...DESIGN.messages, winback: "{prenom}, on vous attend chez {commerce} !" } };
    expect(await applyRun("r1", { actor: SYSTEM, design: changed })).toMatchObject({ ok: true, kept: [] });
    for (const table of ["loyalty_programs", "card_designs", "rewards", "enrollment_links", "locations"]) expect(t[table]).toHaveLength(1);
    expect(t.automations).toHaveLength(3);
    expect(t.rewards![0]).toMatchObject({ name: "Un croissant offert" });
    expect(t.automations!.find((a) => a.kind === "winback")).toMatchObject({ message: "{prenom}, on vous attend chez {commerce} !" });
    expect(t.account_setup_runs![0]!.owner_token).toBe(token);
  });

  it("refuses an account that already has clients, unless the admin forces it", async () => {
    const t = world({ tables: { customers: [{ id: "cu1", merchant_id: "m1", deleted_at: null }] } });
    const { applyRun } = await import("./server");
    expect(await applyRun("r1", { actor: SYSTEM })).toEqual({ ok: false, error: "has_clients" });
    expect(t.account_setup_runs![0]!.status).toBe("designed");
    expect(t.loyalty_programs).toEqual([]);
  });

  it("never overwrites what the merchant set up: their programme rules, location, automations and links stay", async () => {
    const t = world({
      merchant: { maps_url: "https://maps.app.goo.gl/Theirs", review_url: "https://g.page/r/theirs/review" },
      tables: {
        loyalty_programs: [{ id: "p0", merchant_id: "m1", name: "Ma carte", type: "stamps", stamps_required: 10, status: "active", updated_at: ago(HOUR) }],
        rewards: [{ id: "rw0", merchant_id: "m1", program_id: "p0", name: "Leur cadeau", cost: 10, is_milestone: false }],
        locations: [{ id: "l0", merchant_id: "m1", latitude: 36.7, longitude: 10.2, is_active: true, geo_message: "Leur message" }],
        automations: [{ id: "a0", merchant_id: "m1", kind: "winback", message: "Leur message", enabled: true, updated_at: ago(HOUR) }],
      },
    });
    const { applyRun } = await import("./server");
    // their own programme: the admin must choose (a new one, or only a new card design for theirs)
    expect(await applyRun("r1", { actor: SYSTEM })).toEqual({ ok: false, error: "choose_program" });
    expect(await applyRun("r1", { actor: SYSTEM, programId: "p0", design: { ...DESIGN, card_type: "points", reward_cost: 100 } })).toEqual({ ok: false, error: "type_locked" });
    const r = await applyRun("r1", { actor: SYSTEM, programId: "p0" });
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.kept).toEqual(expect.arrayContaining(["program_rules", "reward", "location", "automation_winback", "maps_url"]));
    expect(t.loyalty_programs).toEqual([expect.objectContaining({ id: "p0", name: "Ma carte", stamps_required: 10 })]);
    expect(t.rewards).toEqual([expect.objectContaining({ name: "Leur cadeau", cost: 10 })]);
    expect(t.card_designs).toEqual([expect.objectContaining({ program_id: "p0", background_color: "#1F3B2D" })]);
    expect(t.locations).toEqual([expect.objectContaining({ id: "l0", latitude: 36.7, geo_message: "Leur message" })]);
    expect(t.automations!.find((a) => a.kind === "winback")).toMatchObject({ id: "a0", message: "Leur message" });
    expect(t.merchants![0]).toMatchObject({ maps_url: "https://maps.app.goo.gl/Theirs", review_url: "https://g.page/r/theirs/review" });
    // their own review link is the one the review request uses
    expect(t.automations!.find((a) => a.kind === "review")).toMatchObject({ enabled: true });
  });

  it("records a location it could not resolve instead of guessing one", async () => {
    const t = world({ run: { location: {} } });
    const { applyRun } = await import("./server");
    expect(await applyRun("r1", { actor: SYSTEM })).toMatchObject({ ok: true, skipped: ["welcome_builtin", "location_unresolved"] });
    expect(t.locations).toEqual([]);
    world({ run: { location: {}, inputs: { business_type: "cafe", maps_url: "" } } });
    expect(await applyRun("r1", { actor: SYSTEM })).toMatchObject({ ok: true, skipped: expect.arrayContaining(["location_missing", "review_link_missing"]) });
    expect(db.tables.automations!.find((a) => a.kind === "review")).toMatchObject({ enabled: false });
  });

  it("refuses an invalid design and leaves the run as it was", async () => {
    const t = world({ run: { design: { ...DESIGN, messages: { ...DESIGN.messages, review: "Merci !" } } } });
    const { applyRun } = await import("./server");
    expect(await applyRun("r1", { actor: SYSTEM })).toEqual({ ok: false, error: "invalid_design", details: ["messages.review.avis_missing"] });
    expect(t.account_setup_runs![0]!.status).toBe("designed");
    expect(t.loyalty_programs).toEqual([]);
  });
});

describe("sendConciergeDm", () => {
  it("sends the owner's link once, through every guard of the automatic mode", async () => {
    const t = world({ run: applied() });
    const f = instagram();
    const { sendConciergeDm } = await import("./server");
    expect(await sendConciergeDm("r1", { auto: true })).toMatchObject({ state: "sent" });
    expect(f).toHaveBeenCalledTimes(1);
    expect(String((f.mock.calls[0] as unknown as [URL])[0])).toContain("/us/messages");
    expect(sentText(f)).toBe(`Ahla! la carte متاعك حاضرة ✅\n${OWNER_LINK}\nQollna chnowa ra2yek`);
    expect(t.ig_sales_drafts).toEqual([expect.objectContaining({ kind: "concierge", setup_run_id: "r1", status: "sent", auto_sent: true, sent_message_id: "mid9" })]);
    expect((t.ig_sales_threads![0]!.messages as Row[]).at(-1)).toMatchObject({ fromUs: true, text: sentText(f) });
    expect(t.audit_logs!.map((a) => a.action)).toContain("account_setup.dm_sent");
    // the next cron pass finds it sent
    expect(await sendConciergeDm("r1", { auto: true })).toMatchObject({ state: "done", reason: "sent" });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("an apply by the admin leaves a draft; nothing is sent", async () => {
    const t = world({ run: applied() });
    const f = instagram();
    const { sendConciergeDm } = await import("./server");
    expect(await sendConciergeDm("r1", { auto: false })).toMatchObject({ state: "draft" });
    expect(f).not.toHaveBeenCalled();
    expect(t.ig_sales_drafts).toEqual([expect.objectContaining({ kind: "concierge", status: "pending", draft_text: `Ahla! la carte متاعك حاضرة ✅\n${OWNER_LINK}\nQollna chnowa ra2yek` })]);
  });

  it("window closed: stays a draft for Raed, then goes out when the prospect writes again", async () => {
    const t = world({ run: applied(), thread: { last_customer_message_at: ago(25 * HOUR) } });
    const f = instagram();
    const { sendConciergeDm } = await import("./server");
    expect(await sendConciergeDm("r1", { auto: true })).toMatchObject({ state: "draft", reason: "window_closed" });
    expect(f).not.toHaveBeenCalled();
    expect(t.ig_sales_threads![0]).toMatchObject({ status: "needs_raed" });
    expect(String(t.ig_sales_threads![0]!.handoff_reason)).toMatch(/^CONCIERGE:/);
    expect(t.ig_sales_drafts![0]).toMatchObject({ status: "pending", auto_attempted_at: null });
    t.ig_sales_threads![0]!.last_customer_message_at = ago(60_000);
    expect(await sendConciergeDm("r1", { auto: true })).toMatchObject({ state: "sent" });
    expect(f).toHaveBeenCalledTimes(1);
    expect(t.ig_sales_threads![0]).toMatchObject({ status: "bot", handoff_reason: null });
  });

  it("never into a conversation Raed handles or one waiting for him for another reason", async () => {
    const f = instagram();
    const { sendConciergeDm } = await import("./server");
    world({ run: applied(), thread: { status: "raed_handles" } });
    expect(await sendConciergeDm("r1", { auto: true })).toMatchObject({ state: "draft", reason: "raed_handles" });
    world({ run: applied(), thread: { status: "needs_raed", handoff_reason: "wants to pay" } });
    expect(await sendConciergeDm("r1", { auto: true })).toMatchObject({ state: "draft", reason: "needs_raed" });
    world({ run: applied(), settings: { concierge_auto: false } });
    expect(await sendConciergeDm("r1", { auto: true })).toMatchObject({ state: "draft", reason: "concierge_off" });
    world({ run: applied(), tables: { ig_sales_drafts: Array.from({ length: 20 }, (_, i) => ({ id: `d${i}`, kind: "reply", thread_id: "tx", status: "sent", auto_sent: true, sent_at: ago(10 * 60_000) })) } });
    expect(await sendConciergeDm("r1", { auto: true })).toMatchObject({ state: "draft", reason: "hourly_cap" });
    expect(f).not.toHaveBeenCalled();
  });

  it("an Instagram refusal switches the concierge off, flags the conversation and is never retried", async () => {
    const t = world({ run: applied() });
    const f = instagram(() => Response.json({ error: { message: "(#10) This message is sent outside of allowed window.", code: 10, error_subcode: 2018278 } }, { status: 400 }));
    const { sendConciergeDm } = await import("./server");
    expect(await sendConciergeDm("r1", { auto: true })).toMatchObject({ state: "error" });
    expect(t.ig_sales_settings![0]).toMatchObject({ concierge_auto: false });
    expect(String(t.ig_sales_settings![0]!.last_poll_error)).toMatch(/^concierge stopped: \(#10\)/);
    expect(t.ig_sales_drafts![0]).toMatchObject({ status: "pending", auto_sent: false });
    expect(t.ig_sales_drafts![0]!.auto_attempted_at).toBeTruthy();
    expect(t.ig_sales_threads![0]).toMatchObject({ status: "needs_raed" });
    expect(JSON.stringify(t.system_logs)).not.toContain("test-token");
    expect(await sendConciergeDm("r1", { auto: true })).toMatchObject({ state: "draft", reason: "already_tried" });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("a text over Instagram's limit is refused, never cut", async () => {
    const t = world({ run: applied({ applied: { program_id: "p1", owner_link: OWNER_LINK, design: { ...DESIGN, followup_dm: `${"x".repeat(990)} {{join_link}}` } } }) });
    const f = instagram();
    const { sendConciergeDm } = await import("./server");
    expect(await sendConciergeDm("r1", { auto: true })).toEqual({ state: "error", reason: "too_long" });
    expect(t.ig_sales_drafts).toEqual([]);
    expect(t.account_setup_runs![0]!.error).toBe("concierge message: too_long");
    expect(f).not.toHaveBeenCalled();
  });
});

describe("sendTestPush", () => {
  it("sends one notification to the owner's own card, through the campaign sender, once", async () => {
    const t = world(owned());
    delivered();
    const { sendTestPush } = await import("./server");
    expect(await sendTestPush("r1", { actor: SYSTEM })).toMatchObject({ ok: true, state: "sent" });
    expect(h.processCampaign).toHaveBeenCalledTimes(1);
    expect(t.campaigns).toEqual([expect.objectContaining({ merchant_id: "m1", channel: "wallet", segment: { type: "customer", customer_id: "cu1" }, content: { body: DESIGN.test_notification } })]);
    expect(t.campaign_deliveries).toEqual([expect.objectContaining({ customer_id: "cu1", status: "sent" })]);
    expect(t.account_setup_runs![0]!.test_push).toMatchObject({ state: "sent", card_id: "c1" });
    expect(await sendTestPush("r1", { actor: SYSTEM })).toMatchObject({ ok: false, state: "already" });
    expect(await sendTestPush("r1", { actor: SYSTEM, manual: true })).toMatchObject({ ok: false, state: "already" });
    expect(h.processCampaign).toHaveBeenCalledTimes(1);
  });

  it("waits for the owner's card to be in the Wallet; never another card", async () => {
    const o = owned({ owner_card_id: null });
    world(o);
    const { sendTestPush } = await import("./server");
    expect(await sendTestPush("r1", { actor: SYSTEM })).toMatchObject({ state: "waiting", reason: "no_owner_card" });
    world({ ...owned(), tables: { ...owned().tables, wallet_passes: [] } });
    expect(await sendTestPush("r1", { actor: SYSTEM })).toMatchObject({ state: "waiting", reason: "no_wallet_pass" });
    expect(db.tables.account_setup_runs![0]!.test_push).toBeNull();
    expect(h.processCampaign).not.toHaveBeenCalled();
  });

  it("keeps the consent and subscription rules of the merchant's own campaigns", async () => {
    const o = owned();
    const t = world({ ...o, tables: { ...o.tables, loyalty_cards: [{ ...o.tables.loyalty_cards[0]!, customer: { marketing_consent: false, deleted_at: null } }] } });
    delivered();
    const { sendTestPush } = await import("./server");
    expect(await sendTestPush("r1", { actor: SYSTEM })).toMatchObject({ ok: false, state: "skipped", reason: "no_consent" });
    expect(t.campaigns).toEqual([]);
    // a person may try again once it is fixed
    t.loyalty_cards![0]!.customer = { marketing_consent: true, deleted_at: null };
    expect(await sendTestPush("r1", { actor: SYSTEM })).toMatchObject({ state: "already" });
    expect(await sendTestPush("r1", { actor: { id: "admin1", type: "admin" }, manual: true })).toMatchObject({ ok: true, state: "sent" });
    const lapsed = world({ ...o, tables: { ...o.tables, subscriptions: [{ merchant_id: "m1", status: "trialing", trial_ends_at: ago(86400000), current_period_end: null }] } });
    expect(await sendTestPush("r1", { actor: SYSTEM })).toMatchObject({ state: "skipped", reason: "subscription_inactive" });
    expect(lapsed.campaigns).toEqual([]);
  });

  it("a delivery that did not go out is recorded as failed and its campaign closed", async () => {
    const t = world(owned());
    h.processCampaign.mockImplementation(async (id: string) => {
      for (const d of db.tables.campaign_deliveries!) if (d.campaign_id === id) Object.assign(d, { status: "failed", error: "no_pass" });
      return { ok: true };
    });
    const { sendTestPush } = await import("./server");
    expect(await sendTestPush("r1", { actor: SYSTEM })).toMatchObject({ ok: false, state: "failed", reason: "no_pass" });
    expect(t.campaigns![0]).toMatchObject({ status: "failed" });
  });
});

describe("runConcierge (the cron)", () => {
  const deadline = () => Date.now() + 52_000;

  it("sends a design that fails the checks back to the designer, with the reasons", async () => {
    const t = world({ run: { design: { ...DESIGN, followup_dm: "Ahla! la carte hadhra" } } });
    const { runConcierge } = await import("./server");
    expect(await runConcierge(deadline())).toMatchObject({ bounced: 1, applied: 0 });
    expect(t.account_setup_runs![0]).toMatchObject({ status: "queued", error: "invalid design: followup_dm.join_link_once" });
    expect(t.audit_logs!.map((a) => a.action)).toContain("account_setup.design_refused");
    expect(t.loyalty_programs).toEqual([]);
  });

  it("concierge off: a valid design waits for the admin, nothing reaches the merchant", async () => {
    const t = world({ settings: { concierge_auto: false } });
    const f = instagram();
    const { runConcierge } = await import("./server");
    expect(await runConcierge(deadline())).toMatchObject({ manual: 1, applied: 0, dms: 0, pushes: 0 });
    expect(t.account_setup_runs![0]).toMatchObject({ status: "designed", auto: expect.objectContaining({ state: "manual", reason: "concierge_off" }) });
    expect(t.loyalty_programs).toEqual([]);
    expect(f).not.toHaveBeenCalled();
  });

  it("concierge on: applies a brand-new account by itself and sends the owner's link once", async () => {
    const t = world();
    const f = instagram();
    const { runConcierge } = await import("./server");
    expect(await runConcierge(deadline())).toMatchObject({ applied: 1, dms: 1 });
    const run = t.account_setup_runs![0]!;
    expect(run).toMatchObject({ status: "applied", auto: expect.objectContaining({ state: "applied", reason: "new_merchant" }) });
    expect(f).toHaveBeenCalledTimes(1);
    expect(sentText(f)).toContain(String((run.applied as Row).owner_link));
    expect(await runConcierge(deadline())).toMatchObject({ applied: 0, dms: 0 });
    expect(f).toHaveBeenCalledTimes(1);
    expect(t.loyalty_programs).toHaveLength(1);
  });

  it("concierge on: an account with clients, or a design with an amount, waits for the admin", async () => {
    let t = world({ tables: { customers: [{ id: "cu1", merchant_id: "m1", deleted_at: null }] } });
    const { runConcierge } = await import("./server");
    await runConcierge(deadline());
    expect(t.account_setup_runs![0]).toMatchObject({ status: "designed", auto: expect.objectContaining({ state: "manual", reason: "has_clients" }) });
    t = world({ run: { design: { ...DESIGN, reward_title: "Un café à 2 DT" } } });
    await runConcierge(deadline());
    expect(t.account_setup_runs![0]).toMatchObject({ status: "designed", auto: expect.objectContaining({ state: "manual", reason: "offer_warning" }) });
    expect(t.loyalty_programs).toEqual([]);
  });

  it("queues one run for a conversation whose merchant registered through its link and sent a picture", async () => {
    const logo = await sharp({ create: { width: 400, height: 400, channels: 4, background: { r: 200, g: 30, b: 30, alpha: 1 } } }).png().toBuffer();
    const t = world({
      thread: {
        merchant_id: "m1", merchant_linked_at: ago(60 * 60_000), handoff_reason: "ONBOARDING: logo reçu, rouge et noir", last_customer_message_at: ago(60_000),
        media: [{ message_id: "x2", index: 0, path: "ig-sales/t1/logo.png", at: ago(2 * 60_000) }],
        messages: [
          { id: "x1", text: "nheb el rouge w el noir", fromId: "555", fromUs: false, at: ago(3 * 60_000) },
          { id: "x2", text: "[image envoyée / image sent]", fromId: "555", fromUs: false, at: ago(2 * 60_000) },
          { id: "x3", text: "Behi, la carte bech tkoun hadhra", fromId: "us", fromUs: true, at: ago(60_000) },
        ],
      },
      tables: { account_setup_runs: [] },
    });
    db.files.set("brand-assets/ig-sales/t1/logo.png", logo);
    const { runConcierge } = await import("./server");
    expect(await runConcierge(deadline())).toMatchObject({ queued: 1 });
    expect(t.account_setup_runs).toHaveLength(1);
    const run = t.account_setup_runs![0]!;
    expect(run).toMatchObject({ merchant_id: "m1", thread_id: "t1", source: "auto", status: "queued" });
    expect(String(run.logo_b64).length).toBeGreaterThan(100);
    expect(run.photos).toEqual([expect.objectContaining({ b64: expect.any(String) })]);
    expect(run.inputs).toMatchObject({ business_type: "cafe", colour_hint: "nheb el rouge w el noir", notes: "ONBOARDING: logo reçu, rouge et noir" });
    expect(String((run.inputs as Row).transcript)).toContain("CLIENT: nheb el rouge w el noir");
    expect(run.logo).toMatchObject({ has_alpha: false, background: "#C81E1E", low_res: false });
    expect(await runConcierge(deadline())).toMatchObject({ queued: 0 });
    expect(t.account_setup_runs).toHaveLength(1);
  });

  it("the owner's link waits for the window to open again, and only for the runs the cron applied", async () => {
    const t = world({ thread: { last_customer_message_at: ago(25 * HOUR) } });
    const f = instagram();
    const { runConcierge, sendConciergeDm } = await import("./server");
    expect(await runConcierge(deadline())).toMatchObject({ applied: 1, dms: 0 });
    expect(t.ig_sales_drafts).toEqual([expect.objectContaining({ kind: "concierge", status: "pending", auto_attempted_at: null })]);
    expect(t.ig_sales_threads![0]).toMatchObject({ status: "needs_raed" });
    expect(await runConcierge(deadline())).toMatchObject({ dms: 0 });
    t.ig_sales_threads![0]!.last_customer_message_at = ago(60_000);
    expect(await runConcierge(deadline())).toMatchObject({ dms: 1 });
    expect(f).toHaveBeenCalledTimes(1);
    // applied by the admin: the message is the admin's to send
    const m = world({ run: applied({ auto: { state: "manual", reason: "concierge_off" } }) });
    const g = instagram();
    expect(await sendConciergeDm("r1", { auto: false })).toMatchObject({ state: "draft" });
    expect(await runConcierge(deadline())).toMatchObject({ dms: 0 });
    expect(g).not.toHaveBeenCalled();
    expect(m.ig_sales_drafts![0]).toMatchObject({ status: "pending" });
  });

  it("sends the test notification once the owner's own card is in the Wallet, once", async () => {
    const t = world(owned());
    delivered();
    const { runConcierge } = await import("./server");
    // the link already went out
    t.ig_sales_drafts!.push({ id: "dm1", kind: "concierge", setup_run_id: "r1", thread_id: "t1", status: "sent", auto_sent: true, auto_attempted_at: ago(HOUR), created_at: ago(HOUR) });
    expect(await runConcierge(deadline())).toMatchObject({ dms: 0, pushes: 1 });
    expect(await runConcierge(deadline())).toMatchObject({ dms: 0, pushes: 0 });
    expect(h.processCampaign).toHaveBeenCalledTimes(1);
    expect(t.account_setup_runs![0]!.test_push).toMatchObject({ state: "sent", card_id: "c1" });
  });

  it("does nothing while the assistant is switched off", async () => {
    const t = world({ settings: { enabled: false } });
    const { runConcierge } = await import("./server");
    expect(await runConcierge(deadline())).toEqual({ skipped: "disabled" });
    expect(t.account_setup_runs![0]).toMatchObject({ status: "designed", auto: null });
  });
});
