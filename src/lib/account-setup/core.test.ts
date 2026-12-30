import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/features/programs/schemas";
import {
  DEFAULT_FOLLOWUP, DM_MAX, INK, JOIN_LINK_TOKEN, OWNER_TOKEN, QUEUE_SETTLE_MS, TEST_PUSH_DELAY_MS, autoApplyAllowed, autoQueueDecision, soleProgramOfType, colourWishes,
  conciergeDmDecision, fixPalette, houseStyleIssues, isConciergeFlag, isMerchantProgram, mapsLinkIn, offerWarnings, ownerCardMatches, ownerJoinLink,
  parseDesign, parseLocation, renderConciergeDm, setupFolder, testPushDecision, type DmGuard,
} from "./core";

const NOW = Date.parse("2026-12-17T12:00:00Z");
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();
const MIN = 60_000, HOUR = 3_600_000;

/** The full example of the designer's guide: the documented example must always pass the app's own checks. */
function docExample(): Record<string, unknown> {
  const doc = readFileSync(path.resolve(process.cwd(), "docs/concierge-designer.md"), "utf8");
  const block = /```json\n([\s\S]*?)```/.exec(doc)?.[1];
  if (!block) throw new Error("no json example in docs/concierge-designer.md");
  return JSON.parse(block) as Record<string, unknown>;
}
const ctx = { merchantName: "Café Zitouna" };
const errorsOf = (raw: unknown) => { const r = parseDesign(raw, ctx); return r.ok ? [] : r.errors; };
const withField = (patch: (d: Record<string, unknown>) => void) => { const d = docExample(); patch(d); return d; };
const msgs = (d: Record<string, unknown>) => d.messages as Record<string, string>;

describe("the designer's design", () => {
  it("accepts the documented example as it is (no fix, no warning)", () => {
    const r = parseDesign(docExample(), ctx);
    expect(r).toMatchObject({ ok: true, fixes: [], warnings: [] });
    if (!r.ok) return;
    expect(r.design).toMatchObject({ card_type: "stamps", stamps_required: 8, reward_cost: 8, stamp: { style: "logo", icon: "coffee" }, glow: true, hero_strip: false });
    expect(r.design.followup_dm.split(JOIN_LINK_TOKEN)).toHaveLength(2);
  });

  it("refuses what is not an object", () => {
    expect(errorsOf(null)).toEqual(["not_an_object"]);
    expect(errorsOf([docExample()])).toEqual(["not_an_object"]);
    expect(errorsOf("{}")).toEqual(["not_an_object"]);
  });

  it("checks every rule and returns all the problems at once", () => {
    expect(errorsOf(withField((d) => { d.card_type = "coupon"; }))).toContain("card_type");
    expect(errorsOf(withField((d) => { d.stamps_required = 25; }))).toContain("stamps_required");
    expect(errorsOf(withField((d) => { d.stamps_required = 2.5; }))).toContain("stamps_required");
    expect(errorsOf(withField((d) => { d.reward_title = "x"; }))).toContain("reward_title");
    expect(errorsOf(withField((d) => { (d.palette as Record<string, string>).background = "red"; }))).toEqual(["palette.background"]);
    expect(errorsOf(withField((d) => { d.stamp = { style: "sticker", icon: "unicorn" }; }))).toEqual(expect.arrayContaining(["stamp.style", "stamp.icon"]));
    expect(errorsOf(withField((d) => { msgs(d).proximity = "x".repeat(121); }))).toContain("messages.proximity");
    expect(errorsOf(withField((d) => { msgs(d).birthday = "ok"; }))).toContain("messages.birthday");
    expect(errorsOf(withField((d) => { d.winback_days = 3; }))).toContain("winback_days");
    expect(errorsOf(withField((d) => { d.test_notification = "x".repeat(301); }))).toContain("test_notification");
    const many = errorsOf(withField((d) => { d.card_type = "coupon"; msgs(d).review = "Merci !"; d.followup_dm = "Ahla"; }));
    expect(many).toEqual(expect.arrayContaining(["card_type", "messages.review.avis_missing", "followup_dm.join_link_once"]));
  });

  it("needs the review link in the review message and nowhere else", () => {
    expect(errorsOf(withField((d) => { msgs(d).review = "Merci pour votre visite {prenom} !"; }))).toEqual(["messages.review.avis_missing"]);
    expect(errorsOf(withField((d) => { msgs(d).winback = "{prenom}, laissez un avis : {avis}"; }))).toEqual(["messages.winback.unknown_token"]);
    expect(errorsOf(withField((d) => { msgs(d).birthday = "Joyeux anniversaire {nom} !"; }))).toEqual(["messages.birthday.unknown_token"]);
    expect(errorsOf(withField((d) => { d.test_notification = "Bonjour {prenom} : {avis}"; }))).toEqual(["test_notification.unknown_token"]);
  });

  it("puts the owner's link exactly once, and no other address", () => {
    expect(errorsOf(withField((d) => { d.followup_dm = "Ahla! la carte hadhra."; }))).toEqual(["followup_dm.join_link_once"]);
    expect(errorsOf(withField((d) => { d.followup_dm = `Ahla ${JOIN_LINK_TOKEN} w zeda ${JOIN_LINK_TOKEN}`; }))).toEqual(["followup_dm.join_link_once"]);
    expect(errorsOf(withField((d) => { d.followup_dm = `Ahla ${JOIN_LINK_TOKEN} — chouf www.vayro.tn`; }))).toEqual(["followup_dm.foreign_link"]);
    expect(errorsOf(withField((d) => { d.followup_dm = `Ahla ${JOIN_LINK_TOKEN} https://bit.ly/x`; }))).toEqual(["followup_dm.foreign_link"]);
    expect(errorsOf(withField((d) => { d.followup_dm = `${"a".repeat(900)} ${JOIN_LINK_TOKEN}`; }))).toEqual(["followup_dm.too_long"]);
    expect(errorsOf(withField((d) => { d.followup_dm = `Ahla {prenom} ${JOIN_LINK_TOKEN}`; }))).toEqual(["followup_dm.unknown_token"]);
  });

  it("refuses the house-style mistakes everywhere", () => {
    expect(errorsOf(withField((d) => { msgs(d).winback = "نستناو الحرفاء متاعنا {prenom}"; }))).toEqual(["messages.winback.word_harif"]);
    expect(errorsOf(withField((d) => { msgs(d).birthday = "عيد ميلاد سعيد {prenom}، الكارطة متاعك تستنى"; }))).toEqual(["messages.birthday.word_karta"]);
    expect(errorsOf(withField((d) => { d.reward_title = "Carte NFC offerte"; }))).toEqual(["card.nfc"]);
    expect(errorsOf(withField((d) => { d.followup_dm = `Ahla! zid el karta: ${JOIN_LINK_TOKEN}`; }))).toEqual(["followup_dm.word_karta"]);
    expect(errorsOf(withField((d) => { d.test_notification = "Merci 7arif {prenom}"; }))).toEqual(["test_notification.word_harif"]);
  });

  it("flags an amount or a percentage as a warning (the admin decides), not an error", () => {
    const r = parseDesign(withField((d) => { d.reward_title = "Un café à 2 DT"; msgs(d).winback = "-20% sur votre prochain café {prenom} !"; }), ctx);
    expect(r).toMatchObject({ ok: true });
    if (r.ok) expect(r.warnings).toEqual(expect.arrayContaining(["card.amount", "messages.winback.percentage"]));
  });

  it("fills the optional texts with the house defaults", () => {
    const r = parseDesign(withField((d) => { delete d.followup_dm; delete d.test_notification; delete d.program_name; delete d.winback_days; }), ctx);
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.design.followup_dm).toBe(DEFAULT_FOLLOWUP);
    expect(r.design.program_name).toBe("Carte fidélité Café Zitouna");
    expect(r.design.winback_days).toBe(30);
    expect(houseStyleIssues(DEFAULT_FOLLOWUP, [JOIN_LINK_TOKEN])).toEqual([]);
  });

  it("points cards: no stamps, no glow; the large-logo banner only there", () => {
    const r = parseDesign(withField((d) => { d.card_type = "points"; d.points_per_unit = 1; d.reward_cost = 100; d.stamp = { style: "custom", icon: "bag" }; d.glow = true; d.hero_strip = true; }), ctx);
    expect(r).toMatchObject({ ok: true, design: { card_type: "points", stamp: { style: "logo" }, glow: false, hero_strip: true, reward_cost: 100, stamps_required: 10 } });
    expect(errorsOf(withField((d) => { d.card_type = "points"; d.points_per_unit = 0; d.reward_cost = 0; }))).toEqual(["points_per_unit", "reward_cost"]);
    // a stamps card never gets a banner over its stamps; its reward is reached with the stamps
    expect(parseDesign(withField((d) => { d.hero_strip = true; d.reward_cost = 999; }), ctx)).toMatchObject({ ok: true, design: { hero_strip: false, reward_cost: 8 } });
  });
});

describe("contrast", () => {
  it("keeps a readable palette as it is", () => {
    const p = { background: "#1f3b2d", foreground: "#ffffff", label: "#e8c872", accent: "#e8c872" };
    expect(fixPalette(p)).toEqual({ palette: { background: "#1F3B2D", foreground: "#FFFFFF", label: "#E8C872", accent: "#E8C872" }, fixes: [] });
  });

  it("makes the text readable (white or ink) and the labels and stamps visible", () => {
    const { palette, fixes } = fixPalette({ background: "#FFD400", foreground: "#FFFFFF", label: "#FFFFFF", accent: "#FFE066" });
    expect(palette.background).toBe("#FFD400");
    expect(palette.foreground).toBe(INK);
    expect(fixes).toEqual(expect.arrayContaining(["foreground", "label", "accent"]));
    expect(contrastRatio(palette.background, palette.foreground)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(palette.background, palette.label)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(palette.background, palette.accent)).toBeGreaterThanOrEqual(3);
  });

  it("darkens a mid-grey card just enough when neither white nor ink reaches 4.5:1", () => {
    const { palette, fixes } = fixPalette({ background: "#777777", foreground: "#808080", label: "#888888", accent: "#7A7A7A" });
    expect(fixes).toEqual(expect.arrayContaining(["foreground", "background"]));
    expect(palette.background).not.toBe("#777777");
    expect(contrastRatio(palette.background, palette.foreground)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(palette.background, palette.label)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(palette.background, palette.accent)).toBeGreaterThanOrEqual(3);
    // moved only a little: still a grey of the same family
    expect(contrastRatio(palette.background, "#777777")).toBeLessThan(1.3);
  });

  it("the checked design carries the fixed colours", () => {
    const r = parseDesign(withField((d) => { d.palette = { background: "#FFD400", foreground: "#FFFFFF", label: "#101828", accent: "#101828" }; }), ctx);
    expect(r).toMatchObject({ ok: true, fixes: ["palette.foreground"], design: { palette: { foreground: INK } } });
  });
});

describe("house style and offers", () => {
  it("finds the banned words and the unknown placeholders", () => {
    expect(houseStyleIssues("Merci à nos حرفاء")).toEqual(["word_harif"]);
    expect(houseStyleIssues("Zid el كارطة")).toEqual(["word_karta"]);
    expect(houseStyleIssues("la carte NFC")).toEqual(["nfc"]);
    expect(houseStyleIssues("Bonjour {prenom}, bienvenue chez {commerce}")).toEqual([]);
    expect(houseStyleIssues("Votre avis : {avis}")).toEqual(["unknown_token"]);
    expect(houseStyleIssues("Votre avis : {avis}", ["{avis}"])).toEqual([]);
    expect(houseStyleIssues("la carte et les clients")).toEqual([]);
  });
  it("sees percentages and amounts", () => {
    expect(offerWarnings("-20 % ce week-end")).toEqual(["percentage"]);
    expect(offerWarnings("خصم 20٪")).toEqual(["percentage"]);
    expect(offerWarnings("Un café à 2 DT")).toEqual(["amount"]);
    expect(offerWarnings("5 dinars offerts")).toEqual(["amount"]);
    expect(offerWarnings("Un café offert après 8 tampons")).toEqual([]);
  });
});

describe("the concierge message", () => {
  const link = `https://vayro.tn/join/abcd2345?owner=${"A".repeat(24)}`;
  it("puts the owner's link in place of the placeholder", () => {
    expect(renderConciergeDm(`Ahla! ${JOIN_LINK_TOKEN}\nYa3tik saha`, link)).toEqual({ ok: true, text: `Ahla! ${link}\nYa3tik saha` });
  });
  it("refuses a text without the placeholder, or with it twice", () => {
    expect(renderConciergeDm("Ahla!", link)).toEqual({ ok: false, reason: "join_link_missing" });
    expect(renderConciergeDm(`${JOIN_LINK_TOKEN} ${JOIN_LINK_TOKEN}`, link)).toEqual({ ok: false, reason: "join_link_missing" });
  });
  it("refuses a text over Instagram's limit instead of cutting it (a cut could cut the link)", () => {
    expect(renderConciergeDm(`${"a".repeat(DM_MAX - 10)} ${JOIN_LINK_TOKEN}`, link)).toEqual({ ok: false, reason: "too_long" });
  });
  it("every message the design check accepts fits once the link is in", () => {
    const longest = `${"a".repeat(880 - JOIN_LINK_TOKEN.length - 1)} ${JOIN_LINK_TOKEN}`;
    expect(parseDesign(withField((d) => { d.followup_dm = longest; }), ctx)).toMatchObject({ ok: true });
    expect(renderConciergeDm(longest, link)).toMatchObject({ ok: true });
    expect(renderConciergeDm(DEFAULT_FOLLOWUP, link)).toMatchObject({ ok: true });
  });
});

describe("the brief", () => {
  it("takes the last Google Maps link the prospect sent", () => {
    expect(mapsLinkIn("voilà https://maps.app.goo.gl/AbC123 et aussi https://maps.app.goo.gl/XyZ789.")).toBe("https://maps.app.goo.gl/XyZ789");
    expect(mapsLinkIn("http://maps.google.com/?q=36.8,10.1")).toBe("https://maps.google.com/?q=36.8,10.1");
    expect(mapsLinkIn("(https://goo.gl/maps/abc)")).toBe("https://goo.gl/maps/abc");
    expect(mapsLinkIn("https://www.google.com/maps/place/Cafe/@36.8,10.1,17z")).toBe("https://www.google.com/maps/place/Cafe/@36.8,10.1,17z");
    expect(mapsLinkIn("https://instagram.com/cafe.x https://evil.example/maps.app.goo.gl")).toBeNull();
  });
  it("keeps what the prospect said about colours", () => {
    expect(colourWishes(["salam", "nheb el rouge w el noir", "hedha el logo", "اللون أزرق"])).toBe("nheb el rouge w el noir\nاللون أزرق");
    expect(colourWishes(["salam"])).toBe("");
  });
  it("reads a location only when it is a real place", () => {
    expect(parseLocation({ lat: 36.8, lng: 10.18 })).toEqual({ lat: 36.8, lng: 10.18, radius_m: 100 });
    expect(parseLocation({ lat: "36.8", lng: "10.18", radius_m: 250 })).toEqual({ lat: 36.8, lng: 10.18, radius_m: 250 });
    expect(parseLocation({ lat: 36.8, lng: 10.18, radius_m: 5000 })).toEqual({ lat: 36.8, lng: 10.18, radius_m: 100 });
    expect(parseLocation({ lat: 0, lng: 0 })).toBeNull();
    expect(parseLocation({ lat: 95, lng: 10 })).toBeNull();
    expect(parseLocation({})).toBeNull();
    expect(parseLocation(null)).toBeNull();
  });
  it("keeps a run's images in the merchant's own folder", () => expect(setupFolder("m1", "r1")).toBe("m1/setup/r1"));
});

describe("auto-queue", () => {
  const t = { merchantId: "m1", mediaCount: 1, hasRun: false, handoffReason: null, lastCustomerMessageAt: iso(QUEUE_SETTLE_MS + MIN) };
  it("needs a merchant registered through the conversation's own link and a picture, once", () => {
    expect(autoQueueDecision({ ...t, merchantId: null }, NOW)).toEqual({ queue: false, reason: "no_merchant" });
    expect(autoQueueDecision({ ...t, mediaCount: 0 }, NOW)).toEqual({ queue: false, reason: "no_image" });
    expect(autoQueueDecision({ ...t, hasRun: true }, NOW)).toEqual({ queue: false, reason: "already_queued" });
    expect(autoQueueDecision(t, NOW)).toEqual({ queue: true });
  });
  it("waits for the prospect to finish, unless the assistant wrote its ONBOARDING note", () => {
    expect(autoQueueDecision({ ...t, lastCustomerMessageAt: iso(2 * MIN) }, NOW)).toEqual({ queue: false, reason: "settling" });
    expect(autoQueueDecision({ ...t, lastCustomerMessageAt: iso(2 * MIN), handoffReason: "ONBOARDING: logo reçu, couleur rouge" }, NOW)).toEqual({ queue: true });
    expect(autoQueueDecision({ ...t, lastCustomerMessageAt: null }, NOW)).toEqual({ queue: true });
  });
});

describe("auto-apply", () => {
  const fresh = { status: "active", customers: 0, cards: 0, merchantPrograms: 0 };
  it("only for a brand-new account and a design without an offer", () => {
    expect(autoApplyAllowed(fresh, { warnings: [] })).toEqual({ ok: true });
    expect(autoApplyAllowed({ ...fresh, status: "suspended" }, { warnings: [] })).toEqual({ ok: false, reason: "merchant_not_active" });
    expect(autoApplyAllowed({ ...fresh, customers: 1 }, { warnings: [] })).toEqual({ ok: false, reason: "has_clients" });
    expect(autoApplyAllowed({ ...fresh, cards: 1 }, { warnings: [] })).toEqual({ ok: false, reason: "has_cards" });
    expect(autoApplyAllowed({ ...fresh, merchantPrograms: 1 }, { warnings: [] })).toEqual({ ok: false, reason: "has_program" });
    expect(autoApplyAllowed(fresh, { warnings: ["card.amount"] })).toEqual({ ok: false, reason: "offer_warning" });
    // the single programme of the sign-up steps takes the design when the type is the same
    expect(soleProgramOfType([{ id: "p1", type: "stamps" }], "stamps")).toBe("p1");
    expect(soleProgramOfType([{ id: "p1", type: "stamps" }], "points")).toBeNull();
    expect(soleProgramOfType([{ id: "p1", type: "stamps" }, { id: "p2", type: "stamps" }], "stamps")).toBeNull();
    expect(soleProgramOfType([], "stamps")).toBeNull();
  });
  it("a programme the concierge made and nobody touched is not the merchant's own", () => {
    const at = iso(HOUR);
    const applies = [{ program_id: "p1", applied_at: at }];
    const p = (over: Partial<Parameters<typeof isMerchantProgram>[0]>) => ({ id: "p1", status: "active", updated_at: iso(HOUR - 2000), design_updated_at: iso(HOUR - 1000), ...over });
    expect(isMerchantProgram(p({}), applies)).toBe(false);
    expect(isMerchantProgram(p({ updated_at: iso(30 * MIN) }), applies)).toBe(true);
    expect(isMerchantProgram(p({ design_updated_at: iso(30 * MIN) }), applies)).toBe(true);
    expect(isMerchantProgram(p({ id: "p2" }), applies)).toBe(true);
    expect(isMerchantProgram(p({ id: "p2", status: "archived" }), applies)).toBe(false);
  });
});

describe("the concierge message goes out by itself only through the guards", () => {
  const g: DmGuard = { enabled: true, conciergeAuto: true, threadStatus: "bot", handoffReason: null, lastCustomerMessageAt: iso(HOUR), sentHour: 0, sentDay: 0, hourlyCap: 20, dailyCap: 150 };
  it("sends in an open window", () => expect(conciergeDmDecision(g, NOW)).toEqual({ send: true }));
  it("respects the switches, Raed's conversations, the window and the caps", () => {
    expect(conciergeDmDecision({ ...g, enabled: false }, NOW)).toEqual({ send: false, reason: "disabled" });
    expect(conciergeDmDecision({ ...g, conciergeAuto: false }, NOW)).toEqual({ send: false, reason: "concierge_off" });
    expect(conciergeDmDecision({ ...g, threadStatus: "raed_handles" }, NOW)).toEqual({ send: false, reason: "raed_handles" });
    expect(conciergeDmDecision({ ...g, threadStatus: "needs_raed", handoffReason: "wants to pay" }, NOW)).toEqual({ send: false, reason: "needs_raed" });
    expect(conciergeDmDecision({ ...g, lastCustomerMessageAt: iso(25 * HOUR) }, NOW)).toEqual({ send: false, reason: "window_closed" });
    expect(conciergeDmDecision({ ...g, lastCustomerMessageAt: null }, NOW)).toEqual({ send: false, reason: "window_closed" });
    expect(conciergeDmDecision({ ...g, sentHour: 20 }, NOW)).toEqual({ send: false, reason: "hourly_cap" });
    expect(conciergeDmDecision({ ...g, sentDay: 150 }, NOW)).toEqual({ send: false, reason: "daily_cap" });
  });
  it("a conversation the concierge itself flagged for Raed gets it once the prospect writes again", () => {
    expect(isConciergeFlag("CONCIERGE: la carte est prête")).toBe(true);
    expect(isConciergeFlag("ONBOARDING: logo reçu")).toBe(false);
    expect(conciergeDmDecision({ ...g, threadStatus: "needs_raed", handoffReason: "CONCIERGE: la carte est prête" }, NOW)).toEqual({ send: true });
  });
});

describe("the owner's own card", () => {
  const run = { applied_at: iso(HOUR), merchant_id: "m1", owner_card_id: null, program_id: "p1" };
  const card = { merchant_id: "m1", program_id: "p1" };
  it("is the card enrolled through the run's owner link, once", () => {
    expect(ownerCardMatches(run, card)).toBe(true);
    expect(ownerCardMatches({ ...run, program_id: null }, card)).toBe(true);
    expect(ownerCardMatches({ ...run, applied_at: null }, card)).toBe(false);
    expect(ownerCardMatches({ ...run, owner_card_id: "c0" }, card)).toBe(false);
    expect(ownerCardMatches(run, { ...card, merchant_id: "m2" })).toBe(false);
    expect(ownerCardMatches(run, { ...card, program_id: "p2" })).toBe(false);
  });
  it("its link carries an unguessable token", () => {
    const token = randomBytes(18).toString("base64url");
    expect(OWNER_TOKEN.test(token)).toBe(true);
    expect(OWNER_TOKEN.test("short")).toBe(false);
    expect(OWNER_TOKEN.test("a".repeat(24) + "'or'1")).toBe(false);
    expect(ownerJoinLink("https://vayro.tn", "abcd2345", token)).toBe(`https://vayro.tn/join/abcd2345?owner=${token}`);
  });
  it("gets one test notification once la carte is in the Wallet", () => {
    const r = { status: "applied", ownerCardId: "c1", testPush: null };
    const pass = { installedAt: iso(2 * MIN) };
    expect(testPushDecision(r, pass, NOW)).toEqual({ send: true });
    expect(testPushDecision({ ...r, status: "designed" }, pass, NOW)).toEqual({ send: false, reason: "not_applied" });
    expect(testPushDecision({ ...r, ownerCardId: null }, pass, NOW)).toEqual({ send: false, reason: "no_owner_card" });
    expect(testPushDecision({ ...r, testPush: { state: "sent" } }, pass, NOW)).toEqual({ send: false, reason: "already" });
    expect(testPushDecision(r, null, NOW)).toEqual({ send: false, reason: "no_wallet_pass" });
    expect(testPushDecision(r, { installedAt: null }, NOW)).toEqual({ send: false, reason: "no_wallet_pass" });
    expect(testPushDecision(r, { installedAt: iso(TEST_PUSH_DELAY_MS / 2) }, NOW)).toEqual({ send: false, reason: "settling" });
  });
});
