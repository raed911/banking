// «تجهيز الحساب» (the concierge) — pure helpers (no I/O): the design a designer submits for a merchant, its
// validation and contrast repair, the house-style checks, and every "may the cron do this now?" rule.
// The same validator runs before the admin's preview, before the cron's check and before any apply.
import { contrastRatio } from "@/features/programs/schemas";
import { isStampIcon } from "@/lib/wallet/stamp-icons";
import { WINDOW_MS, isOnboardingHandoff } from "@/lib/ig-sales/core";

export const SETUP_STATUSES = ["queued", "designed", "applying", "applied", "rejected"] as const;
export type SetupStatus = (typeof SETUP_STATUSES)[number];
export const BUSINESS_TYPES = ["cafe", "restaurant", "bakery", "beauty", "retail", "fitness", "grocery", "other"] as const;
export const TONES = ["fr", "derja"] as const;
export const DESIGN_VERSION = 1;
/** Logos smaller than this (shortest side, after trimming) look soft on a phone. */
export const LOW_RES_PX = 300;
/** A logo the admin uploads by hand (stays under the 1 MB limit of a server action). */
export const MAX_LOGO_BYTES = 900 * 1024;
/** Where the app puts the merchant's own enrolment link in the concierge message. */
export const JOIN_LINK_TOKEN = "{{join_link}}";
/** Instagram refuses longer texts. */
export const DM_MAX = 1000;
/** Room kept for the link itself inside DM_MAX. */
export const DM_TEMPLATE_MAX = DM_MAX - 120;
/** Pictures of the conversation handed to the designer (small copies), newest kept. */
export const PHOTOS_MAX = 6;
/** Without the "ONBOARDING:" signal, a conversation is queued once the prospect has been quiet this long. */
export const QUEUE_SETTLE_MS = 10 * 60 * 1000;
/** The test notification waits this long after la carte was added to the Wallet (the pass settles first). */
export const TEST_PUSH_DELAY_MS = 60 * 1000;
/** An apply that did not finish (the function was stopped) is released after this. */
export const APPLY_STUCK_MS = 5 * 60 * 1000;

export type SetupInputs = {
  business_type: string; colour_hint: string; maps_url: string; review_url: string; tone: string; notes: string;
  /** what the prospect wrote in the conversation (auto-queued runs): the designer reads the wishes from it */
  transcript: string;
};
export type Palette = { background: string; foreground: string; label: string; accent: string };
export type SetupMessages = { birthday: string; winback: string; review: string; proximity: string };
export type SetupDesign = {
  version: number;
  program_name: string;
  card_type: "stamps" | "points" | "visits";
  /** stamps / visits before the reward (3–20) */
  stamps_required: number;
  /** points cards: points earned per dinar spent */
  points_per_unit: number;
  reward_title: string;
  /** points cards: points needed for the reward (stamps / visits cards use stamps_required) */
  reward_cost: number;
  palette: Palette;
  /** logo = the merchant's logo as the stamp · icon = an icon of the catalogue · custom = the designer's own image (account_setup_assets 'stamp') */
  stamp: { style: "logo" | "icon" | "custom"; icon: string };
  /** stamps / visits cards: soft light behind the stamps */
  glow: boolean;
  /** points cards: a large-logo banner behind the balance */
  hero_strip: boolean;
  messages: SetupMessages;
  /** days without a visit before the win-back message (7–365) */
  winback_days: number;
  /** the Instagram message that gives the merchant their own enrolment link; contains {{join_link}} once */
  followup_dm: string;
  /** the one test notification the merchant receives on their own card */
  test_notification: string;
  /** the designer's short note to the admin */
  rationale: string;
};

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : null);
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const HEX = /^#[0-9A-Fa-f]{6}$/;
export const INK = "#101828";

/** a → b by t (0..1), as #RRGGBB. */
export function mix(a: string, b: string, t: number) {
  const ch = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

/** The more readable of white and VAYRO ink on a colour. */
export function readableOn(background: string) {
  return contrastRatio(background, "#FFFFFF") >= contrastRatio(background, INK) ? "#FFFFFF" : INK;
}

/**
 * Makes a palette readable on a phone: text on the card ≥ 4.5:1 (WCAG AA), labels and the stamp colour ≥ 3:1.
 * A colour that fails is moved only as far as needed, so the designer's intent is kept: the text becomes white or
 * ink; a mid-grey background that neither reaches is darkened (or lightened) a little; labels and the stamp colour
 * are moved toward the text colour.
 */
export function fixPalette(p: Palette): { palette: Palette; fixes: (keyof Palette)[] } {
  const out: Palette = { background: p.background.toUpperCase(), foreground: p.foreground.toUpperCase(), label: p.label.toUpperCase(), accent: p.accent.toUpperCase() };
  const fixes: (keyof Palette)[] = [];
  if (contrastRatio(out.background, out.foreground) < 4.5) {
    out.foreground = readableOn(out.background);
    fixes.push("foreground");
    if (contrastRatio(out.background, out.foreground) < 4.5) {
      const away = out.foreground === "#FFFFFF" ? "#000000" : "#FFFFFF";
      const start = out.background;
      for (let t = 0.05; t <= 1.001 && contrastRatio(out.background, out.foreground) < 4.5; t += 0.05) out.background = mix(start, away, Math.min(1, t));
      fixes.push("background");
    }
  }
  for (const k of ["label", "accent"] as const) {
    if (contrastRatio(out.background, out[k]) >= 3) continue;
    let c = out[k];
    for (let t = 0.2; t <= 1.001 && contrastRatio(out.background, c) < 3; t += 0.2) c = mix(out[k], out.foreground, Math.min(1, t));
    out[k] = c;
    fixes.push(k);
  }
  return { palette: out, fixes };
}

const BANNED: { code: string; re: RegExp }[] = [
  { code: "word_harif", re: /حريف|حرفاء|حرفاؤ|7arif|\bhrif/i },       // say «le client / la cliente / les clients»
  { code: "word_karta", re: /كارط|كرطة|\bkarta\b|\bcarta\b/i },       // say «la carte»
  { code: "nfc", re: /\bNFC\b/i },                                      // la carte has no NFC (QR code + camera)
];
const TOKEN = /\{\{?[^{}]*\}?\}/g;
const CARD_TOKENS = ["{prenom}", "{commerce}"];

/** House-style problems of one text (blocking). */
export function houseStyleIssues(value: string, allowedTokens: string[] = CARD_TOKENS): string[] {
  const issues = BANNED.filter((b) => b.re.test(value)).map((b) => b.code);
  if ((value.match(TOKEN) ?? []).some((t) => !allowedTokens.includes(t))) issues.push("unknown_token");
  return issues;
}

/** An amount or a percentage may be an invented offer: shown to the admin, and never applied without a person. */
export function offerWarnings(value: string): string[] {
  const w: string[] = [];
  if (/\d\s*[%٪]|[%٪]\s*\d/.test(value)) w.push("percentage");
  if (/\d\s*(?:dt|tnd|dinars?|millimes?|€|eur|euros?|\$|د\.?\s?ت|دينار|مليم)/i.test(value)) w.push("amount");
  return w;
}

/** The default concierge message (Tunisian derja + French) when the designer wrote none. */
export const DEFAULT_FOLLOWUP = `عسلامة! la carte متاعك حاضرة ✅\nحلّ الرابط هذا من تليفونك، اكتب اسمك ونومرو تليفونك، وزيد la carte في Apple Wallet ولا Google Wallet:\n${JOIN_LINK_TOKEN}\nهاذي la carte متاعك إنت: كي تزيدها توصلك notification تجربة، باش تشوف كيفاش توصل لـles clients متاعك. وقلّنا شنوّة رأيك.`;
export const DEFAULT_TEST_NOTIFICATION = "Bonjour {prenom}, voilà comment vos clients reçoivent vos messages, directement sur leur téléphone.";

/**
 * The concierge message with the merchant's own enrolment link. The app inserts the link (a designer never chooses
 * it); a text that would pass Instagram's limit is refused, never cut (a cut could cut the link).
 */
export function renderConciergeDm(template: string, joinLink: string): { ok: true; text: string } | { ok: false; reason: "join_link_missing" | "too_long" } {
  if (template.split(JOIN_LINK_TOKEN).length !== 2) return { ok: false, reason: "join_link_missing" };
  const out = template.replace(JOIN_LINK_TOKEN, joinLink).trim();
  return out.length > DM_MAX ? { ok: false, reason: "too_long" } : { ok: true, text: out };
}

export type DesignCheck =
  | { ok: true; design: SetupDesign; fixes: string[]; warnings: string[] }
  | { ok: false; errors: string[] };

/**
 * A submitted design (database JSON or the admin's edited form) → a safe, complete design.
 * Returns every problem found; a design with errors is never previewed as valid nor applied.
 */
export function parseDesign(raw: unknown, ctx: { merchantName: string }): DesignCheck {
  const d = obj(raw);
  if (!d) return { ok: false, errors: ["not_an_object"] };
  const errors: string[] = [];
  const fixes: string[] = [];
  const warnings: string[] = [];

  const card_type = text(d.card_type) as SetupDesign["card_type"];
  if (!["stamps", "points", "visits"].includes(card_type)) errors.push("card_type");
  const points = card_type === "points";

  const program_name = text(d.program_name) || `Carte fidélité ${ctx.merchantName}`.slice(0, 80);
  if (program_name.length < 2 || program_name.length > 80) errors.push("program_name");
  const reward_title = text(d.reward_title);
  if (reward_title.length < 2 || reward_title.length > 80) errors.push("reward_title");

  const num = (v: unknown) => (typeof v === "number" || (typeof v === "string" && v.trim() !== "") ? Number(v) : NaN);
  let stamps_required = num(d.stamps_required);
  if (points) stamps_required = 10;
  else if (!Number.isInteger(stamps_required) || stamps_required < 3 || stamps_required > 20) errors.push("stamps_required");
  let points_per_unit = num(d.points_per_unit);
  if (!points) points_per_unit = 1;
  else if (!(points_per_unit >= 0.1) || points_per_unit > 1000) errors.push("points_per_unit");
  let reward_cost = num(d.reward_cost);
  if (!points) reward_cost = stamps_required;
  else if (!Number.isInteger(reward_cost) || reward_cost < 1 || reward_cost > 1_000_000) errors.push("reward_cost");

  const p = obj(d.palette);
  let palette: Palette = { background: INK, foreground: "#FFFFFF", label: "#C6F36B", accent: "#C6F36B" };
  const colours = { background: text(p?.background), foreground: text(p?.foreground), label: text(p?.label), accent: text(p?.accent) };
  const badColours = (Object.keys(colours) as (keyof Palette)[]).filter((k) => !HEX.test(colours[k]));
  if (badColours.length) errors.push(...badColours.map((k) => `palette.${k}`));
  else {
    const r = fixPalette(colours);
    palette = r.palette;
    fixes.push(...r.fixes.map((k) => `palette.${k}`));
  }

  const s = obj(d.stamp);
  const style = (text(s?.style) || "logo") as SetupDesign["stamp"]["style"];
  if (!["logo", "icon", "custom"].includes(style)) errors.push("stamp.style");
  const icon = text(s?.icon) || "star";
  if (!isStampIcon(icon)) errors.push("stamp.icon");

  const m = obj(d.messages);
  const messages: SetupMessages = { birthday: text(m?.birthday), winback: text(m?.winback), review: text(m?.review), proximity: text(m?.proximity) };
  for (const k of ["birthday", "winback", "review"] as const) if (messages[k].length < 3 || messages[k].length > 300) errors.push(`messages.${k}`);
  if (messages.proximity.length < 3 || messages.proximity.length > 120) errors.push("messages.proximity");
  if (!messages.review.includes("{avis}")) errors.push("messages.review.avis_missing");
  for (const k of Object.keys(messages) as (keyof SetupMessages)[]) {
    errors.push(...houseStyleIssues(messages[k], k === "review" ? [...CARD_TOKENS, "{avis}"] : CARD_TOKENS).map((c) => `messages.${k}.${c}`));
    warnings.push(...offerWarnings(messages[k]).map((c) => `messages.${k}.${c}`));
  }
  errors.push(...houseStyleIssues(`${program_name}\n${reward_title}`, []).map((c) => `card.${c}`));
  warnings.push(...offerWarnings(`${program_name}\n${reward_title}`).map((c) => `card.${c}`));

  let winback_days = d.winback_days === undefined || d.winback_days === null || d.winback_days === "" ? 30 : num(d.winback_days);
  if (!Number.isInteger(winback_days) || winback_days < 7 || winback_days > 365) { errors.push("winback_days"); winback_days = 30; }

  const followup_dm = text(d.followup_dm) || DEFAULT_FOLLOWUP;
  if (followup_dm.split(JOIN_LINK_TOKEN).length !== 2) errors.push("followup_dm.join_link_once");
  // room is kept for the link itself; any other address in the text is refused (only the app's own link goes out)
  if (followup_dm.length > DM_TEMPLATE_MAX) errors.push("followup_dm.too_long");
  if (/https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|net|org|tn|io|app|me|ly|company|co|fr)\b/i.test(followup_dm.replaceAll(JOIN_LINK_TOKEN, ""))) errors.push("followup_dm.foreign_link");
  errors.push(...houseStyleIssues(followup_dm, [JOIN_LINK_TOKEN]).map((c) => `followup_dm.${c}`));
  warnings.push(...offerWarnings(followup_dm).map((c) => `followup_dm.${c}`));

  const test_notification = text(d.test_notification) || DEFAULT_TEST_NOTIFICATION;
  if (test_notification.length < 3 || test_notification.length > 300) errors.push("test_notification");
  errors.push(...houseStyleIssues(test_notification).map((c) => `test_notification.${c}`));
  warnings.push(...offerWarnings(test_notification).map((c) => `test_notification.${c}`));

  if (errors.length) return { ok: false, errors: [...new Set(errors)] };
  return {
    ok: true, fixes, warnings: [...new Set(warnings)],
    design: {
      version: DESIGN_VERSION, program_name, card_type, stamps_required, points_per_unit, reward_title, reward_cost, palette,
      // points cards have no stamps; their banner is the large-logo strip
      stamp: { style: points ? "logo" : style, icon },
      glow: !points && (d.glow === true || d.glow === "true"),
      hero_strip: points && (d.hero_strip === true || d.hero_strip === "true"),
      messages, winback_days, followup_dm, test_notification, rationale: text(d.rationale).slice(0, 600),
    },
  };
}

export function parseInputs(raw: unknown): SetupInputs {
  const i = obj(raw) ?? {};
  return {
    business_type: text(i.business_type), colour_hint: text(i.colour_hint), maps_url: text(i.maps_url), review_url: text(i.review_url),
    tone: text(i.tone), notes: text(i.notes), transcript: text(i.transcript),
  };
}

export type SetupLocation = { lat: number; lng: number; radius_m: number } | null;
/** Coordinates of a run (resolved from the Maps link or typed by the admin). */
export function parseLocation(raw: unknown): SetupLocation {
  const l = obj(raw);
  if (!l || l.lat === null || l.lat === undefined || l.lat === "" || l.lng === null || l.lng === undefined || l.lng === "") return null;
  const lat = Number(l.lat), lng = Number(l.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null;
  const r = Number(l.radius_m);
  return { lat, lng, radius_m: Number.isInteger(r) && r >= 20 && r <= 1000 ? r : 100 };
}

/** The last Google Maps link in what the prospect wrote (the newest is the one they meant). */
export function mapsLinkIn(value: string): string | null {
  const re = /https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs|(?:www\.)?google\.[a-z.]{2,8}\/maps|maps\.google\.[a-z.]{2,8})(?:[/?#][^\s<>"']*)?/gi;
  const all = value.match(re);
  const last = all?.[all.length - 1];
  return last ? last.replace(/[).,!؟?،]+$/, "").replace(/^http:/i, "https:").slice(0, 1000) : null;
}

const COLOUR_WORDS = /couleur|colou?r|لون|اللون|alwan|lon\b|rouge|bleu|vert|noir|blanc|jaune|orange|rose|violet|mauve|gris|beige|marron|bordeaux|turquoise|doré|dore|argent|gold|silver|red|blue|green|black|white|yellow|pink|purple|grey|gray|brown|أحمر|احمر|أزرق|ازرق|أخضر|اخضر|أسود|اكحل|كحل|أبيض|ابيض|أصفر|اصفر|برتقالي|وردي|زهري|بنفسجي|رمادي|ذهبي|فضي|بني|#[0-9a-f]{6}\b/i;
/** What the prospect said about colours (for the designer's brief; the full conversation is there too). */
export function colourWishes(customerLines: string[]): string {
  return customerLines.filter((l) => COLOUR_WORDS.test(l)).join("\n").slice(-500);
}

// ---- the cron's decisions ----

export type QueueThread = { merchantId: string | null; mediaCount: number; hasRun: boolean; handoffReason: string | null; lastCustomerMessageAt: string | null };
export type QueueDecision = { queue: true } | { queue: false; reason: "no_merchant" | "no_image" | "already_queued" | "settling" };
/**
 * Does this conversation get its set-up queued now? Only with a merchant registered through the conversation's own
 * link and at least one picture, once per conversation; right away after the assistant's "ONBOARDING:" note,
 * else once the prospect has been quiet for a moment (so the colour and the Maps link they send next are in the brief).
 */
export function autoQueueDecision(t: QueueThread, now = Date.now()): QueueDecision {
  if (!t.merchantId) return { queue: false, reason: "no_merchant" };
  if (t.mediaCount < 1) return { queue: false, reason: "no_image" };
  if (t.hasRun) return { queue: false, reason: "already_queued" };
  if (isOnboardingHandoff(t.handoffReason)) return { queue: true };
  const last = t.lastCustomerMessageAt ? Date.parse(t.lastCustomerMessageAt) : NaN;
  if (Number.isFinite(last) && now - last < QUEUE_SETTLE_MS) return { queue: false, reason: "settling" };
  return { queue: true };
}

export type MerchantState = { status: string; customers: number; cards: number; merchantPrograms: number };
/**
 * May the cron apply a design without anyone looking? Only for a brand-new account (nobody enrolled, no card issued,
 * no programme the merchant made or changed) and a design with nothing that looks like an invented offer.
 * Everything else waits for the admin.
 */
export function autoApplyAllowed(m: MerchantState, check: { warnings: string[] }): { ok: true } | { ok: false; reason: "merchant_not_active" | "has_clients" | "has_cards" | "has_program" | "offer_warning" } {
  if (m.status !== "active") return { ok: false, reason: "merchant_not_active" };
  if (m.customers > 0) return { ok: false, reason: "has_clients" };
  if (m.cards > 0) return { ok: false, reason: "has_cards" };
  if (m.merchantPrograms > 0) return { ok: false, reason: "has_program" };
  if (check.warnings.length > 0) return { ok: false, reason: "offer_warning" };
  return { ok: true };
}

/**
 * A new account usually already has the one programme the sign-up steps made. When it is the only one and of the
 * card type the design asks for, the cron may put the design on it (its type and rules stay): its id, else null.
 */
export function soleProgramOfType(own: { id: string; type: string }[], cardType: string): string | null {
  const only = own.length === 1 ? own[0] : undefined;
  return only && only.type === cardType ? only.id : null;
}

/**
 * A programme counts as the merchant's own unless the concierge created it and nobody changed it since
 * (its row and its card design untouched after that apply). Archived programmes do not count.
 */
export function isMerchantProgram(p: { id: string; status: string; updated_at: string; design_updated_at: string | null }, conciergeApplies: { program_id: string; applied_at: string }[]) {
  if (p.status === "archived") return false;
  const mine = conciergeApplies.find((a) => a.program_id === p.id);
  if (!mine) return true;
  const edge = Date.parse(mine.applied_at) + 5_000;
  return Date.parse(p.updated_at) > edge || (p.design_updated_at !== null && Date.parse(p.design_updated_at) > edge);
}

/** The note on a conversation the concierge hands to Raed (its message could not go out by itself). */
export const CONCIERGE_FLAG = "CONCIERGE:";
export const isConciergeFlag = (reason: string | null | undefined) => /^\s*concierge\s*:/i.test(reason ?? "");

export type DmGuard = {
  enabled: boolean; conciergeAuto: boolean; threadStatus: string; handoffReason: string | null; lastCustomerMessageAt: string | null;
  sentHour: number; sentDay: number; hourlyCap: number; dailyCap: number;
};
export type DmDecision = { send: true } | { send: false; reason: "concierge_off" | "disabled" | "raed_handles" | "needs_raed" | "window_closed" | "hourly_cap" | "daily_cap" };
/**
 * May the concierge message go out by itself now? Same guards as the automatic mode: the assistant is on, Instagram's
 * 24 h window is open, the hourly / daily caps of automatic messages are not reached. Never into a conversation Raed
 * took over, nor one waiting for him for another reason (payment, a complaint…): there the message waits for him.
 */
export function conciergeDmDecision(g: DmGuard, now = Date.now()): DmDecision {
  if (!g.enabled) return { send: false, reason: "disabled" };
  if (!g.conciergeAuto) return { send: false, reason: "concierge_off" };
  if (g.threadStatus === "raed_handles") return { send: false, reason: "raed_handles" };
  if (g.threadStatus === "needs_raed" && !isConciergeFlag(g.handoffReason)) return { send: false, reason: "needs_raed" };
  const last = g.lastCustomerMessageAt ? Date.parse(g.lastCustomerMessageAt) : NaN;
  if (!Number.isFinite(last) || now - last >= WINDOW_MS) return { send: false, reason: "window_closed" };
  if (g.sentHour >= g.hourlyCap) return { send: false, reason: "hourly_cap" };
  if (g.sentDay >= g.dailyCap) return { send: false, reason: "daily_cap" };
  return { send: true };
}

export const OWNER_TOKEN = /^[A-Za-z0-9_-]{20,64}$/;
/** The merchant's own enrolment link: the card made through it is marked as the owner's card of that run. */
export const ownerJoinLink = (base: string, code: string, token: string) => `${base}/join/${code}?owner=${token}`;

/**
 * Is the card just enrolled through an owner link the owner's card of that run? Only for a run that was applied (the
 * link exists only after that), the same merchant and the programme the run set up, and only the first card: the
 * token marks one card, once.
 */
export function ownerCardMatches(run: { applied_at: string | null; merchant_id: string; owner_card_id: string | null; program_id: string | null }, card: { merchant_id: string; program_id: string }) {
  return !!run.applied_at && !run.owner_card_id && run.merchant_id === card.merchant_id && (!run.program_id || run.program_id === card.program_id);
}

export type PushRun = { status: string; ownerCardId: string | null; testPush: unknown };
export type PushDecision = { send: true } | { send: false; reason: "not_applied" | "no_owner_card" | "already" | "no_wallet_pass" | "settling" };
/** The run's one test notification: to the owner's own card, once la carte is in their Wallet, once per run. */
export function testPushDecision(run: PushRun, pass: { installedAt: string | null } | null, now = Date.now()): PushDecision {
  if (run.status !== "applied") return { send: false, reason: "not_applied" };
  if (!run.ownerCardId) return { send: false, reason: "no_owner_card" };
  if (run.testPush) return { send: false, reason: "already" };
  if (!pass?.installedAt) return { send: false, reason: "no_wallet_pass" };
  if (now - Date.parse(pass.installedAt) < TEST_PUSH_DELAY_MS) return { send: false, reason: "settling" };
  return { send: true };
}

/** Storage folder of a run's images, inside the merchant's own folder of the brand-assets bucket. */
export const setupFolder = (merchantId: string, runId: string) => `${merchantId}/setup/${runId}`;
