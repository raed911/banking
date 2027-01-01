import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { createAdminClient } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/env.server";
import { effectiveCredentials } from "@/lib/integrations";
import { currentCampaign } from "./relevance";
import { signingMaterial } from "./apple-cert";
import { appleWwdrPem } from "./apple-wwdr";
import { pushPassUpdates } from "./apns";
import { buildPassJson, packagePass, stampStripSvg, type ApplePassContext } from "./apple-pass";
import { progressOf, progressStripSvg } from "@/lib/card-templates/styles";
import { DEFAULT_ICON_PNG_BASE64 } from "./default-icon";
import { renderMessage, reviewPageUrl } from "@/lib/campaign-message";
import { programJoinCode, referralUrl } from "@/lib/loyalty/referral";
import { passAppointment } from "@/lib/appointments/notify";
import { passInstallment } from "@/lib/installments/notify";
import { baseUrlForMerchant } from "@/lib/brand";
import { buildCouponPassJson, resolveCouponDesign, couponBadge, couponHeadline, couponsBackField, couponSubtitle, type CouponKind, type IssuedStatus } from "./coupon-pass";
import { renderCouponStrip, renderEnrollStrip } from "./coupon-image";
import { seasonBanner, seasonMessage, withSeason, type SeasonId } from "./seasons";
import { buildGiftPassJson, giftHeadline, resolveGiftDesign } from "./gift-pass";
import { giftEffectiveStatus, type GiftStatus } from "@/lib/gift-cards/format";
import { afficheOffer } from "@/lib/affiche/copy";
import { buildEnrollPassJson, enrollStripCopy } from "./enroll-pass";

const appUrl = () => process.env.NEXT_PUBLIC_APP_URL ?? "https://vayro-app.vercel.app";

export type AppleCreds = { passTypeIdentifier: string; teamId: string; certPem: string; keyPem: string };

export async function appleCredsFor(merchantId: string): Promise<AppleCreds | null> {
  const c = await effectiveCredentials("apple_wallet", merchantId);
  if (!c || c.status !== "verified") return null;
  const m = signingMaterial({ certificate: c.secrets.certificate!, privateKey: c.secrets.privateKey, password: c.secrets.password });
  return { passTypeIdentifier: c.config.passTypeIdentifier!, teamId: c.config.teamId!, ...m };
}

/** Per-pass web-service token, derived (never stored in clear): HMAC(server secret, serial). */
export function appleAuthToken(serial: string, secret = serverEnv().QR_SIGNING_SECRET) {
  return createHmac("sha256", secret).update(`apple-ws:${serial}`).digest("base64url");
}
export function checkAppleAuth(header: string | null, serial: string) {
  const given = /^ApplePass (.+)$/.exec(header ?? "")?.[1];
  if (!given) return false;
  const a = Buffer.from(given), b = Buffer.from(appleAuthToken(serial));
  return a.length === b.length && timingSafeEqual(a, b);
}
const tokenHash = (t: string) => createHash("sha256").update(t).digest("hex");

async function download(path: string | null | undefined) {
  if (!path) return null;
  const { data } = await createAdminClient().storage.from("brand-assets").download(path);
  return data ? Buffer.from(await data.arrayBuffer()) : null;
}

/** A seasonal banner bundled with the app (public/seasons, traced into the server build). */
const seasonImage = (id: SeasonId, plain: boolean) => readFile(path.join(process.cwd(), "public", seasonBanner(id, plain))).catch(() => null);

/** Latest Wallet campaign message for this customer (last 7 days), shown on the back of the pass. */
async function latestNews(customerId: string, programId: string, merchantName: string, firstName: string, reviewUrl: string) {
  const { data } = await createAdminClient().from("campaign_deliveries")
    .select("sent_at, campaign:campaigns!inner(channel, program_id, content)")
    .eq("customer_id", customerId).eq("status", "sent").eq("campaign.channel", "wallet")
    .gte("sent_at", new Date(Date.now() - 7 * 86400000).toISOString())
    .order("sent_at", { ascending: false }).limit(5);
  const hit = (data ?? []).find((d) => !d.campaign.program_id || d.campaign.program_id === programId);
  const body = (hit?.campaign.content as { body?: string } | undefined)?.body;
  return body ? renderMessage(body, { prenom: firstName, commerce: merchantName, avis: reviewUrl }) : null;
}

/** Active personal coupons of a customer, for the back of their loyalty card. */
async function activeCouponsField(customerId: string, merchantId: string, locale: string, base: string) {
  const { data } = await createAdminClient().from("issued_coupons").select("public_token, coupon:coupons!inner(name, kind, value)")
    .eq("customer_id", customerId).eq("merchant_id", merchantId).eq("status", "active").order("created_at", { ascending: false }).limit(5);
  return couponsBackField((data ?? []).map((c) => ({ headline: couponHeadline(c.coupon.kind as CouponKind, c.coupon.value, locale), name: c.coupon.name, url: `${base}/k/${c.public_token}` })), locale);
}

/** Builds the signed .pkpass for a card, from the current database state. */
export async function buildApplePass(cardId: string, creds: AppleCreds) {
  const db = createAdminClient();
  const { data: card, error: cardError } = await db.from("loyalty_cards").select("id, merchant_id, program_id, customer_id, serial, balance, public_token, status, updated_at, referral_code, customer:customers(first_name)").eq("id", cardId).maybeSingle();
  if (cardError) throw new Error(`card_query_failed: ${cardError.message}`);
  if (!card) throw new Error("card_not_found");
  // a failed read is an error (the caller may retry), never a missing merchant or program
  const [{ data: m, error: e1 }, { data: p, error: e2 }, { data: rawDesign, error: e3 }, { data: locs, error: e4 }, { data: camps, error: e5 }] = await Promise.all([
    db.from("merchants").select("id, name, locale, timezone, logo_path, maps_url, review_url").eq("id", card.merchant_id).single(),
    db.from("loyalty_programs").select("id, name, type, stamps_required, reward_title, terms, referral_enabled").eq("id", card.program_id).single(),
    db.from("card_designs").select("background_color, foreground_color, label_color, accent_color, stamp_icon, stamp_image_path, background_glow, logo_text, logo_path, strip_path, season_theme, season_starts, season_ends, season_message, progress_style, progress_colors").eq("program_id", card.program_id).maybeSingle(),
    db.from("locations").select("id, name, latitude, longitude, geo_enabled, geo_radius_m, geo_message, is_active").eq("merchant_id", card.merchant_id),
    db.from("location_campaigns").select("id, message, location_ids, program_ids, starts_at, ends_at, status").eq("merchant_id", card.merchant_id).eq("status", "active"),
  ]);
  const queryError = e1 ?? e2 ?? e3 ?? e4 ?? e5;
  if (queryError) throw new Error(`pass_query_failed: ${queryError.message}`);
  const d = withSeason(rawDesign); // seasonal colours while a theme is on
  const firstName = card.customer?.first_name ?? "";
  const base = await baseUrlForMerchant(card.merchant_id);
  const ctx: ApplePassContext = {
    appUrl: base, serviceUrl: appUrl(), passTypeIdentifier: creds.passTypeIdentifier, teamIdentifier: creds.teamId,
    merchant: { id: m!.id, name: m!.name, locale: m!.locale, maps_url: m!.maps_url, review_url: m!.review_url }, program: p!,
    design: d ? { background_color: d.background_color, foreground_color: d.foreground_color, label_color: d.label_color, logo_text: d.logo_text } : null,
    locations: locs ?? [], campaign: currentCampaign(camps ?? [], card.program_id),
  };
  const passJson = buildPassJson(ctx, {
    serial: card.serial, balance: card.balance, public_token: card.public_token, status: card.status, customerName: firstName,
    authenticationToken: appleAuthToken(card.serial), news: (await latestNews(card.customer_id, card.program_id, m!.name, firstName, reviewPageUrl(base, card.public_token))) ?? seasonMessage(d, m!.locale),
    appointment: await passAppointment(card.customer_id, m!.timezone, m!.locale),
    installment: await passInstallment(card.customer_id, card.merchant_id, m!.timezone, m!.locale),
    couponsField: await activeCouponsField(card.customer_id, card.merchant_id, m!.locale, base),
    referralUrl: p!.referral_enabled ? await programJoinCode(card.program_id).then((code) => (code ? referralUrl(code, card.referral_code, base) : null)) : null,
  });

  const bg = d?.background_color ?? "#101828";
  const files: Record<string, Buffer> = { "pass.json": Buffer.from(JSON.stringify(passJson)) };
  const logo = await download(d?.logo_path ?? m!.logo_path);
  const iconSrc = logo ?? Buffer.from(DEFAULT_ICON_PNG_BASE64, "base64");
  for (const [suffix, size] of [["", 29], ["@2x", 58], ["@3x", 87]] as const) {
    files[`icon${suffix}.png`] = await sharp(iconSrc).resize(size, size, { fit: "contain", background: bg }).flatten({ background: bg }).png().toBuffer();
  }
  if (logo) {
    for (const [suffix, w, h] of [["", 160, 50], ["@2x", 320, 100], ["@3x", 480, 150]] as const) {
      files[`logo${suffix}.png`] = await sharp(logo).resize(w, h, { fit: "inside" }).png().toBuffer();
    }
  }
  const stamps = p!.type !== "points" && !!p!.stamps_required;
  const stripImage = d?.season ? await seasonImage(d.season, stamps) : await download(d?.strip_path);
  let strip: Buffer | null = null;
  const drawing = stamps && !d?.season ? progressOf(d) : null; // a seasonal theme keeps its own banner + stamps
  if (drawing && p!.stamps_required) {
    strip = await sharp(Buffer.from(progressStripSvg(drawing.style, p!.stamps_required, card.balance, drawing.palette))).png().toBuffer();
  } else if (stamps && p!.stamps_required) {
    const bgData = stripImage ? `data:image/png;base64,${(await sharp(stripImage).resize(1125, 369, { fit: "cover" }).png().toBuffer()).toString("base64")}` : undefined;
    const stampPic = await download(d?.stamp_image_path);
    const iconImage = stampPic ? `data:image/png;base64,${(await sharp(stampPic).resize(256, 256, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()).toString("base64")}` : undefined;
    const { data: ms } = await db.from("rewards").select("cost").eq("program_id", card.program_id).eq("is_milestone", true).eq("is_active", true);
    strip = await sharp(Buffer.from(stampStripSvg({ milestones: [...(ms ?? []).map((x) => x.cost), p!.stamps_required], required: p!.stamps_required, balance: card.balance, background: bg, filled: d?.accent_color ?? d?.label_color ?? "#C6F36B", empty: d?.foreground_color ?? "#FFFFFF", icon: d?.stamp_icon ?? "coffee", iconImage, backgroundImage: bgData, glow: !!d?.background_glow }))).png().toBuffer();
  } else if (stripImage) {
    strip = await sharp(stripImage).resize(1125, 369, { fit: "cover" }).png().toBuffer();
  }
  if (strip) {
    files["strip@3x.png"] = strip;
    files["strip@2x.png"] = await sharp(strip).resize(750, 246).png().toBuffer();
    files["strip.png"] = await sharp(strip).resize(375, 123).png().toBuffer();
  }
  const pkpass = packagePass(files, { certPem: creds.certPem, keyPem: creds.keyPem }, await appleWwdrPem());
  return { pkpass, card };
}

/** Records (or refreshes) the Apple pass row for a card. */
export async function ensureApplePass(card: { id: string; merchant_id: string; serial: string }, creds: AppleCreds) {
  const db = createAdminClient();
  const { data: existing } = await db.from("wallet_passes").select("id, last_updated_at").eq("card_id", card.id).eq("platform", "apple").maybeSingle();
  if (existing) {
    await db.from("wallet_passes").update({ pass_type_identifier: creds.passTypeIdentifier, removed_at: null }).eq("id", existing.id);
    return existing;
  }
  const { data } = await db.from("wallet_passes").insert({ merchant_id: card.merchant_id, card_id: card.id, platform: "apple", serial_number: card.serial, pass_type_identifier: creds.passTypeIdentifier, auth_token_hash: tokenHash(appleAuthToken(card.serial)) }).select("id, last_updated_at").single();
  return data!;
}

/** Marks passes as changed and pushes every registered device; prunes tokens Apple reports as gone. */
export async function notifyApplePasses(passIds: string[], creds?: AppleCreds | null) {
  if (!passIds.length) return { pushed: 0 };
  const db = createAdminClient();
  const { data: passes } = await db.from("wallet_passes").select("id, merchant_id, version").in("id", passIds);
  const now = new Date().toISOString();
  for (const p of passes ?? []) await db.from("wallet_passes").update({ version: p.version + 1, last_updated_at: now }).eq("id", p.id);
  const { data: regs } = await db.from("apple_device_registrations").select("id, push_token, pass_id").in("pass_id", passIds);
  if (!regs?.length) return { pushed: 0 };
  creds ??= await appleCredsFor(passes![0]!.merchant_id);
  if (!creds) return { pushed: 0 };
  const tokens = [...new Set(regs.map((r) => r.push_token))];
  const results = await pushPassUpdates(tokens, { certPem: creds.certPem, keyPem: creds.keyPem, topic: creds.passTypeIdentifier });
  const gone = results.filter((r) => r.status === 410 || r.reason === "BadDeviceToken" || r.reason === "Unregistered").map((r) => r.token);
  if (gone.length) await db.from("apple_device_registrations").delete().in("push_token", gone);
  const failed = results.filter((r) => r.status !== 200 && !gone.includes(r.token));
  if (failed.length) await db.from("system_logs").insert({ level: "warn", source: "wallet.apple.apns", message: `${failed.length} push(es) failed`, context: { sample: failed.slice(0, 3).map((f) => ({ status: f.status, reason: f.reason })) } });
  await db.from("wallet_passes").update({ last_pushed_at: now }).in("id", passIds);
  return { pushed: results.filter((r) => r.status === 200).length };
}

export async function refreshAppleCardIfIssued(cardId: string) {
  const { data } = await createAdminClient().from("wallet_passes").select("id").eq("card_id", cardId).eq("platform", "apple").is("removed_at", null).maybeSingle();
  if (data) await notifyApplePasses([data.id]);
}

export async function refreshAppleMerchant(merchantId: string) {
  const creds = await appleCredsFor(merchantId);
  if (!creds) return { skipped: "apple_not_configured" };
  const { data } = await createAdminClient().from("wallet_passes").select("id").eq("merchant_id", merchantId).eq("platform", "apple").is("removed_at", null).limit(5000);
  return notifyApplePasses((data ?? []).map((p) => p.id), creds);
}

// ───────────── Coupons (style "coupon": Apple draws the perforated ticket edge) ─────────────

export async function loadIssuedCoupon(issuedId: string) {
  const db = createAdminClient();
  const { data: ic } = await db.from("issued_coupons")
    .select("id, merchant_id, card_id, serial, public_token, status, expires_at, reminded_at, created_at, customer:customers(first_name), coupon:coupons!inner(id, name, code, kind, value, description, terms, min_purchase_millimes, background_color, foreground_color, label_color, accent_color, logo_text, logo_path, strip_path), card:loyalty_cards(program_id)")
    .eq("id", issuedId).single();
  if (!ic) throw new Error("coupon_not_found");
  const programId = ic.card?.program_id ?? null;
  const [{ data: m }, { data: d }, { data: locs }] = await Promise.all([
    db.from("merchants").select("id, name, locale, logo_path, maps_url, review_url").eq("id", ic.merchant_id).single(),
    programId ? db.from("card_designs").select("background_color, foreground_color, label_color, accent_color, logo_text, logo_path").eq("program_id", programId).maybeSingle() : Promise.resolve({ data: null }),
    db.from("locations").select("id, name, latitude, longitude, geo_enabled, geo_radius_m, geo_message, is_active").eq("merchant_id", ic.merchant_id),
  ]);
  return { ic: { ...ic, status: ic.status as IssuedStatus, coupon: { ...ic.coupon, kind: ic.coupon.kind as CouponKind } }, merchant: m!, design: resolveCouponDesign(ic.coupon, d, m!), locations: locs ?? [], base: await baseUrlForMerchant(ic.merchant_id) };
}

export async function couponStripPng(x: Awaited<ReturnType<typeof loadIssuedCoupon>>, withBadge: boolean, height = 432) {
  const { ic, merchant: m, design: d } = x;
  const fresh = ic.status === "active" && Date.now() - +new Date(ic.created_at) < 3 * 86400000;
  const photo = await download(d.strip_path);
  return renderCouponStrip({
    headline: couponHeadline(ic.coupon.kind, ic.coupon.value, m.locale), subtitle: couponSubtitle(m.locale),
    badge: withBadge && fresh ? couponBadge(m.locale) : null,
    background: d.background_color, foreground: d.foreground_color, accent: d.accent_color, height,
    backgroundImage: photo ? `data:image/jpeg;base64,${(await sharp(photo).resize(1125, height, { fit: "cover" }).jpeg({ quality: 82 }).toBuffer()).toString("base64")}` : null,
  });
}

export async function buildAppleCouponPass(issuedId: string, creds: AppleCreds) {
  const x = await loadIssuedCoupon(issuedId);
  const { ic, merchant: m, design: d } = x;
  const passJson = buildCouponPassJson(
    { appUrl: x.base, serviceUrl: appUrl(), passTypeIdentifier: creds.passTypeIdentifier, teamIdentifier: creds.teamId, merchant: m, design: d, locations: x.locations },
    { serial: ic.serial, public_token: ic.public_token, status: ic.status, expires_at: ic.expires_at, reminded_at: ic.reminded_at, authenticationToken: appleAuthToken(ic.serial), customerName: ic.customer?.first_name ?? "", coupon: ic.coupon },
  );
  const bg = d.background_color;
  const files: Record<string, Buffer> = { "pass.json": Buffer.from(JSON.stringify(passJson)) };
  const logo = await download(d.logo_path);
  const iconSrc = logo ?? Buffer.from(DEFAULT_ICON_PNG_BASE64, "base64");
  for (const [suffix, size] of [["", 29], ["@2x", 58], ["@3x", 87]] as const) {
    files[`icon${suffix}.png`] = await sharp(iconSrc).resize(size, size, { fit: "contain", background: bg }).flatten({ background: bg }).png().toBuffer();
  }
  if (logo) {
    for (const [suffix, w, h] of [["", 160, 50], ["@2x", 320, 100], ["@3x", 480, 150]] as const) {
      files[`logo${suffix}.png`] = await sharp(logo).resize(w, h, { fit: "inside" }).png().toBuffer();
    }
  }
  const strip = await couponStripPng(x, true);
  files["strip@3x.png"] = strip;
  files["strip@2x.png"] = await sharp(strip).resize(750, 288).png().toBuffer();
  files["strip.png"] = await sharp(strip).resize(375, 144).png().toBuffer();
  return { pkpass: packagePass(files, { certPem: creds.certPem, keyPem: creds.keyPem }, await appleWwdrPem()), ic };
}

export async function ensureAppleCouponPass(ic: { id: string; merchant_id: string; serial: string }, creds: AppleCreds) {
  const db = createAdminClient();
  const { data: existing } = await db.from("wallet_passes").select("id").eq("issued_coupon_id", ic.id).eq("platform", "apple").maybeSingle();
  if (existing) { await db.from("wallet_passes").update({ pass_type_identifier: creds.passTypeIdentifier, removed_at: null }).eq("id", existing.id); return existing; }
  const { data } = await db.from("wallet_passes").insert({ merchant_id: ic.merchant_id, issued_coupon_id: ic.id, platform: "apple", serial_number: ic.serial, pass_type_identifier: creds.passTypeIdentifier, auth_token_hash: tokenHash(appleAuthToken(ic.serial)) }).select("id").single();
  return data!;
}

export async function refreshAppleCouponIfIssued(issuedId: string) {
  const { data } = await createAdminClient().from("wallet_passes").select("id").eq("issued_coupon_id", issuedId).eq("platform", "apple").is("removed_at", null).maybeSingle();
  if (data) await notifyApplePasses([data.id]);
}

// ───────────── Gift cards (style "coupon": a gift voucher, used once with the holder's phone) ─────────────

export async function loadGiftCard(giftId: string) {
  const db = createAdminClient();
  const { data: g, error } = await db.from("gift_cards")
    .select("id, merchant_id, serial, public_token, status, expires_at, title, amount_millimes, message, sender_name, holder_name, holder_phone, created_at")
    .eq("id", giftId).maybeSingle();
  if (error) throw new Error(`gift_query_failed: ${error.message}`);
  if (!g) throw new Error("gift_not_found");
  const [{ data: m, error: e1 }, { data: prog }, { data: locs }] = await Promise.all([
    db.from("merchants").select("id, name, locale, logo_path, maps_url, brand_color").eq("id", g.merchant_id).single(),
    db.from("loyalty_programs").select("id").eq("merchant_id", g.merchant_id).eq("status", "active").order("created_at").limit(1).maybeSingle(),
    db.from("locations").select("id, name, latitude, longitude, geo_enabled, geo_radius_m, geo_message, is_active").eq("merchant_id", g.merchant_id),
  ]);
  if (e1 || !m) throw new Error(`gift_merchant_query_failed: ${e1?.message ?? "missing"}`);
  // the gift looks like the business's loyalty card (colours, logo, photo) when it has one
  const { data: d } = prog ? await db.from("card_designs").select("background_color, foreground_color, label_color, accent_color, logo_text, logo_path, strip_path").eq("program_id", prog.id).maybeSingle() : { data: null };
  return { g: { ...g, status: giftEffectiveStatus(g) as GiftStatus }, merchant: m, design: resolveGiftDesign(d, m), locations: locs ?? [], base: await baseUrlForMerchant(g.merchant_id) };
}

export async function giftStripPng(x: Awaited<ReturnType<typeof loadGiftCard>>, height = 432) {
  const { g, merchant: m, design: d } = x;
  const photo = await download(d.strip_path);
  const label = m.locale === "en" ? "Gift card" : "Carte cadeau"; // the strip is drawn with Latin fonts only
  return renderCouponStrip({
    headline: giftHeadline(g.amount_millimes, m.locale), subtitle: g.amount_millimes ? label : g.title, badge: null,
    background: d.background_color, foreground: d.foreground_color, accent: d.accent_color, height,
    backgroundImage: photo ? `data:image/jpeg;base64,${(await sharp(photo).resize(1125, height, { fit: "cover" }).jpeg({ quality: 82 }).toBuffer()).toString("base64")}` : null,
  });
}

export async function buildAppleGiftPass(giftId: string, creds: AppleCreds) {
  const x = await loadGiftCard(giftId);
  const { g, merchant: m, design: d } = x;
  const passJson = buildGiftPassJson(
    { appUrl: x.base, serviceUrl: appUrl(), passTypeIdentifier: creds.passTypeIdentifier, teamIdentifier: creds.teamId, merchant: m, design: d, locations: x.locations },
    { ...g, authenticationToken: appleAuthToken(g.serial) },
  );
  const bg = d.background_color;
  const files: Record<string, Buffer> = { "pass.json": Buffer.from(JSON.stringify(passJson)) };
  const logo = await download(d.logo_path);
  const iconSrc = logo ?? Buffer.from(DEFAULT_ICON_PNG_BASE64, "base64");
  for (const [suffix, size] of [["", 29], ["@2x", 58], ["@3x", 87]] as const) {
    files[`icon${suffix}.png`] = await sharp(iconSrc).resize(size, size, { fit: "contain", background: bg }).flatten({ background: bg }).png().toBuffer();
  }
  if (logo) {
    for (const [suffix, w, h] of [["", 160, 50], ["@2x", 320, 100], ["@3x", 480, 150]] as const) {
      files[`logo${suffix}.png`] = await sharp(logo).resize(w, h, { fit: "inside" }).png().toBuffer();
    }
  }
  const strip = await giftStripPng(x);
  files["strip@3x.png"] = strip;
  files["strip@2x.png"] = await sharp(strip).resize(750, 288).png().toBuffer();
  files["strip.png"] = await sharp(strip).resize(375, 144).png().toBuffer();
  return { pkpass: packagePass(files, { certPem: creds.certPem, keyPem: creds.keyPem }, await appleWwdrPem()), g };
}

export async function ensureAppleGiftPass(g: { id: string; merchant_id: string; serial: string }, creds: AppleCreds) {
  const db = createAdminClient();
  const { data: existing } = await db.from("wallet_passes").select("id").eq("gift_card_id", g.id).eq("platform", "apple").maybeSingle();
  if (existing) { await db.from("wallet_passes").update({ pass_type_identifier: creds.passTypeIdentifier, removed_at: null }).eq("id", existing.id); return existing; }
  const { data } = await db.from("wallet_passes").insert({ merchant_id: g.merchant_id, gift_card_id: g.id, platform: "apple", serial_number: g.serial, pass_type_identifier: creds.passTypeIdentifier, auth_token_hash: tokenHash(appleAuthToken(g.serial)) }).select("id").single();
  return data!;
}

export async function refreshAppleGiftIfIssued(giftId: string) {
  const { data } = await createAdminClient().from("wallet_passes").select("id").eq("gift_card_id", giftId).eq("platform", "apple").is("removed_at", null).maybeSingle();
  if (data) await notifyApplePasses([data.id]);
}

// ───────────── The merchant's own enrolment pass (the programme's card without stamps; its QR is the enrolment link) ─────────────

/** An enrolment link that works right now, with what its pass shows. Null when the link, its programme or the business is off. */
export async function loadEnrollLink(code: string) {
  if (!/^[a-z0-9]{6,16}$/.test(code)) return null;
  const db = createAdminClient();
  const { data: link, error } = await db.from("enrollment_links")
    .select("id, code, name, is_active, expires_at, merchant_id, program:loyalty_programs(id, name, type, status, stamps_required, reward_title), merchant:merchants(id, name, slug, locale, status, logo_path)")
    .eq("code", code).maybeSingle();
  if (error) throw new Error(`enroll_link_query_failed: ${error.message}`);
  if (!link || !link.is_active || !link.program || !link.merchant || link.program.status !== "active" || link.merchant.status !== "active") return null;
  if (link.expires_at && new Date(link.expires_at) < new Date()) return null;
  // the card's own colours, not a seasonal theme: this pass is built once and would keep the season for good
  const [{ data: design, error: e1 }, { data: rewards, error: e2 }, base] = await Promise.all([
    db.from("card_designs").select("background_color, foreground_color, label_color, accent_color, logo_text, logo_path, strip_path").eq("program_id", link.program.id).maybeSingle(),
    db.from("rewards").select("name, cost, is_active").eq("program_id", link.program.id),
    baseUrlForMerchant(link.merchant_id),
  ]);
  if (e1 ?? e2) throw new Error(`enroll_pass_query_failed: ${(e1 ?? e2)!.message}`);
  return {
    link: { id: link.id, code: link.code, name: link.name, joinUrl: `${base}/join/${link.code}` },
    merchant: link.merchant, program: link.program, design, base,
    offer: afficheOffer({ type: link.program.type, stampsRequired: link.program.stamps_required, rewardTitle: link.program.reward_title, rewards: rewards ?? [] }),
  };
}
export type EnrollPassData = NonNullable<Awaited<ReturnType<typeof loadEnrollLink>>>;

export async function enrollStripPng(x: EnrollPassData, height = 369) {
  const d = x.design;
  const photo = await download(d?.strip_path);
  return renderEnrollStrip({
    ...enrollStripCopy(x.merchant.locale), height,
    background: d?.background_color ?? "#101828", foreground: d?.foreground_color ?? "#FFFFFF", accent: d?.accent_color ?? d?.label_color ?? "#C6F36B",
    backgroundImage: photo ? `data:image/jpeg;base64,${(await sharp(photo).resize(1125, height, { fit: "cover" }).jpeg({ quality: 82 }).toBuffer()).toString("base64")}` : null,
  });
}

/** The signed .pkpass. Nothing is recorded: the pass is not a customer's card and never asks for updates. */
export async function buildAppleEnrollPass(x: EnrollPassData, creds: AppleCreds) {
  const d = x.design;
  const passJson = buildEnrollPassJson({ passTypeIdentifier: creds.passTypeIdentifier, teamIdentifier: creds.teamId, merchant: x.merchant, program: x.program, design: d, offer: x.offer }, x.link);
  const bg = d?.background_color ?? "#101828";
  const files: Record<string, Buffer> = { "pass.json": Buffer.from(JSON.stringify(passJson)) };
  const logo = await download(d?.logo_path ?? x.merchant.logo_path);
  const iconSrc = logo ?? Buffer.from(DEFAULT_ICON_PNG_BASE64, "base64");
  for (const [suffix, size] of [["", 29], ["@2x", 58], ["@3x", 87]] as const) {
    files[`icon${suffix}.png`] = await sharp(iconSrc).resize(size, size, { fit: "contain", background: bg }).flatten({ background: bg }).png().toBuffer();
  }
  if (logo) {
    for (const [suffix, w, h] of [["", 160, 50], ["@2x", 320, 100], ["@3x", 480, 150]] as const) {
      files[`logo${suffix}.png`] = await sharp(logo).resize(w, h, { fit: "inside" }).png().toBuffer();
    }
  }
  const strip = await enrollStripPng(x);
  files["strip@3x.png"] = strip;
  files["strip@2x.png"] = await sharp(strip).resize(750, 246).png().toBuffer();
  files["strip.png"] = await sharp(strip).resize(375, 123).png().toBuffer();
  return packagePass(files, { certPem: creds.certPem, keyPem: creds.keyPem }, await appleWwdrPem());
}
