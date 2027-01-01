import { isProgressStyle } from "@/lib/card-templates/styles";
import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { effectiveCredentials } from "@/lib/integrations";
import { currentCampaign } from "./relevance";
import { addObjectMessage, googleIds, upsert, type GoogleCreds } from "./google";
import { buildOfferClass, buildOfferObject } from "./coupon-pass";
import { loadGiftCard, loadIssuedCoupon, type EnrollPassData } from "./apple-sync";
import { buildEnrollObject, enrollImageVersion, enrollObjectId } from "./enroll-pass";
import { buildGiftOfferClass, buildGiftOfferObject, giftOfferIds } from "./gift-pass";
import { baseUrlForMerchant } from "@/lib/brand";
import { buildEnrollClass, buildLoyaltyClass, buildLoyaltyObject, type PassContext } from "./google-pass";
import { programJoinCode, referralUrl } from "@/lib/loyalty/referral";
import { seasonBanner, withSeason } from "./seasons";


export async function googleCredsFor(merchantId: string): Promise<GoogleCreds | null> {
  const c = await effectiveCredentials("google_wallet", merchantId);
  if (!c || c.status !== "verified") return null;
  return { issuerId: c.config.issuerId!, serviceAccountEmail: c.config.serviceAccountEmail!, privateKey: c.secrets.privateKey! };
}

async function context(merchantId: string, programId: string): Promise<PassContext & { slug: string }> {
  const db = createAdminClient();
  const [{ data: m }, { data: p }, { data: d }, { data: locs }, { data: camps }] = await Promise.all([
    db.from("merchants").select("id, name, locale, slug, maps_url, review_url, logo_path").eq("id", merchantId).single(),
    db.from("loyalty_programs").select("id, name, type, stamps_required, reward_title, terms, referral_enabled").eq("id", programId).single(),
    db.from("card_designs").select("background_color, strip_path, logo_text, logo_path, season_theme, season_starts, season_ends, progress_style").eq("program_id", programId).maybeSingle(),
    db.from("locations").select("id, name, latitude, longitude, geo_enabled, geo_radius_m, geo_message, is_active").eq("merchant_id", merchantId),
    db.from("location_campaigns").select("id, message, location_ids, program_ids, starts_at, ends_at, status").eq("merchant_id", merchantId).eq("status", "active"),
  ]);
  const base = await baseUrlForMerchant(merchantId);
  const s = withSeason(d); // seasonal colour + banner while a theme is on
  const design = s ? { background_color: s.background_color, strip_path: s.strip_path, logo_text: s.logo_text, logo_path: s.logo_path, hero_url: s.season ? `${base}${seasonBanner(s.season)}` : null, progress: !s.season && isProgressStyle(d?.progress_style) } : null;
  return { appUrl: base, merchant: { id: m!.id, name: m!.name, locale: m!.locale, maps_url: m!.maps_url, review_url: m!.review_url, logo_path: m!.logo_path }, slug: m!.slug, program: p!, design, locations: locs ?? [], campaign: currentCampaign(camps ?? [], programId) };
}

/** Creates/updates the class and the card's object, records the pass. Returns the object id. */
export async function syncGoogleCard(cardId: string, creds?: GoogleCreds | null) {
  const db = createAdminClient();
  const { data: card } = await db.from("loyalty_cards").select("id, merchant_id, program_id, serial, balance, public_token, status, referral_code, customer:customers(first_name)").eq("id", cardId).single();
  if (!card) throw new Error("card_not_found");
  creds ??= await googleCredsFor(card.merchant_id);
  if (!creds) throw new Error("google_not_configured");
  const ctx = await context(card.merchant_id, card.program_id);
  const { classId, objectId } = googleIds(creds.issuerId, ctx.slug, card.program_id, card.serial);
  await upsert(creds, "loyaltyClass", classId, buildLoyaltyClass(classId, ctx));
  await upsert(creds, "loyaltyObject", objectId!, buildLoyaltyObject(objectId!, classId, ctx, { serial: card.serial, balance: card.balance, public_token: card.public_token, status: card.status, customerName: card.customer?.first_name ?? "",
    referralUrl: ctx.program.referral_enabled ? await programJoinCode(card.program_id).then((c) => (c ? referralUrl(c, card.referral_code, ctx.appUrl) : null)) : null }));
  const { data: existing } = await db.from("wallet_passes").select("id, version").eq("card_id", card.id).eq("platform", "google").maybeSingle();
  if (existing) await db.from("wallet_passes").update({ version: existing.version + 1, last_updated_at: new Date().toISOString(), removed_at: null }).eq("id", existing.id);
  else await db.from("wallet_passes").insert({ merchant_id: card.merchant_id, card_id: card.id, platform: "google", serial_number: objectId!, google_object_id: objectId!, google_class_id: classId });
  return { objectId: objectId!, creds };
}

/** Pushes current state to every Google pass of a card (no-op if the card has none). */
export async function refreshGoogleCardIfIssued(cardId: string) {
  const db = createAdminClient();
  const { data } = await db.from("wallet_passes").select("id").eq("card_id", cardId).eq("platform", "google").is("removed_at", null).maybeSingle();
  if (data) await syncGoogleCard(cardId);
}

/** Re-publishes classes and objects for a merchant (geofence/campaign/design changes). */
export async function refreshGoogleMerchant(merchantId: string) {
  const creds = await googleCredsFor(merchantId);
  if (!creds) return { skipped: "google_not_configured" };
  const db = createAdminClient();
  const { data: passes } = await db.from("wallet_passes").select("card_id").eq("merchant_id", merchantId).eq("platform", "google").is("removed_at", null).not("card_id", "is", null).limit(2000);
  let updated = 0;
  for (const p of passes ?? []) { await syncGoogleCard(p.card_id!, creds); updated++; }
  return { updated };
}

// ───────────── Coupons (Google "Offer") ─────────────

export const offerIds = (issuerId: string, couponId: string, serial: string) => ({
  classId: `${issuerId}.vayro_offer_${couponId.replace(/-/g, "")}`,
  objectId: `${issuerId}.vayro_coupon_${serial}`,
});

/** Creates/updates the offer class (one per coupon) and this customer's offer object. */
export async function syncGoogleCoupon(issuedId: string, creds?: GoogleCreds | null) {
  const x = await loadIssuedCoupon(issuedId);
  const { ic, merchant: m, design: d } = x;
  creds ??= await googleCredsFor(ic.merchant_id);
  if (!creds) throw new Error("google_not_configured");
  const { classId, objectId } = offerIds(creds.issuerId, ic.coupon.id, ic.serial);
  await upsert(creds, "offerClass", classId, buildOfferClass(classId, { appUrl: x.base, merchantId: m.id, merchantName: d.logo_text, locale: m.locale, background: d.background_color, logoUrl: d.logo_path ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/brand-assets/${d.logo_path}` : null, heroUrl: `${x.base}/api/wallet/coupon-image/${ic.public_token}` }, ic.coupon));
  await upsert(creds, "offerObject", objectId, buildOfferObject(objectId, classId, { serial: ic.serial, public_token: ic.public_token, status: ic.status, expires_at: ic.expires_at, customerName: ic.customer?.first_name ?? "" }, x.base, m.locale));
  const db = createAdminClient();
  const { data: existing } = await db.from("wallet_passes").select("id, version").eq("issued_coupon_id", ic.id).eq("platform", "google").maybeSingle();
  if (existing) await db.from("wallet_passes").update({ version: existing.version + 1, last_updated_at: new Date().toISOString(), removed_at: null }).eq("id", existing.id);
  else await db.from("wallet_passes").insert({ merchant_id: ic.merchant_id, issued_coupon_id: ic.id, platform: "google", serial_number: objectId, google_object_id: objectId, google_class_id: classId });
  return { objectId, creds, ic, locale: m.locale };
}

export async function refreshGoogleCouponIfIssued(issuedId: string, remind = false) {
  const { data } = await createAdminClient().from("wallet_passes").select("id").eq("issued_coupon_id", issuedId).eq("platform", "google").is("removed_at", null).maybeSingle();
  if (!data) return;
  const { objectId, creds, ic, locale } = await syncGoogleCoupon(issuedId);
  if (remind && ic.status === "active") {
    const l = locale === "ar" ? "ar" : locale === "en" ? "en" : "fr";
    const now = new Date();
    await addObjectMessage(creds, objectId, {
      id: `remind_${ic.serial}`, header: l === "ar" ? "كوبونك ينتهي قريبًا ⏰" : l === "en" ? "Your coupon expires soon ⏰" : "Votre coupon expire bientôt ⏰",
      body: ic.coupon.name, notify: true, start: now, end: ic.expires_at ? new Date(ic.expires_at) : new Date(+now + 86400000),
    }, "offerObject");
  }
}

/** Tells a customer with a Google loyalty card that a coupon is waiting (notification + link on the card). */
export async function announceCouponOnGoogleCard(cardId: string, issued: { serial: string; title: string; body: string }) {
  const db = createAdminClient();
  const { data: pass } = await db.from("wallet_passes").select("google_object_id, merchant_id").eq("card_id", cardId).eq("platform", "google").is("removed_at", null).maybeSingle();
  if (!pass?.google_object_id) return;
  const creds = await googleCredsFor(pass.merchant_id);
  if (!creds) return;
  const now = new Date();
  await addObjectMessage(creds, pass.google_object_id, { id: `coupon_${issued.serial}`, header: issued.title, body: issued.body, notify: true, start: now, end: new Date(+now + 30 * 86400000) });
}

// ───────────── Gift cards (Google "Offer", one class per gift card) ─────────────

/** Creates/updates the gift card's offer class and object, records the pass. */
export async function syncGoogleGift(giftId: string, creds?: GoogleCreds | null) {
  const x = await loadGiftCard(giftId);
  const { g, merchant: m, design: d } = x;
  creds ??= await googleCredsFor(g.merchant_id);
  if (!creds) throw new Error("google_not_configured");
  const { classId, objectId } = giftOfferIds(creds.issuerId, g.serial);
  const logoUrl = d.logo_path ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/brand-assets/${d.logo_path}` : `${x.base}/api/brand/logo/${m.id}`;
  await upsert(creds, "offerClass", classId, buildGiftOfferClass(classId, { merchantName: d.logo_text, locale: m.locale, background: d.background_color, heroUrl: `${x.base}/api/wallet/gift-image/${g.serial}`, logoUrl }, g));
  await upsert(creds, "offerObject", objectId, buildGiftOfferObject(objectId, classId, g, x.base, m.locale));
  const db = createAdminClient();
  const { data: existing } = await db.from("wallet_passes").select("id, version").eq("gift_card_id", g.id).eq("platform", "google").maybeSingle();
  if (existing) await db.from("wallet_passes").update({ version: existing.version + 1, last_updated_at: new Date().toISOString(), removed_at: null }).eq("id", existing.id);
  else await db.from("wallet_passes").insert({ merchant_id: g.merchant_id, gift_card_id: g.id, platform: "google", serial_number: objectId, google_object_id: objectId, google_class_id: classId });
  return { objectId, creds };
}

export async function refreshGoogleGiftIfIssued(giftId: string) {
  const { data } = await createAdminClient().from("wallet_passes").select("id").eq("gift_card_id", giftId).eq("platform", "google").is("removed_at", null).maybeSingle();
  if (data) await syncGoogleGift(giftId);
}

// ───────────── The merchant's own enrolment pass (its QR is the enrolment link; a class of its own, several holders) ─────────────

/**
 * Publishes the pass's own class (several holders: the owner and the staff), then the enrolment object, one per link.
 * Publishing again updates the pass on every phone that already holds it. Nothing is recorded in wallet_passes.
 */
export async function syncGoogleEnrollPass(x: EnrollPassData, creds?: GoogleCreds | null) {
  creds ??= await googleCredsFor(x.merchant.id);
  if (!creds) throw new Error("google_not_configured");
  const d = x.design;
  // the card's own colours and logo (no seasonal theme, like the Apple pass)
  const ctx: PassContext = {
    appUrl: x.base,
    merchant: { id: x.merchant.id, name: x.merchant.name, locale: x.merchant.locale, logo_path: x.merchant.logo_path },
    program: { id: x.program.id, name: x.program.name, type: x.program.type, stamps_required: x.program.stamps_required, reward_title: x.program.reward_title, terms: null },
    design: d ? { background_color: d.background_color, strip_path: null, logo_text: d.logo_text, logo_path: d.logo_path } : null,
    locations: [], campaign: null,
  };
  const classId = `${googleIds(creds.issuerId, x.merchant.slug, x.program.id).classId}_enroll`;
  const objectId = enrollObjectId(creds.issuerId, x.link.code);
  await upsert(creds, "loyaltyClass", classId, buildEnrollClass(classId, ctx));
  await upsert(creds, "loyaltyObject", objectId, buildEnrollObject(objectId, classId, { appUrl: x.base, locale: x.merchant.locale, type: x.program.type, offer: x.offer, imageVersion: enrollImageVersion(x.design, x.merchant.locale) }, x.link));
  return { objectId, creds };
}
