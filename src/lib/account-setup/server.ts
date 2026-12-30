import "server-only";
// «تجهيز الحساب» (the concierge), server side: queue a merchant's set-up for the designer, check what the designer
// submitted, write it into the merchant's account with the same validators the merchant's own forms use, give the
// merchant their own enrolment link on Instagram and send one test notification to their own card.
// Nothing here calls a language model: the design comes from the designer (docs/concierge-designer.md).
import { createHash, randomBytes, randomUUID } from "node:crypto";
import sharp from "sharp";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { BRAND_BUCKET, publicAssetUrl } from "@/lib/storage";
import { baseUrlForMerchant } from "@/lib/brand";
import { resolveMapsUrl } from "@/lib/maps-link";
import { processCampaign } from "@/lib/jobs";
import { refreshWalletMerchant } from "@/lib/wallet/sync";
import { designSchema, programSchema, rewardSchema } from "@/features/programs/schemas";
import { zoneSchema } from "@/features/geo/schemas";
import { automationSchema } from "@/features/campaigns/schemas";
import { reviewAutomationSchema, reviewLinkSchema } from "@/features/reviews/schemas";
import { isOnboardingHandoff, tunisDayStart, type IgMessage, type ThreadMedia } from "@/lib/ig-sales/core";
import { IgGraphError, igCreds, sendIgText } from "@/lib/ig-sales/server";
import {
  APPLY_STUCK_MS, CONCIERGE_FLAG, OWNER_TOKEN, PHOTOS_MAX, autoApplyAllowed, autoQueueDecision, soleProgramOfType, colourWishes, conciergeDmDecision, isConciergeFlag,
  isMerchantProgram, mapsLinkIn, ownerJoinLink, parseDesign, parseInputs, parseLocation, renderConciergeDm, setupFolder, testPushDecision,
  type DesignCheck, type SetupDesign, type SetupInputs, type SetupLocation,
} from "./core";
import { buildHero, buildStamp, designerThumb, normalizeAsset, prepareLogo, type LogoFacts } from "./image";

type Db = ReturnType<typeof createAdminClient>;
export type Actor = { id: string | null; type: "admin" | "system" };
type LogoRecord = Partial<LogoFacts> & { path?: string; square_path?: string; source_path?: string; cache?: Record<string, string> };
/** What an apply wrote (kept on the run, shown to the admin, used by the next apply of the same run). */
export type Applied = {
  program_id?: string; program_created?: boolean; program_at?: string; link_code?: string; join_link?: string; owner_link?: string;
  location_id?: string | null; location?: { lat: number; lng: number; radius_m: number } | null;
  automations?: Partial<Record<"winback" | "birthday" | "review", string>>;
  /** not written, and why · kept = the merchant's own setting, left as it was */
  skipped?: string[]; kept?: string[];
  assets?: { logo: string | null; stamp: string | null; strip: string | null };
  design?: SetupDesign; forced?: boolean;
};
export type Photo = { b64: string; at: string | null };

const json = (v: unknown) => v as NonNullable<Json>;
const obj = <T,>(v: unknown): T => (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as T;
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex").slice(0, 16);
const RUN_COLUMNS = "id, merchant_id, thread_id, status, revision, source, inputs, instruction, logo, location, design, designed_at, applied, applied_at, auto, test_push, error, owner_token, owner_card_id, owner_enrolled_at, created_at, updated_at";
const media = (v: unknown) => (Array.isArray(v) ? v : []) as ThreadMedia[];
const messagesOf = (v: unknown) => (Array.isArray(v) ? v : []) as IgMessage[];

async function upload(db: Db, path: string, data: Buffer, contentType = "image/png") {
  const { error } = await db.storage.from(BRAND_BUCKET).upload(path, data, { contentType, upsert: true, cacheControl: "31536000" });
  if (error) throw new SetupError("upload_failed");
  return path;
}
async function download(db: Db, path: string | null | undefined) {
  if (!path) return null;
  const { data } = await db.storage.from(BRAND_BUCKET).download(path);
  return data ? Buffer.from(await data.arrayBuffer()) : null;
}
function decodeB64(b64: string) {
  const raw = Buffer.from(b64.replace(/^data:image\/[a-z+]+;base64,/i, "").replace(/\s+/g, ""), "base64");
  return raw.length >= 64 ? raw : null;
}
async function audit(db: Db, merchantId: string | null, actor: Actor, action: string, runId: string, details: Record<string, unknown>) {
  await db.from("audit_logs").insert({ merchant_id: merchantId, actor_id: actor.id, actor_type: actor.type, action, entity_type: "account_setup_run", entity_id: runId, details: json(details) });
}

/** Where a Maps link points, for the location of the account (short links are followed on the server, Google hosts only). */
export async function locate(mapsUrl: string): Promise<{ lat: number; lng: number; radius_m: number } | null> {
  if (!mapsUrl) return null;
  const r = await resolveMapsUrl(mapsUrl).catch(() => null);
  return r?.coords ? { lat: r.coords.lat, lng: r.coords.lng, radius_m: 100 } : null;
}

/**
 * Queues a set-up for the designer: cleans the logo, keeps it in the merchant's storage folder and as base64 in the
 * row (the designer reads it with SQL), adds small copies of the conversation's pictures, resolves the Maps link.
 */
export async function queueRun(a: { merchantId: string; threadId?: string | null; source: "admin" | "auto"; inputs: SetupInputs; logoFile: Buffer; logoSource?: string | null; photos?: Buffer[]; userId: string | null }): Promise<{ ok: true; runId: string } | { ok: false; error: string }> {
  const db = createAdminClient();
  let logo: Awaited<ReturnType<typeof prepareLogo>>;
  try { logo = await prepareLogo(a.logoFile); } catch { return { ok: false, error: "bad_logo" }; }
  const runId = randomUUID();
  const folder = setupFolder(a.merchantId, runId);
  try {
    await upload(db, `${folder}/logo.png`, logo.trimmed);
    await upload(db, `${folder}/logo-square.png`, logo.square);
  } catch { return { ok: false, error: "upload_failed" }; }
  let small = await sharp(logo.trimmed).resize(512, 512, { fit: "inside", withoutEnlargement: true }).png({ compressionLevel: 9 }).toBuffer();
  if (small.length > 1_000_000) small = await sharp(small).png({ compressionLevel: 9, palette: true }).toBuffer();
  const photos: Photo[] = [];
  for (const p of (a.photos ?? []).slice(-PHOTOS_MAX)) {
    const b64 = await designerThumb(p);
    if (b64) photos.push({ b64, at: null });
  }
  const location = await locate(a.inputs.maps_url);
  const record: LogoRecord = { ...logo.facts, path: `${folder}/logo.png`, square_path: `${folder}/logo-square.png`, source_path: a.logoSource ?? undefined, cache: {} };
  const { error } = await db.from("account_setup_runs").insert({
    id: runId, merchant_id: a.merchantId, thread_id: a.threadId ?? null, source: a.source, status: "queued", inputs: json(a.inputs), logo: json(record),
    logo_b64: small.toString("base64"), photos: json(photos), location: json(location ?? {}), created_by: a.userId,
  });
  if (error) return { ok: false, error: error.code === "23505" ? "already_queued" : "generic" };
  await audit(db, a.merchantId, { id: a.userId, type: a.userId ? "admin" : "system" }, "account_setup.queued", runId, { source: a.source, thread_id: a.threadId ?? null, location: !!location });
  return { ok: true, runId };
}

export type RunAssets = { logoPath: string | null; stampPath: string | null; stripPath: string | null; problems: string[]; notes: string[] };

/**
 * The images of a design, in the merchant's storage folder: the designer's own (account_setup_assets) when given,
 * else made from the logo (the designer's 'logo' image when given, else the one of the conversation) for the
 * design's colours. Each image is made once and remembered. `problems` block an apply; `notes` do not.
 */
export async function ensureAssets(db: Db, run: { id: string; merchant_id: string; logo: Json }, design: SetupDesign): Promise<RunAssets> {
  const logo = obj<LogoRecord>(run.logo);
  const cache: Record<string, string> = { ...(logo.cache ?? {}) };
  const folder = setupFolder(run.merchant_id, run.id);
  const problems: string[] = [];
  const notes: string[] = [];
  const { data: rows } = await db.from("account_setup_assets").select("kind, created_at").eq("run_id", run.id);
  const given = new Map((rows ?? []).map((r) => [r.kind, r.created_at]));
  const raw = async (kind: string) => (await db.from("account_setup_assets").select("image_b64").eq("run_id", run.id).eq("kind", kind).maybeSingle()).data?.image_b64 ?? null;
  const put = async (key: string, png: Buffer) => (cache[key] = await upload(db, `${folder}/${key}.png`, png));

  const custom = async (kind: "stamp" | "strip" | "logo") => {
    const at = given.get(kind);
    if (!at) return null;
    const key = `custom-${kind}-${sha(at)}`;
    if (cache[key]) return cache[key]!;
    const b64 = await raw(kind);
    const png = b64 ? await normalizeAsset(kind, b64) : null;
    if (!png) { problems.push(`asset_${kind}_invalid`); return null; }
    return put(key, png);
  };

  // the mark the stamp and the banner are made from
  const sourceKey = given.has("logo") ? `c${sha(given.get("logo")!)}` : "logo";
  let source: { trimmed: Buffer; facts: LogoFacts } | null | undefined;
  const mark = async () => {
    if (source !== undefined) return source;
    if (given.has("logo")) {
      const b64 = await raw("logo");
      const buf = b64 ? decodeB64(b64) : null;
      const p = buf ? await prepareLogo(buf).catch(() => null) : null;
      if (p) return (source = { trimmed: p.trimmed, facts: p.facts });
    }
    const trimmed = await download(db, logo.path);
    const facts: LogoFacts = { width: logo.width ?? 0, height: logo.height ?? 0, low_res: !!logo.low_res, has_alpha: !!logo.has_alpha, background: logo.background ?? null, ink: logo.ink ?? null };
    return (source = trimmed ? { trimmed, facts } : null);
  };
  const derivedStamp = async () => {
    const key = `stamp-${sha(`${sourceKey}${design.palette.background}`)}`;
    if (cache[key]) return cache[key]!;
    const src = await mark();
    if (!src) { problems.push("logo_missing"); return null; }
    return put(key, await buildStamp(src.trimmed, src.facts, design.palette.background));
  };

  const logoPath = (await custom("logo")) ?? logo.square_path ?? null;
  let stampPath: string | null = null;
  let stripPath: string | null = null;
  if (design.card_type !== "points") {
    if (design.stamp.style === "custom") {
      stampPath = await custom("stamp");
      if (!stampPath && !given.has("stamp")) problems.push("asset_stamp_missing");
    } else if (design.stamp.style === "logo") stampPath = await derivedStamp();
    // the card shows its stamps on the strip: a banner would hide them
    if (given.has("strip")) notes.push("strip_ignored_for_stamps");
  } else {
    stripPath = await custom("strip");
    if (!stripPath && !given.has("strip") && design.hero_strip) {
      const key = `hero-${sha(`${sourceKey}${design.palette.background}`)}`;
      if (cache[key]) stripPath = cache[key]!;
      else {
        const src = await mark();
        if (!src) problems.push("logo_missing");
        else {
          // a transparent mark is drawn as is; a logo on its own background becomes the round badge
          const hero = src.facts.has_alpha ? src.trimmed : await buildStamp(src.trimmed, src.facts, design.palette.background);
          stripPath = await put(key, await buildHero(hero, design.palette.background));
        }
      }
    }
  }
  if (JSON.stringify(cache) !== JSON.stringify(logo.cache ?? {})) await db.from("account_setup_runs").update({ logo: json({ ...logo, cache }) }).eq("id", run.id);
  return { logoPath, stampPath, stripPath, problems: [...new Set(problems)], notes };
}

/** The merchant's state as the concierge sees it: clients, cards, and which programmes are the merchant's own. */
async function merchantFacts(db: Db, merchantId: string) {
  const [{ data: merchant }, { count: customers }, { count: cards }, { data: programs }, { data: runs }] = await Promise.all([
    db.from("merchants").select("id, name, city, status, logo_path, maps_url, review_url").eq("id", merchantId).maybeSingle(),
    db.from("customers").select("id", { count: "exact", head: true }).eq("merchant_id", merchantId).is("deleted_at", null),
    db.from("loyalty_cards").select("id", { count: "exact", head: true }).eq("merchant_id", merchantId),
    db.from("loyalty_programs").select("id, name, type, status, updated_at, design:card_designs(updated_at)").eq("merchant_id", merchantId).order("created_at"),
    db.from("account_setup_runs").select("applied, applied_at").eq("merchant_id", merchantId),
  ]);
  // what the concierge wrote, and when (its last write: an apply that stopped half-way recorded program_at only):
  // an untouched programme it made is not the merchant's own
  const conciergeApplies = (runs ?? []).flatMap((r) => {
    const a = obj<Applied>(r.applied);
    const at = [r.applied_at, a.program_at].filter((x): x is string => !!x && Number.isFinite(Date.parse(x))).sort((x, y) => Date.parse(x) - Date.parse(y)).pop();
    return a.program_id && at ? [{ program_id: a.program_id, applied_at: at }] : [];
  });
  const list = (programs ?? []).filter((p) => p.status !== "archived")
    .map((p) => ({ id: p.id, name: p.name, type: p.type as string, status: p.status as string, updated_at: p.updated_at, design_updated_at: p.design?.updated_at ?? null }));
  return { merchant, customers: customers ?? 0, cards: cards ?? 0, programs: list, merchantPrograms: list.filter((p) => isMerchantProgram(p, conciergeApplies)) };
}

/** Everything the admin page shows for one run: the checked design, the images, the merchant's state, the message. */
export async function loadRunView(runId: string) {
  const db = createAdminClient();
  const { data: run } = await db.from("account_setup_runs").select(RUN_COLUMNS).eq("id", runId).maybeSingle();
  if (!run) return null;
  const m = await merchantFacts(db, run.merchant_id);
  if (!m.merchant) return null;
  const check: DesignCheck | null = run.design ? parseDesign(run.design, { merchantName: m.merchant.name }) : null;
  const assets = check?.ok ? await ensureAssets(db, run, check.design).catch((): RunAssets => ({ logoPath: null, stampPath: null, stripPath: null, problems: ["assets_failed"], notes: [] })) : null;
  const [{ data: dm }, { data: ownerCard }] = await Promise.all([
    db.from("ig_sales_drafts").select("id, status, draft_text, error, auto_sent, auto_attempted_at, sent_at").eq("setup_run_id", run.id).eq("kind", "concierge").maybeSingle(),
    run.owner_card_id ? db.from("loyalty_cards").select("id, created_at, customer:customers(first_name, last_name)").eq("id", run.owner_card_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const logo = obj<LogoRecord>(run.logo);
  return {
    run, merchant: m.merchant, customers: m.customers, cards: m.cards, programs: m.programs, merchantPrograms: m.merchantPrograms,
    check, inputs: parseInputs(run.inputs), location: parseLocation(run.location), applied: run.applied ? obj<Applied>(run.applied) : null, dm, ownerCard,
    logo: { url: publicAssetUrl(logo.path), low_res: !!logo.low_res, width: logo.width ?? 0, height: logo.height ?? 0 },
    assets: assets ? { logoUrl: publicAssetUrl(assets.logoPath), stampUrl: publicAssetUrl(assets.stampPath), stripUrl: publicAssetUrl(assets.stripPath), problems: assets.problems, notes: assets.notes } : null,
  };
}

export type ApplyResult = { ok: true; joinLink: string; ownerLink: string; programId: string; skipped: string[]; kept: string[] } | { ok: false; error: string; details?: string[] };
class SetupError extends Error { constructor(code: string, public details?: string[]) { super(code); } }

const LINK_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
/** An enrolment link code like the database's own (its default needs a function the service role may not call). */
function linkCode() {
  return [...randomBytes(8)].map((b) => LINK_ALPHABET[b % 32] ?? "x").join("");
}

/**
 * Writes a checked design into the merchant's account with the validators of the merchant's own forms: programme,
 * card design, reward and enrolment link, proximity zone, win-back / birthday / review automations, Maps and review
 * links. Idempotent: applying again updates what the first apply made. What the merchant set up themselves is never
 * overwritten: their programme keeps its rules (only its card design changes, and only when the admin chose it),
 * their location, automations and links stay; the result lists what was kept and what was skipped.
 * Refuses a merchant who already has clients or cards unless `force` (the admin's explicit choice).
 */
export async function applyRun(runId: string, o: { design?: unknown; location?: unknown; reviewUrl?: string; programId?: string; force?: boolean; actor: Actor }): Promise<ApplyResult> {
  const db = createAdminClient();
  const { data: run } = await db.from("account_setup_runs").select(RUN_COLUMNS).eq("id", runId).maybeSingle();
  if (!run) return { ok: false, error: "not_found" };
  if (run.status !== "designed" && run.status !== "applied") return { ok: false, error: run.status === "applying" ? "busy" : "not_designed" };
  const facts = await merchantFacts(db, run.merchant_id);
  const merchant = facts.merchant;
  if (!merchant) return { ok: false, error: "not_found" };
  const check = parseDesign(o.design ?? run.design, { merchantName: merchant.name });
  if (!check.ok) return { ok: false, error: "invalid_design", details: check.errors };
  const d = check.design;
  const before = obj<Applied>(run.applied);
  const inputs = parseInputs(run.inputs);
  if ((facts.customers > 0 || facts.cards > 0) && !o.force) return { ok: false, error: "has_clients" };

  // which programme: the one this run already made, the one the admin chose, or a new one
  const known = before.program_id && facts.programs.some((p) => p.id === before.program_id) ? before.program_id : null;
  const chosen = o.programId && o.programId !== "new" ? o.programId : null;
  if (chosen && !facts.programs.some((p) => p.id === chosen)) return { ok: false, error: "program_not_found" };
  const targetId = known ?? chosen;
  if (!targetId && facts.merchantPrograms.length > 0 && o.programId !== "new") return { ok: false, error: "choose_program" };
  const target = targetId ? facts.programs.find((p) => p.id === targetId)! : null;
  // the merchant's own programme keeps its type and rules: only its card design is replaced
  const designOnly = !!target && facts.merchantPrograms.some((p) => p.id === target.id);
  if (designOnly && target.type !== d.card_type) return { ok: false, error: "type_locked" };

  const program = programSchema.safeParse({
    name: d.program_name, description: "", type: d.card_type, stamps_required: d.card_type === "points" ? undefined : d.stamps_required,
    points_per_unit: d.card_type === "points" ? d.points_per_unit : undefined, reward_title: d.reward_title, welcome_bonus: 0, cooldown_minutes: 5,
    max_earn_per_day: 3, max_earn_per_transaction: 1, terms: "", referral_enabled: true, referral_reward: 1,
  });
  const reward = rewardSchema.safeParse({ name: d.reward_title, description: "", cost: d.reward_cost, stock: "", is_active: true, is_milestone: false });
  const loc: SetupLocation = parseLocation(o.location ?? run.location);
  const zone = loc ? zoneSchema.safeParse({ latitude: loc.lat, longitude: loc.lng, geo_radius_m: loc.radius_m, geo_message: d.messages.proximity }) : null;
  const winback = automationSchema.safeParse({ channel: "wallet", message: d.messages.winback, inactive_days: d.winback_days, cooldown_days: 30, coupon_id: "" });
  const birthday = automationSchema.safeParse({ channel: "wallet", message: d.messages.birthday, inactive_days: 30, cooldown_days: 300, coupon_id: "" });
  const review = reviewAutomationSchema.safeParse({ delay_value: 2, delay_unit: "hours", cooldown_days: 30, message: d.messages.review });
  const maps = reviewLinkSchema.safeParse({ review_url: inputs.maps_url });
  // the admin may type the business's review link; else the one of the brief; else the Maps page of the shop (where clients leave a review)
  const reviewGiven = (o.reviewUrl ?? "").trim();
  const reviewLink = reviewLinkSchema.safeParse({ review_url: reviewGiven || inputs.review_url || (maps.success ? inputs.maps_url : "") });
  const bad = [!program.success && "program", !reward.success && "reward", zone && !zone.success && "location", !winback.success && "winback", !birthday.success && "birthday", !review.success && "review", !reviewLink.success && "review_url"].filter((x): x is string => !!x);
  if (bad.length || !program.success || !reward.success || !winback.success || !birthday.success || !review.success || !reviewLink.success) return { ok: false, error: "invalid_design", details: bad };

  // one apply at a time (a double click, or the cron and the admin together)
  const previous = run.status as "designed" | "applied";
  const { data: claimed } = await db.from("account_setup_runs").update({ status: "applying", error: null }).eq("id", runId).eq("status", previous).select("id").maybeSingle();
  if (!claimed) return { ok: false, error: "busy" };
  const skipped: string[] = ["welcome_builtin"];
  const kept: string[] = [];
  const now = () => new Date().toISOString();
  try {
    const assets = await ensureAssets(db, run, d);
    if (assets.problems.length) throw new SetupError("assets", assets.problems);
    const v = program.data;
    let programId = target?.id ?? null;
    const rules = {
      name: v.name, type: v.type, stamps_required: v.type === "points" ? null : v.stamps_required!, points_per_unit: v.type === "points" ? v.points_per_unit! : null, reward_title: v.reward_title || null,
      max_earn_per_day: v.type === "points" ? 100000 : v.max_earn_per_day, max_earn_per_transaction: v.type === "points" ? 100000 : v.max_earn_per_transaction,
    };
    if (programId && designOnly) kept.push("program_rules");
    else if (programId) {
      const { count: programCards } = await db.from("loyalty_cards").select("id", { count: "exact", head: true }).eq("program_id", programId);
      // like the merchant's own form, a programme with cards keeps its type
      if ((programCards ?? 0) > 0 && target!.type !== v.type) throw new SetupError("type_locked");
      const { error } = await db.from("loyalty_programs").update(rules).eq("id", programId).eq("merchant_id", merchant.id);
      if (error) throw new SetupError("program_write");
    } else {
      const { data: created, error } = await db.from("loyalty_programs").insert({
        ...rules, merchant_id: merchant.id, description: null, status: "active", welcome_bonus: v.welcome_bonus, cooldown_minutes: v.cooldown_minutes,
        terms: null, referral_enabled: v.referral_enabled, referral_reward: v.referral_reward,
      }).select("id").single();
      if (error || !created) throw new SetupError("program_write");
      programId = created.id;
      // remembered at once, so a retry after a later failure updates this programme instead of making a second one
      await db.from("account_setup_runs").update({ applied: json({ ...before, program_id: programId, program_created: true }) }).eq("id", runId);
    }
    const ours = !designOnly; // the programme is the concierge's: rules, reward and link are its to write

    const design = designSchema.safeParse({
      background_color: d.palette.background, foreground_color: d.palette.foreground, label_color: d.palette.label, accent_color: d.palette.accent,
      stamp_icon: d.stamp.icon, logo_text: merchant.name.slice(0, 40), logo_path: assets.logoPath, strip_path: assets.stripPath, stamp_image_path: assets.stampPath, background_glow: d.glow,
    });
    if (!design.success) throw new SetupError("design");
    for (const p of [design.data.logo_path, design.data.strip_path, design.data.stamp_image_path]) if (p && !p.startsWith(`${merchant.id}/`)) throw new SetupError("asset_path");
    const { error: de } = await db.from("card_designs").upsert({ program_id: programId, merchant_id: merchant.id, ...design.data, logo_text: design.data.logo_text || null });
    if (de) throw new SetupError("design_write");
    await db.from("account_setup_runs").update({ applied: json({ ...before, program_id: programId, program_created: before.program_created || !target, program_at: now() }) }).eq("id", runId);

    if (ours) {
      const { data: rewards } = await db.from("rewards").select("id").eq("program_id", programId).eq("is_milestone", false).order("created_at").limit(1);
      const r = { name: reward.data.name, cost: reward.data.cost, is_active: true };
      const { error: re } = rewards?.[0] ? await db.from("rewards").update(r).eq("id", rewards[0].id) : await db.from("rewards").insert({ ...r, merchant_id: merchant.id, program_id: programId });
      if (re) throw new SetupError("reward_write");
    } else kept.push("reward");

    const { data: links } = await db.from("enrollment_links").select("id, code").eq("program_id", programId).eq("is_active", true).order("created_at").limit(1);
    let code = links?.[0]?.code ?? null;
    if (links?.[0]) {
      // the birthday message needs the date: asked on the concierge's own link only
      if (ours) await db.from("enrollment_links").update({ collect_birthday: true }).eq("id", links[0].id);
    } else {
      for (let i = 0; i < 3 && !code; i++) {
        const { data: link, error } = await db.from("enrollment_links").insert({ merchant_id: merchant.id, program_id: programId, name: "Comptoir", code: linkCode(), require_phone: true, collect_birthday: true }).select("code").single();
        if (link) code = link.code;
        else if (error?.code !== "23505") break;
      }
      if (!code) throw new SetupError("link_write");
    }

    // proximity: the shop's first location gets the coordinates, unless the merchant already placed it
    let locationId: string | null = null;
    let wroteLocation: Applied["location"] = null;
    if (zone?.success) {
      const row = { latitude: zone.data.latitude, longitude: zone.data.longitude, geo_radius_m: zone.data.geo_radius_m, geo_message: zone.data.geo_message || null, geo_enabled: true };
      const { data: locs } = await db.from("locations").select("id, latitude, longitude").eq("merchant_id", merchant.id).eq("is_active", true).order("created_at").limit(1);
      const current = locs?.[0];
      const placedByUs = current && before.location_id === current.id && before.location && current.latitude === before.location.lat && current.longitude === before.location.lng;
      if (current && current.latitude !== null && current.longitude !== null && !placedByUs) { kept.push("location"); locationId = current.id; }
      else if (current) {
        if ((await db.from("locations").update(row).eq("id", current.id)).error) skipped.push("location_write");
        else { locationId = current.id; wroteLocation = { lat: row.latitude, lng: row.longitude, radius_m: row.geo_radius_m }; }
      } else {
        const { data: made, error } = await db.from("locations").insert({ ...row, merchant_id: merchant.id, name: merchant.name.slice(0, 80), city: merchant.city }).select("id").single();
        if (error || !made) skipped.push("location_write");
        else { locationId = made.id; wroteLocation = { lat: row.latitude, lng: row.longitude, radius_m: row.geo_radius_m }; }
      }
    } else skipped.push(inputs.maps_url ? "location_unresolved" : "location_missing");

    // automations: written when the merchant has none of that kind, or the one this run wrote is untouched
    const reviewUrl = reviewLink.data.review_url || null;
    const automations: NonNullable<Applied["automations"]> = {};
    const saveAutomation = async (kind: "winback" | "birthday" | "review", row: { channel: "wallet"; message: string; enabled: boolean; cooldown_days: number; inactive_days?: number; delay_minutes?: number }) => {
      const { data: existing } = await db.from("automations").select("id, updated_at").eq("merchant_id", merchant.id).eq("kind", kind).maybeSingle();
      const mine = existing && before.automations?.[kind] === existing.id && run.applied_at && Date.parse(existing.updated_at) <= Date.parse(run.applied_at) + 5_000;
      if (existing && !mine) { kept.push(`automation_${kind}`); return; }
      const { data, error } = existing
        ? await db.from("automations").update(row).eq("id", existing.id).select("id").single()
        : await db.from("automations").insert({ ...row, merchant_id: merchant.id, kind }).select("id").single();
      if (error || !data) skipped.push(`automation_${kind}`);
      else automations[kind] = data.id;
    };
    await saveAutomation("winback", { channel: "wallet", message: winback.data.message, inactive_days: winback.data.inactive_days, cooldown_days: winback.data.cooldown_days, enabled: true });
    await saveAutomation("birthday", { channel: "wallet", message: birthday.data.message, cooldown_days: 300, enabled: true });
    // the review request needs the business's review link, exactly like the merchant's own Reviews page
    const finalReview = reviewGiven ? reviewUrl : merchant.review_url || reviewUrl;
    if (!finalReview) skipped.push("review_link_missing");
    await saveAutomation("review", { channel: "wallet", message: review.data.message, delay_minutes: 120, cooldown_days: review.data.cooldown_days, enabled: !!finalReview });

    // the merchant's links and logo: filled when empty, never replaced (except a review link the admin typed)
    const links2: { maps_url?: string; review_url?: string; logo_path?: string } = {};
    if (maps.success && maps.data.review_url) { if (!merchant.maps_url) links2.maps_url = maps.data.review_url; else if (merchant.maps_url !== maps.data.review_url) kept.push("maps_url"); }
    if (finalReview && finalReview !== merchant.review_url) { if (!merchant.review_url || reviewGiven) links2.review_url = finalReview; else kept.push("review_url"); }
    if (assets.logoPath && !merchant.logo_path) links2.logo_path = assets.logoPath;
    if (Object.keys(links2).length && (await db.from("merchants").update(links2).eq("id", merchant.id)).error) skipped.push("merchant_links");

    const base = await baseUrlForMerchant(merchant.id);
    const token = run.owner_token && OWNER_TOKEN.test(run.owner_token) ? run.owner_token : randomBytes(18).toString("base64url");
    const joinLink = `${base}/join/${code}`;
    const ownerLink = ownerJoinLink(base, code!, token);
    const result: Applied = {
      program_id: programId!, program_created: before.program_created || !target, program_at: now(), link_code: code!, join_link: joinLink, owner_link: ownerLink,
      location_id: locationId, location: wroteLocation ?? (kept.includes("location") ? null : before.location ?? null), automations: { ...before.automations, ...automations },
      skipped: [...new Set(skipped)], kept: [...new Set(kept)], assets: { logo: assets.logoPath, stamp: assets.stampPath, strip: assets.stripPath }, design: d, forced: !!o.force,
    };
    const { error: done } = await db.from("account_setup_runs").update({
      status: "applied", design: json(d), applied: json(result), applied_by: o.actor.id, applied_at: now(), owner_token: token, error: null, ...(loc ? { location: json(loc) } : {}),
    }).eq("id", runId).eq("status", "applying");
    if (done) throw new SetupError("run_write");
    await audit(db, merchant.id, o.actor, "account_setup.applied", runId, { program_id: programId, link_code: code, skipped: result.skipped, kept: result.kept, forced: !!o.force, design_only: designOnly, fixes: check.fixes, warnings: check.warnings });
    // issued passes (only when the admin forced an account that has some) take the new design
    if (facts.cards > 0) await refreshWalletMerchant(merchant.id).catch(() => undefined);
    return { ok: true, joinLink, ownerLink, programId: programId!, skipped: result.skipped!, kept: result.kept! };
  } catch (e) {
    const code = e instanceof SetupError ? e.message : "generic";
    const details = e instanceof SetupError ? e.details : undefined;
    await db.from("account_setup_runs").update({ status: previous, error: `apply failed: ${[code, ...(details ?? [])].join(", ")}`.slice(0, 500) }).eq("id", runId).eq("status", "applying");
    return { ok: false, error: code, details };
  }
}

/** sent = sent now · done = handled before (sent, or dismissed by a person) · draft = waits · skipped = nothing to send. */
export type DmResult = { state: "sent" | "done" | "draft" | "skipped" | "error"; reason?: string; draftId?: string };

/** Puts a conversation the concierge cannot finish by itself in Raed's queue (only one the assistant was handling). */
async function flagForRaed(db: Db, threadId: string, why: string) {
  await db.from("ig_sales_threads").update({ status: "needs_raed", handoff_reason: `${CONCIERGE_FLAG} ${why}`.slice(0, 300) }).eq("id", threadId).eq("status", "bot");
}

/**
 * The message that gives the merchant their own enrolment link, as a 'concierge' draft of their conversation (one per
 * run). `auto`: also send it now if every guard of the automatic mode allows it (assistant on, concierge on, 24 h
 * window open, caps, claim before sending, one try). Otherwise it stays a draft; with the window closed the
 * conversation is flagged for Raed. An Instagram refusal switches the concierge off and is shown on the admin page.
 */
export async function sendConciergeDm(runId: string, o: { auto: boolean }, now = Date.now()): Promise<DmResult> {
  const db = createAdminClient();
  const { data: run } = await db.from("account_setup_runs").select("id, status, thread_id, merchant_id, applied").eq("id", runId).maybeSingle();
  const applied = run ? obj<Applied>(run.applied) : null;
  if (!run || run.status !== "applied" || !applied?.owner_link || !applied.design) return { state: "skipped", reason: "not_applied" };
  if (!run.thread_id) return { state: "skipped", reason: "no_thread" };
  const { data: thread } = await db.from("ig_sales_threads").select("id, status, handoff_reason, customer_igsid, last_customer_message_at, messages").eq("id", run.thread_id).maybeSingle();
  if (!thread) return { state: "skipped", reason: "no_thread" };

  const select = "id, status, draft_text, auto_attempted_at";
  let { data: draft } = await db.from("ig_sales_drafts").select(select).eq("setup_run_id", runId).eq("kind", "concierge").maybeSingle();
  if (!draft) {
    const text = renderConciergeDm(applied.design.followup_dm, applied.owner_link);
    if (!text.ok) {
      await db.from("account_setup_runs").update({ error: `concierge message: ${text.reason}` }).eq("id", runId);
      return { state: "error", reason: text.reason };
    }
    const { data: made, error } = await db.from("ig_sales_drafts").insert({ thread_id: thread.id, kind: "concierge", setup_run_id: runId, draft_text: text.text, model: "concierge", handoff: false }).select(select).single();
    // written by a parallel run in the meantime: that one is the run's message
    draft = made ?? (error?.code === "23505" ? (await db.from("ig_sales_drafts").select(select).eq("setup_run_id", runId).eq("kind", "concierge").maybeSingle()).data : null);
    if (!draft) return { state: "error", reason: "draft_failed" };
  }
  if (draft.status !== "pending") return { state: "done", reason: draft.status, draftId: draft.id };
  if (!o.auto) return { state: "draft", draftId: draft.id };
  if (draft.auto_attempted_at) return { state: "draft", reason: "already_tried", draftId: draft.id };

  const { data: s } = await db.from("ig_sales_settings").select("enabled, concierge_auto, hourly_cap, daily_cap").eq("id", true).maybeSingle();
  const [{ count: sentHour }, { count: sentDay }] = await Promise.all([
    db.from("ig_sales_drafts").select("id", { count: "exact", head: true }).eq("auto_sent", true).gte("sent_at", new Date(now - 3_600_000).toISOString()),
    db.from("ig_sales_drafts").select("id", { count: "exact", head: true }).eq("auto_sent", true).gte("sent_at", tunisDayStart(new Date(now))),
  ]);
  const decision = conciergeDmDecision({
    enabled: !!s?.enabled, conciergeAuto: !!s?.concierge_auto, threadStatus: thread.status, handoffReason: thread.handoff_reason, lastCustomerMessageAt: thread.last_customer_message_at,
    sentHour: sentHour ?? 0, sentDay: sentDay ?? 0, hourlyCap: s?.hourly_cap ?? 0, dailyCap: s?.daily_cap ?? 0,
  }, now);
  if (!decision.send) {
    // Instagram no longer lets the app write: Raed sends it by hand from the Instagram app
    if (decision.reason === "window_closed") await flagForRaed(db, thread.id, "la carte est prête, message avec le lien à envoyer à la main (fenêtre de 24 h fermée)");
    return { state: "draft", reason: decision.reason, draftId: draft.id };
  }
  const ig = await igCreds();
  if (!ig) return { state: "draft", reason: "instagram_not_configured", draftId: draft.id };
  const body = draft.draft_text.trim();
  const at = new Date().toISOString();
  // claim: whoever flips the draft out of 'pending' first sends it; tried once, never again by the cron
  const { data: claimed } = await db.from("ig_sales_drafts").update({ status: "sent", sent_text: body, sent_at: at, auto_sent: true, auto_attempted_at: at, error: null })
    .eq("id", draft.id).eq("status", "pending").is("auto_attempted_at", null).select("id").maybeSingle();
  if (!claimed) return { state: "draft", reason: "already_handled", draftId: draft.id };
  try {
    const mid = await sendIgText(ig, thread.customer_igsid, body);
    await db.from("ig_sales_drafts").update({ sent_message_id: mid }).eq("id", draft.id);
    const back = thread.status === "needs_raed" && isConciergeFlag(thread.handoff_reason) ? { status: "bot", handoff_reason: null } : {};
    await db.from("ig_sales_threads").update({ messages: json([...messagesOf(thread.messages), { id: mid ?? `local-${draft.id}`, text: body, fromId: ig.igUserId, fromUs: true, at }]), last_message_id: mid, last_message_at: at, ...back }).eq("id", thread.id);
    await audit(db, run.merchant_id, { id: null, type: "system" }, "account_setup.dm_sent", runId, { draft_id: draft.id });
    return { state: "sent", draftId: draft.id };
  } catch (e) {
    const refused = e instanceof IgGraphError;
    const reason = refused ? e.detail : "send_failed";
    await db.from("ig_sales_drafts").update({ status: "pending", sent_text: null, sent_at: null, auto_sent: false, error: reason }).eq("id", draft.id);
    await db.from("system_logs").insert({ level: "error", source: "account-setup", message: "concierge message failed", context: { run_id: runId, draft_id: draft.id, code: refused ? e.code ?? null : null, subcode: refused ? e.subcode ?? null : null } });
    if (refused) await db.from("ig_sales_settings").update({ concierge_auto: false, last_poll_error: `concierge stopped: ${reason}`.slice(0, 500) }).eq("id", true);
    await flagForRaed(db, thread.id, "la carte est prête, le message avec le lien n'a pas pu partir");
    return { state: "error", reason, draftId: draft.id };
  }
}

export type TestPushResult = { ok: boolean; state: "sent" | "waiting" | "skipped" | "failed" | "already"; reason?: string };

/**
 * The run's one test Wallet notification, on the merchant's own card (enrolled through their owner link) once la carte
 * is in their Wallet, through the campaign sender: a one-recipient Wallet campaign with the consent and subscription
 * rules of the merchant's own campaigns. Once per run; a person may try again after a failure or a skip.
 */
export async function sendTestPush(runId: string, o: { actor: Actor; manual?: boolean }): Promise<TestPushResult> {
  const db = createAdminClient();
  const { data: run } = await db.from("account_setup_runs").select("id, merchant_id, status, applied, owner_card_id, test_push").eq("id", runId).maybeSingle();
  if (!run) return { ok: false, state: "skipped", reason: "not_found" };
  const design = obj<Applied>(run.applied).design;
  const prev = run.test_push ? obj<{ state?: string }>(run.test_push) : null;
  const retry = !!o.manual && !!prev && (prev.state === "failed" || prev.state === "skipped");
  const { data: passes } = run.owner_card_id
    ? await db.from("wallet_passes").select("installed_at").eq("card_id", run.owner_card_id).is("removed_at", null).not("installed_at", "is", null).order("installed_at").limit(1)
    : { data: null };
  const decision = testPushDecision({ status: run.status, ownerCardId: run.owner_card_id, testPush: retry ? null : run.test_push }, passes?.[0] ? { installedAt: passes[0].installed_at } : null);
  if (!decision.send) return { ok: false, state: decision.reason === "already" ? "already" : "waiting", reason: decision.reason };
  const cardId = run.owner_card_id!;
  const at = new Date().toISOString();
  // claim first: two runs of the cron (or a double click) never both send
  const claim = db.from("account_setup_runs").update({ test_push: json({ state: "sending", card_id: cardId, at }) }).eq("id", runId);
  const { data: claimed } = await (retry ? claim.eq("test_push->>state", prev!.state!) : claim.is("test_push", null)).select("id").maybeSingle();
  if (!claimed) return { ok: false, state: "already" };
  const finish = async (state: "sent" | "skipped" | "failed", reason?: string, campaignId?: string) => {
    await db.from("account_setup_runs").update({ test_push: json({ state, reason: reason ?? null, card_id: cardId, campaign_id: campaignId ?? null, at: new Date().toISOString() }) }).eq("id", runId);
    await audit(db, run.merchant_id, o.actor, "account_setup.test_push", runId, { state, reason: reason ?? null, card_id: cardId, campaign_id: campaignId ?? null });
    return { ok: state === "sent", state, reason };
  };
  if (!design?.test_notification) return finish("skipped", "no_text");
  const { data: card } = await db.from("loyalty_cards").select("id, customer_id, program_id, status, customer:customers!inner(marketing_consent, deleted_at)").eq("id", cardId).maybeSingle();
  if (!card || card.status !== "active") return finish("skipped", "card_inactive");
  if (!card.customer.marketing_consent || card.customer.deleted_at) return finish("skipped", "no_consent");
  const [{ data: merchant }, { data: sub }] = await Promise.all([
    db.from("merchants").select("status").eq("id", run.merchant_id).maybeSingle(),
    db.from("subscriptions").select("status, trial_ends_at, current_period_end").eq("merchant_id", run.merchant_id).maybeSingle(),
  ]);
  const t = Date.now();
  const entitled = merchant?.status === "active" && !!sub && ((sub.status === "trialing" && !!sub.trial_ends_at && Date.parse(sub.trial_ends_at) > t)
    || ((sub.status === "active" || sub.status === "past_due") && !!sub.current_period_end && Date.parse(sub.current_period_end) > t - 3 * 86400000));
  if (!entitled) return finish("skipped", "subscription_inactive");
  let campaignId: string | undefined;
  try {
    const { data: c, error } = await db.from("campaigns").insert({
      merchant_id: run.merchant_id, created_by: o.actor.id, name: "Notification de test VAYRO", channel: "wallet", status: "scheduled", program_id: card.program_id,
      segment: { type: "customer", customer_id: card.customer_id }, content: { body: design.test_notification }, scheduled_at: at, stats: { targeted: 1, sent: 0, failed: 0, opened: 0 },
    }).select("id").single();
    if (error || !c) return finish("failed", "campaign_write");
    campaignId = c.id;
    const { error: de } = await db.from("campaign_deliveries").insert({ merchant_id: run.merchant_id, campaign_id: c.id, customer_id: card.customer_id });
    if (de) throw new Error("delivery_write");
    const out = await processCampaign(c.id);
    const { data: delivery } = await db.from("campaign_deliveries").select("status, error").eq("campaign_id", c.id).maybeSingle();
    if (delivery?.status === "sent") return finish("sent", undefined, c.id);
    // not sent: the campaign must not wait in the merchant's list for a sender that will never pick it up
    await db.from("campaigns").update({ status: "failed" }).eq("id", c.id).in("status", ["scheduled", "sending"]);
    return finish(delivery?.status === "skipped" ? "skipped" : "failed", delivery?.error ?? (out.ok ? "not_sent" : out.error), c.id);
  } catch (e) {
    if (campaignId) await db.from("campaigns").update({ status: "failed" }).eq("id", campaignId).in("status", ["scheduled", "sending"]);
    return finish("failed", e instanceof Error ? e.message.slice(0, 100) : "error", campaignId);
  }
}

// ---- the cron: everything above without anyone clicking ----

export type ConciergeResult = { released: number; queued: number; bounced: number; applied: number; manual: number; dms: number; pushes: number };

/** An apply stopped half-way (the function was killed) goes back to where it was, so it can be tried again. */
async function releaseStuck(db: Db) {
  const { data } = await db.from("account_setup_runs").select("id, applied_at").eq("status", "applying").lt("updated_at", new Date(Date.now() - APPLY_STUCK_MS).toISOString()).limit(10);
  let n = 0;
  for (const r of data ?? []) {
    const { data: done } = await db.from("account_setup_runs").update({ status: r.applied_at ? "applied" : "designed", error: "apply interrupted, tried again" }).eq("id", r.id).eq("status", "applying").select("id").maybeSingle();
    if (done) n++;
  }
  return n;
}

/** The designer's brief of a conversation: what the prospect wrote (and our replies, for context), newest last. */
export function conversationBrief(messages: IgMessage[]) {
  return messages.map((m) => `${m.fromUs ? "VAYRO" : "CLIENT"}: ${m.text}`).join("\n").slice(-6000);
}

/** Queues a run for each conversation whose merchant registered through its personal link and sent at least one picture. */
async function autoQueue(db: Db, left: () => number): Promise<number> {
  const { data: threads } = await db.from("ig_sales_threads").select("id, merchant_id, media, messages, handoff_reason, last_customer_message_at")
    .not("merchant_id", "is", null).order("merchant_linked_at", { ascending: false }).limit(30);
  const linked = (threads ?? []).filter((t) => !!t.merchant_id);
  if (!linked.length) return 0;
  const [{ data: byThread }, { data: byMerchant }] = await Promise.all([
    db.from("account_setup_runs").select("thread_id").in("thread_id", linked.map((t) => t.id)),
    db.from("account_setup_runs").select("merchant_id").in("merchant_id", linked.map((t) => t.merchant_id!)),
  ]);
  const has = new Set<string>([...(byThread ?? []).flatMap((r) => (r.thread_id ? [r.thread_id] : [])), ...(byMerchant ?? []).map((r) => r.merchant_id)]);
  let queued = 0;
  for (const t of linked) {
    if (queued >= 2 || left() < 20_000) break;
    const pics = media(t.media);
    const decision = autoQueueDecision({ merchantId: t.merchant_id, mediaCount: pics.length, hasRun: has.has(t.id) || has.has(t.merchant_id!), handoffReason: t.handoff_reason, lastCustomerMessageAt: t.last_customer_message_at });
    if (!decision.queue) continue;
    const { data: merchant } = await db.from("merchants").select("industry").eq("id", t.merchant_id!).maybeSingle();
    if (!merchant) continue;
    // the newest picture is taken as the logo; all of them go to the designer, who may pick another one
    const files = (await Promise.all(pics.slice(-PHOTOS_MAX).map((m) => download(db, m.path).catch(() => null)))).filter((b): b is NonNullable<typeof b> => !!b);
    const logo = files[files.length - 1];
    if (!logo) continue;
    const said = messagesOf(t.messages).filter((m) => !m.fromUs).map((m) => m.text);
    const r = await queueRun({
      merchantId: t.merchant_id!, threadId: t.id, source: "auto", logoFile: logo, logoSource: pics[pics.length - 1]!.path, photos: files, userId: null,
      inputs: {
        business_type: merchant.industry ?? "", colour_hint: colourWishes(said), maps_url: mapsLinkIn(said.join("\n")) ?? "", review_url: "", tone: "",
        notes: isOnboardingHandoff(t.handoff_reason) ? (t.handoff_reason ?? "").slice(0, 300) : "", transcript: conversationBrief(messagesOf(t.messages)),
      },
    });
    if (r.ok) { queued++; has.add(t.id); has.add(t.merchant_id!); }
  }
  return queued;
}

/**
 * Checks every design the designer submitted. A design that fails the checks goes back to the designer with the
 * reasons. A valid one is applied by itself only while concierge_auto is on, for a brand-new account and without
 * anything that looks like an invented offer; else it waits for the admin.
 */
async function checkDesigned(db: Db, conciergeAuto: boolean, left: () => number) {
  const out = { bounced: 0, applied: 0, manual: 0 };
  const { data: runs } = await db.from("account_setup_runs").select(RUN_COLUMNS).eq("status", "designed").is("auto", null).order("designed_at").limit(3);
  for (const run of runs ?? []) {
    if (left() < 15_000) break;
    const note = async (state: "applied" | "manual", reason: string, error?: string) => {
      await db.from("account_setup_runs").update({ auto: json({ state, reason, at: new Date().toISOString() }), ...(error ? { error: error.slice(0, 500) } : {}) }).eq("id", run.id);
      if (state === "manual") {
        out.manual++;
        // nobody is told otherwise, and the shop is waiting for the card the assistant promised
        if (run.thread_id) await flagForRaed(db, run.thread_id, `la carte est dessinée mais attend votre validation (${reason}) : Assistant Instagram, Cartes à préparer`);
      }
    };
    const bounce = async (error: string) => {
      const { data } = await db.from("account_setup_runs").update({ status: "queued", error: error.slice(0, 500) }).eq("id", run.id).eq("status", "designed").select("id").maybeSingle();
      if (data) { out.bounced++; await audit(db, run.merchant_id, { id: null, type: "system" }, "account_setup.design_refused", run.id, { error: error.slice(0, 300) }); }
    };
    const f = await merchantFacts(db, run.merchant_id);
    if (!f.merchant) { await note("manual", "merchant_missing"); continue; }
    const check = parseDesign(run.design, { merchantName: f.merchant.name });
    if (!check.ok) { await bounce(`invalid design: ${check.errors.join(", ")}`); continue; }
    const assets = await ensureAssets(db, run, check.design).catch((): RunAssets => ({ logoPath: null, stampPath: null, stripPath: null, problems: ["assets_failed"], notes: [] }));
    if (assets.problems.length) { await bounce(`invalid images: ${assets.problems.join(", ")}`); continue; }
    if (!conciergeAuto) { await note("manual", "concierge_off"); continue; }
    // the programme the sign-up steps made, when it is the only one and of the same type: the design goes on it
    const sole = soleProgramOfType(f.merchantPrograms, check.design.card_type);
    const allowed = autoApplyAllowed({ status: f.merchant.status, customers: f.customers, cards: f.cards, merchantPrograms: sole ? 0 : f.merchantPrograms.length }, check);
    if (!allowed.ok) { await note("manual", allowed.reason); continue; }
    const r = await applyRun(run.id, { actor: { id: null, type: "system" }, ...(sole ? { programId: sole } : {}) });
    if (!r.ok) { await note("manual", "apply_failed", `auto apply failed: ${[r.error, ...(r.details ?? [])].join(", ")}`); continue; }
    await note("applied", sole ? "own_program" : "new_merchant");
    out.applied++;
  }
  return out;
}

/**
 * One concierge pass of the cron. Queueing and checking the designer's work always run (they only prepare work and
 * never touch a merchant). Applying, the merchant's message and the test notification run only while
 * `concierge_auto` is on (off by default).
 */
export async function runConcierge(deadline: number): Promise<ConciergeResult | { skipped: string }> {
  const db = createAdminClient();
  const { data: settings } = await db.from("ig_sales_settings").select("enabled, concierge_auto").eq("id", true).maybeSingle();
  if (!settings?.enabled) return { skipped: "disabled" };
  const left = () => deadline - Date.now();
  const out: ConciergeResult = { released: 0, queued: 0, bounced: 0, applied: 0, manual: 0, dms: 0, pushes: 0 };
  out.released = await releaseStuck(db).catch(() => 0);
  if (left() > 20_000) out.queued = await autoQueue(db, left).catch(() => 0);
  if (left() > 15_000) Object.assign(out, await checkDesigned(db, settings.concierge_auto, left).catch(() => ({})));
  if (!settings.concierge_auto) return out;

  // the merchant's message: for the runs the cron applied itself (after a manual apply, the admin sends it)
  // (the runs applied last, and those whose message still waits for the window to open again, for up to 14 days)
  const since = new Date(Date.now() - 14 * 86400000).toISOString();
  const [{ data: fresh }, { data: waiting }] = await Promise.all([
    db.from("account_setup_runs").select("id").eq("status", "applied").eq("auto->>state", "applied").not("thread_id", "is", null).gte("applied_at", since).order("applied_at", { ascending: false }).limit(10),
    db.from("ig_sales_drafts").select("setup_run_id").eq("kind", "concierge").eq("status", "pending").is("auto_attempted_at", null).gte("created_at", since).order("created_at").limit(50),
  ]);
  const ids = [...new Set([...(fresh ?? []).map((r) => r.id), ...(waiting ?? []).flatMap((d) => (d.setup_run_id ? [d.setup_run_id] : []))])];
  const { data: dmRuns } = ids.length
    ? await db.from("account_setup_runs").select("id").in("id", ids).eq("status", "applied").eq("auto->>state", "applied").not("thread_id", "is", null)
    : { data: [] as { id: string }[] };
  for (const run of dmRuns ?? []) {
    if (left() < 8_000) break;
    const r = await sendConciergeDm(run.id, { auto: true }).catch(() => null);
    if (r?.state === "sent") out.dms++;
  }
  // the test notification, once the owner's own card is in their Wallet (the concierge may have been stopped meanwhile)
  const { data: still } = await db.from("ig_sales_settings").select("concierge_auto").eq("id", true).maybeSingle();
  if (!still?.concierge_auto) return out;
  const { data: owners } = await db.from("account_setup_runs").select("id").eq("status", "applied").not("owner_card_id", "is", null).is("test_push", null).gte("applied_at", since).order("owner_enrolled_at", { ascending: false }).limit(10);
  for (const run of owners ?? []) {
    if (left() < 8_000) break;
    const r = await sendTestPush(run.id, { actor: { id: null, type: "system" } }).catch(() => null);
    if (r?.state === "sent") out.pushes++;
  }
  return out;
}
