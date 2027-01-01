import "server-only";
import { googleRelevance, type ActiveLocationCampaign, type GeoLocation } from "./relevance";

/** Pure builders for Google Wallet LoyaltyClass / LoyaltyObject resources (no network). */
export type PassContext = {
  appUrl: string;
  merchant: { id: string; name: string; locale: string; maps_url?: string | null; review_url?: string | null; logo_path?: string | null };
  program: { id: string; name: string; type: "stamps" | "points" | "visits"; stamps_required: number | null; reward_title: string | null; terms: string | null; referral_enabled?: boolean };
  design: { background_color: string; strip_path: string | null; logo_text: string | null; logo_path?: string | null; hero_url?: string | null; progress?: boolean } | null;
  locations: GeoLocation[];
  campaign: ActiveLocationCampaign | null;
};

const UNITS = { stamps: { fr: "Tampons", ar: "أختام", en: "Stamps" }, points: { fr: "Points", ar: "نقاط", en: "Points" }, visits: { fr: "Passages", ar: "زيارات", en: "Visits" } } as const;
const lang = (l: string) => (l === "ar" || l === "en" ? l : "fr") as "fr" | "ar" | "en";

export function buildLoyaltyClass(classId: string, ctx: PassContext) {
  const L = lang(ctx.merchant.locale);
  const strip = ctx.design?.hero_url ? ctx.design.hero_url : ctx.design?.strip_path ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/brand-assets/${ctx.design.strip_path}` : null;
  // The card's own logo first, then the merchant's, as on the iPhone pass and the web card. Google caches pass
  // images by URL: an uploaded logo is referenced by its own per-upload URL, so a new logo is fetched again;
  // without one, the route draws the monogram.
  const logoPath = ctx.design?.logo_path || ctx.merchant.logo_path;
  const logo = logoPath ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/brand-assets/${logoPath}` : `${ctx.appUrl}/api/brand/logo/${ctx.merchant.id}`;
  return {
    id: classId,
    issuerName: (ctx.design?.logo_text || ctx.merchant.name).slice(0, 40),
    programName: ctx.program.name.slice(0, 40),
    programLogo: { sourceUri: { uri: logo }, contentDescription: { defaultValue: { language: L, value: ctx.merchant.name } } },
    hexBackgroundColor: ctx.design?.background_color ?? "#101828",
    ...(strip ? { heroImage: { sourceUri: { uri: strip } } } : {}),
    countryCode: "TN",
    reviewStatus: "UNDER_REVIEW",
    multipleDevicesAndHoldersAllowedStatus: "ONE_USER_ALL_DEVICES",
    ...(ctx.program.terms ? { textModulesData: [{ id: "terms", header: L === "ar" ? "الشروط" : L === "en" ? "Terms" : "Conditions", body: ctx.program.terms.slice(0, 500) }] } : {}),
    ...googleRelevance(ctx.locations, { campaign: ctx.campaign, campaignHeader: ctx.merchant.name }),
  };
}

/**
 * The class of the merchant's own enrolment pass (lib/wallet/enroll-pass). A customer's card belongs to one person, and the
 * programme's class says so; this pass is for the owner and the staff, so it lives in a class several people may hold:
 * the card's look, and nothing about places, campaigns or terms (those speak to customers).
 */
export function buildEnrollClass(classId: string, ctx: PassContext) {
  const base = buildLoyaltyClass(classId, { ...ctx, program: { ...ctx.program, terms: null }, design: ctx.design ? { ...ctx.design, strip_path: null, hero_url: null } : null, locations: [], campaign: null });
  return { ...base, multipleDevicesAndHoldersAllowedStatus: "MULTIPLE_HOLDERS" };
}

export function buildLoyaltyObject(objectId: string, classId: string, ctx: PassContext, card: { serial: string; balance: number; public_token: string; status: string; customerName: string; referralUrl?: string | null }) {
  const L = lang(ctx.merchant.locale);
  const p = ctx.program;
  const progress = p.type !== "points" && p.stamps_required ? `${Math.min(card.balance, p.stamps_required)} / ${p.stamps_required}` : String(card.balance);
  const rel = googleRelevance(ctx.locations, { campaign: ctx.campaign, campaignHeader: ctx.merchant.name, prenom: card.customerName });
  return {
    id: objectId,
    classId,
    state: card.status === "active" ? "ACTIVE" : "INACTIVE",
    accountId: card.serial,
    accountName: card.customerName.slice(0, 40),
    loyaltyPoints: { label: UNITS[p.type][L], balance: { string: progress } },
    barcode: { type: "QR_CODE", value: `VYS.${card.serial}`, alternateText: card.serial },
    // a progress drawing is per card: its banner lives on the object, at a URL that changes with the balance (Google caches by URL)
    ...(ctx.design?.progress && p.type !== "points" && p.stamps_required ? { heroImage: { sourceUri: { uri: `${ctx.appUrl}/api/card-art/${p.id}/${Math.min(Math.max(card.balance, 0), p.stamps_required)}` } } } : {}),
    ...(p.reward_title ? { secondaryLoyaltyPoints: { label: L === "ar" ? "المكافأة" : L === "en" ? "Reward" : "Récompense", balance: { string: p.reward_title.slice(0, 30) } } } : {}),
    linksModuleData: { uris: [
      { id: "card", uri: `${ctx.appUrl}/c/${card.public_token}`, description: L === "ar" ? "بطاقتي" : L === "en" ? "My card" : "Ma carte" },
      ...(ctx.merchant.review_url ? [{ id: "review", uri: ctx.merchant.review_url, description: L === "ar" ? "اترك تقييمًا ⭐" : L === "en" ? "Write a review ⭐" : "Laisser un avis ⭐" }] : []),
      ...(ctx.merchant.maps_url ? [{ id: "maps", uri: ctx.merchant.maps_url, description: L === "ar" ? "الاتجاهات" : L === "en" ? "Directions" : "Itinéraire" }] : []),
      ...(card.referralUrl ? [{ id: "invite", uri: card.referralUrl, description: L === "ar" ? "ادعُ صديقًا" : L === "en" ? "Invite a friend" : "Invitez un ami" }] : []),
    ] },
    ...(rel.merchantLocations ? { merchantLocations: rel.merchantLocations } : {}),
    ...(rel.messages ? { messages: rel.messages } : {}),
  };
}
