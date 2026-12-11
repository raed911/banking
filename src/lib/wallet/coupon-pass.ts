import { appleRelevance, type GeoLocation } from "./relevance";
import { hexToRgb } from "./apple-pass";

/**
 * Wallet coupons — pure builders (no network):
 *   couponHeadline     → the big text drawn on the coupon ("-20%", "-5 TND", "OFFERT")
 *   buildCouponPassJson → Apple pass.json, style "coupon" (Apple draws the perforated top edge)
 *   buildOfferClass / buildOfferObject → Google Wallet Offer resources
 */
export type CouponKind = "percent" | "fixed" | "free_item" | "custom";
export type IssuedStatus = "active" | "used" | "expired" | "cancelled";
type L = "fr" | "ar" | "en";
const lang = (l: string): L => (l === "ar" || l === "en" ? l : "fr");

const TXT = {
  coupon: { fr: "Coupon", ar: "كوبون", en: "Coupon" },
  offer: { fr: "Offre", ar: "العرض", en: "Offer" },
  validUntil: { fr: "Valable jusqu'au", ar: "صالح حتى", en: "Valid until" },
  client: { fr: "Client", ar: "الزبون", en: "Customer" },
  free: { fr: "OFFERT", ar: "FREE", en: "FREE" },
  gift: { fr: "CADEAU", ar: "GIFT", en: "GIFT" },
  next: { fr: "sur votre prochaine visite", ar: "", en: "on your next visit" },
  isNew: { fr: "NOUVEAU", ar: "NEW", en: "NEW" },
  soon: { fr: "Expire bientôt ⏰ Dernier jour !", ar: "ينتهي قريبًا ⏰ آخر يوم!", en: "Expires soon ⏰ Last day!" },
  used: { fr: "Utilisé ✓ Merci !", ar: "تم استعماله ✓ شكرًا!", en: "Used ✓ Thank you!" },
  expired: { fr: "Expiré", ar: "منتهي", en: "Expired" },
  cancelled: { fr: "Annulé", ar: "ملغى", en: "Cancelled" },
  how: { fr: "Comment l'utiliser", ar: "طريقة الاستعمال", en: "How to use" },
  howText: { fr: "Présentez ce coupon en caisse : il est scanné et utilisé une seule fois.", ar: "قدّم هذا الكوبون عند الدفع: يُمسح ويُستعمل مرة واحدة فقط.", en: "Show this coupon at checkout: it is scanned and can be used once." },
  minPurchase: { fr: "Achat minimum", ar: "الحد الأدنى للشراء", en: "Minimum purchase" },
  terms: { fr: "Conditions", ar: "الشروط", en: "Terms" },
  details: { fr: "Détails", ar: "التفاصيل", en: "Details" },
  online: { fr: "Voir le coupon en ligne", ar: "عرض الكوبون على الإنترنت", en: "View coupon online" },
  open: { fr: "Ouvrir", ar: "فتح", en: "Open" },
} as const;

export function couponHeadline(kind: CouponKind, value: number | string | null, locale: string) {
  const l = lang(locale);
  const v = value == null ? null : Number(value);
  if (kind === "percent" && v) return `-${+v.toFixed(2)}%`;
  if (kind === "fixed" && v) return `-${+v.toFixed(3)} TND`;
  if (kind === "free_item") return TXT.free[l];
  return TXT.gift[l];
}
export const couponSubtitle = (locale: string) => TXT.next[lang(locale)];
export const couponBadge = (locale: string) => TXT.isNew[lang(locale)];

/** Text of the validity line: the expiry date, or a reminder / final status (each change notifies the customer). */
export function validityValue(ic: { status: IssuedStatus; expires_at: string | null; reminded_at: string | null }, locale: string) {
  const l = lang(locale);
  if (ic.status === "used") return { value: TXT.used[l] };
  if (ic.status === "expired") return { value: TXT.expired[l] };
  if (ic.status === "cancelled") return { value: TXT.cancelled[l] };
  if (ic.reminded_at) return { value: TXT.soon[l] };
  if (ic.expires_at) return { value: ic.expires_at, dateStyle: "PKDateStyleMedium" };
  return { value: "—" };
}

export type CouponPassContext = {
  appUrl: string; serviceUrl?: string; passTypeIdentifier: string; teamIdentifier: string;
  merchant: { name: string; locale: string; maps_url?: string | null; review_url?: string | null };
  design: { background_color: string; foreground_color: string; label_color: string; logo_text: string | null } | null;
  locations: GeoLocation[];
};
export type CouponPassData = {
  serial: string; public_token: string; status: IssuedStatus; expires_at: string | null; reminded_at: string | null;
  authenticationToken: string; customerName: string;
  coupon: { name: string; code: string; kind: CouponKind; value: number | string | null; description: string | null; terms: string | null; min_purchase_millimes: number | null };
};

export function buildCouponPassJson(ctx: CouponPassContext, c: CouponPassData) {
  const l = lang(ctx.merchant.locale);
  const url = `${ctx.appUrl}/k/${c.public_token}`;
  const rel = c.status === "active" ? appleRelevance(ctx.locations, { merchantName: ctx.merchant.name, campaign: null, prenom: c.customerName }) : {};
  return {
    formatVersion: 1,
    passTypeIdentifier: ctx.passTypeIdentifier,
    teamIdentifier: ctx.teamIdentifier,
    serialNumber: c.serial,
    organizationName: ctx.merchant.name.slice(0, 64),
    description: `${ctx.merchant.name} · ${c.coupon.name}`.slice(0, 120),
    logoText: (ctx.design?.logo_text || ctx.merchant.name).slice(0, 40),
    backgroundColor: hexToRgb(ctx.design?.background_color, "rgb(124,45,75)"),
    foregroundColor: hexToRgb(ctx.design?.foreground_color, "rgb(255,255,255)"),
    labelColor: hexToRgb(ctx.design?.label_color, "rgb(249,198,216)"),
    sharingProhibited: true,
    webServiceURL: `${ctx.serviceUrl ?? ctx.appUrl}/api/wallet/apple/ws`,
    authenticationToken: c.authenticationToken,
    barcodes: [{ format: "PKBarcodeFormatQR", message: `VYC.${c.serial}`, messageEncoding: "iso-8859-1", altText: c.serial }],
    ...(c.expires_at ? { expirationDate: c.expires_at } : {}),
    ...(c.status !== "active" ? { voided: true } : {}),
    coupon: {
      headerFields: [{ key: "code", label: TXT.coupon[l], value: c.coupon.code }],
      // the strip image carries the big "-20%"; primary fields stay empty so nothing covers it
      primaryFields: [],
      secondaryFields: [{ key: "offer", label: TXT.offer[l], value: c.coupon.name.slice(0, 40) }],
      auxiliaryFields: [
        { key: "validity", label: TXT.validUntil[l], ...validityValue(c, ctx.merchant.locale), changeMessage: "%@" },
        ...(c.customerName ? [{ key: "client", label: TXT.client[l], value: c.customerName.slice(0, 30), textAlignment: "PKTextAlignmentRight" }] : []),
      ],
      backFields: [
        { key: "how", label: TXT.how[l], value: TXT.howText[l] },
        ...(c.coupon.description ? [{ key: "details", label: TXT.details[l], value: c.coupon.description.slice(0, 500) }] : []),
        ...(c.coupon.min_purchase_millimes ? [{ key: "min", label: TXT.minPurchase[l], value: `${(c.coupon.min_purchase_millimes / 1000).toFixed(3)} TND` }] : []),
        { key: "online", label: TXT.online[l], value: url, attributedValue: `<a href="${url}">${TXT.open[l]}</a>` },
        ...(ctx.merchant.maps_url ? [{ key: "maps", label: l === "ar" ? "موقعنا" : l === "en" ? "Find us" : "Nous trouver", value: ctx.merchant.maps_url, attributedValue: `<a href="${ctx.merchant.maps_url}">${l === "ar" ? "الاتجاهات" : l === "en" ? "Directions" : "Itinéraire"}</a>` }] : []),
        ...(c.coupon.terms ? [{ key: "terms", label: TXT.terms[l], value: c.coupon.terms.slice(0, 1000) }] : []),
        { key: "serial", label: "N°", value: c.serial },
      ],
    },
    ...rel,
  };
}

/** One line per active coupon, shown on the back of the loyalty card (a new coupon notifies the customer). */
export function couponsBackField(list: { headline: string; name: string; url: string }[], locale: string) {
  if (!list.length) return null;
  const l = lang(locale);
  const label = l === "ar" ? "كوبوناتي" : l === "en" ? "My coupons" : "Mes coupons";
  const add = l === "ar" ? "أضِف إلى المحفظة" : l === "en" ? "Add to Wallet" : "Ajouter au Wallet";
  return {
    key: "coupons", label, changeMessage: "🎟️ %@",
    value: list.map((c) => `${c.headline} · ${c.name}`).join("\n"),
    attributedValue: list.map((c) => `${c.headline} · ${c.name} — <a href="${c.url}">${add}</a>`).join("\n"),
  };
}

const gState = (s: IssuedStatus) => (s === "active" ? "ACTIVE" : s === "used" ? "COMPLETED" : s === "expired" ? "EXPIRED" : "INACTIVE");

export function buildOfferClass(classId: string, ctx: { appUrl: string; merchantId: string; merchantName: string; locale: string; background: string | null; heroUrl: string; logoUrl?: string | null }, coupon: CouponPassData["coupon"]) {
  const L = lang(ctx.locale);
  return {
    id: classId,
    issuerName: ctx.merchantName.slice(0, 40),
    provider: ctx.merchantName.slice(0, 40),
    title: `${couponHeadline(coupon.kind, coupon.value, ctx.locale)} · ${coupon.name}`.slice(0, 60),
    redemptionChannel: "INSTORE",
    reviewStatus: "UNDER_REVIEW",
    countryCode: "TN",
    hexBackgroundColor: ctx.background ?? "#7C2D4B",
    titleImage: { sourceUri: { uri: ctx.logoUrl ?? `${ctx.appUrl}/api/brand/logo/${ctx.merchantId}` } },
    heroImage: { sourceUri: { uri: ctx.heroUrl } },
    multipleDevicesAndHoldersAllowedStatus: "ONE_USER_ALL_DEVICES",
    ...(coupon.description ? { details: coupon.description.slice(0, 500) } : {}),
    finePrint: [TXT.howText[L], coupon.terms ?? ""].filter(Boolean).join("\n").slice(0, 1000),
  };
}

export function buildOfferObject(objectId: string, classId: string, c: Pick<CouponPassData, "serial" | "public_token" | "status" | "expires_at" | "customerName">, appUrl: string, locale: string) {
  const L = lang(locale);
  return {
    id: objectId,
    classId,
    state: gState(c.status),
    barcode: { type: "QR_CODE", value: `VYC.${c.serial}`, alternateText: c.serial },
    ...(c.expires_at ? { validTimeInterval: { end: { date: c.expires_at } } } : {}),
    ...(c.customerName ? { textModulesData: [{ id: "client", header: TXT.client[L], body: c.customerName.slice(0, 40) }] } : {}),
    linksModuleData: { uris: [{ id: "online", uri: `${appUrl}/k/${c.public_token}`, description: TXT.online[L] }] },
  };
}

export type CouponDesign = { background_color: string; foreground_color: string; label_color: string; accent_color: string; logo_text: string; logo_path: string | null; strip_path: string | null };
type Partial7 = { background_color?: string | null; foreground_color?: string | null; label_color?: string | null; accent_color?: string | null; logo_text?: string | null; logo_path?: string | null; strip_path?: string | null };

/** A coupon's own design wins; otherwise the customer's loyalty card design; otherwise VAYRO's coupon defaults. */
export function resolveCouponDesign(coupon: Partial7, card: Partial7 | null, merchant: { name: string; logo_path: string | null }): CouponDesign {
  return {
    background_color: coupon.background_color ?? card?.background_color ?? "#7C2D4B",
    foreground_color: coupon.foreground_color ?? card?.foreground_color ?? "#FFFFFF",
    label_color: coupon.label_color ?? card?.label_color ?? "#F9C6D8",
    accent_color: coupon.accent_color ?? card?.accent_color ?? "#C6F36B",
    logo_text: (coupon.logo_text || card?.logo_text || merchant.name).slice(0, 40),
    logo_path: coupon.logo_path ?? card?.logo_path ?? merchant.logo_path,
    strip_path: coupon.strip_path ?? null,
  };
}
