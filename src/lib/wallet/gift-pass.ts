import { appleRelevance, type GeoLocation } from "./relevance";
import { hexToRgb } from "./apple-pass";
import { firstName, formatGiftAmount, formatGiftSerial, maskPhone, type GiftStatus } from "@/lib/gift-cards/format";

/**
 * Cartes cadeaux in the Wallet — pure builders (no network):
 *   giftHeadline       → the big text drawn on the strip ("90 TND", or "CADEAU" when no amount)
 *   buildGiftPassJson  → Apple pass.json, style "coupon" (a gift voucher: Apple draws the perforated edge)
 *   buildGiftOfferClass / buildGiftOfferObject → Google Wallet Offer resources (one class per gift card)
 * The QR is "VYG.<serial>"; in store it is used once, and only with the phone the card was activated with.
 */
type L = "fr" | "ar" | "en";
const lang = (l: string): L => (l === "ar" || l === "en" ? l : "fr");

const TXT = {
  giftCard: { fr: "Carte cadeau", ar: "بطاقة هدية", en: "Gift card" },
  gift: { fr: "Cadeau", ar: "الهدية", en: "Gift" },
  forWhom: { fr: "Pour", ar: "إلى", en: "For" },
  from: { fr: "Offerte par", ar: "مُهداة من", en: "From" },
  message: { fr: "Message", ar: "الرسالة", en: "Message" },
  validUntil: { fr: "Valable jusqu'au", ar: "صالحة حتى", en: "Valid until" },
  headline: { fr: "CADEAU", ar: "GIFT", en: "GIFT" },
  how: { fr: "Comment l'utiliser", ar: "طريقة الاستعمال", en: "How to use" },
  howText: {
    fr: "Présentez cette carte cadeau en caisse et donnez votre numéro de téléphone : elle est utilisable une seule fois.",
    ar: "قدّم بطاقة الهدية هذه عند الدفع وأعطِ رقم هاتفك: تُستعمل مرة واحدة فقط.",
    en: "Show this gift card at checkout and give your phone number: it can be used once.",
  },
  phone: { fr: "Réservée au numéro", ar: "مخصّصة للرقم", en: "Reserved for" },
  used: { fr: "Utilisée ✓ Merci !", ar: "تم استعمالها ✓ شكرًا!", en: "Used ✓ Thank you!" },
  expired: { fr: "Expirée", ar: "منتهية", en: "Expired" },
  cancelled: { fr: "Annulée", ar: "ملغاة", en: "Cancelled" },
  online: { fr: "Voir la carte cadeau en ligne", ar: "عرض بطاقة الهدية على الإنترنت", en: "View the gift card online" },
  open: { fr: "Ouvrir", ar: "فتح", en: "Open" },
} as const;

export const giftLabel = (locale: string) => TXT.giftCard[lang(locale)];
export const giftHowText = (locale: string) => TXT.howText[lang(locale)];

/** Strip headline: the amount when there is one, otherwise "CADEAU". */
export function giftHeadline(amountMillimes: number | string | null, locale: string) {
  return formatGiftAmount(amountMillimes, locale) ?? TXT.headline[lang(locale)];
}

function validity(g: { status: GiftStatus; expires_at: string | null }, l: L) {
  if (g.status === "used") return { value: TXT.used[l] };
  if (g.status === "expired") return { value: TXT.expired[l] };
  if (g.status === "cancelled") return { value: TXT.cancelled[l] };
  if (g.expires_at) return { value: g.expires_at, dateStyle: "PKDateStyleMedium" };
  return { value: "—" };
}

export type GiftPassContext = {
  appUrl: string; serviceUrl?: string; passTypeIdentifier: string; teamIdentifier: string;
  merchant: { name: string; locale: string; maps_url?: string | null };
  design: { background_color: string; foreground_color: string; label_color: string; logo_text: string | null };
  locations: GeoLocation[];
};
export type GiftPassData = {
  serial: string; public_token: string; status: GiftStatus; expires_at: string | null; authenticationToken: string;
  title: string; amount_millimes: number | string | null; message: string | null; sender_name: string | null;
  holder_name: string | null; holder_phone: string | null;
};

export function buildGiftPassJson(ctx: GiftPassContext, g: GiftPassData) {
  const l = lang(ctx.merchant.locale);
  const url = `${ctx.appUrl}/g/${g.public_token}`;
  const holder = firstName(g.holder_name);
  const amount = formatGiftAmount(g.amount_millimes, ctx.merchant.locale);
  const rel = g.status === "claimed" ? appleRelevance(ctx.locations, { merchantName: ctx.merchant.name, campaign: null, prenom: holder }) : {};
  return {
    formatVersion: 1,
    passTypeIdentifier: ctx.passTypeIdentifier,
    teamIdentifier: ctx.teamIdentifier,
    serialNumber: g.serial,
    organizationName: ctx.merchant.name.slice(0, 64),
    description: `${ctx.merchant.name} · ${TXT.giftCard[l]}`.slice(0, 120),
    logoText: (ctx.design.logo_text || ctx.merchant.name).slice(0, 40),
    backgroundColor: hexToRgb(ctx.design.background_color, "rgb(124,45,75)"),
    foregroundColor: hexToRgb(ctx.design.foreground_color, "rgb(255,255,255)"),
    labelColor: hexToRgb(ctx.design.label_color, "rgb(249,198,216)"),
    sharingProhibited: true,
    webServiceURL: `${ctx.serviceUrl ?? ctx.appUrl}/api/wallet/apple/ws`,
    authenticationToken: g.authenticationToken,
    barcodes: [{ format: "PKBarcodeFormatQR", message: `VYG.${g.serial}`, messageEncoding: "iso-8859-1", altText: formatGiftSerial(g.serial) }],
    ...(g.expires_at ? { expirationDate: g.expires_at } : {}),
    ...(g.status !== "claimed" ? { voided: true } : {}),
    coupon: {
      headerFields: [{ key: "kind", label: TXT.giftCard[l], value: amount ?? "🎁" }],
      // the strip carries the big amount; primary fields stay empty so nothing covers it
      primaryFields: [],
      secondaryFields: [{ key: "gift", label: TXT.gift[l], value: g.title.slice(0, 40) }],
      auxiliaryFields: [
        { key: "validity", label: TXT.validUntil[l], ...validity(g, l), changeMessage: "%@" },
        ...(holder ? [{ key: "holder", label: TXT.forWhom[l], value: holder.slice(0, 30), textAlignment: "PKTextAlignmentRight" }] : []),
      ],
      backFields: [
        ...(g.message ? [{ key: "message", label: g.sender_name ? `${TXT.message[l]} · ${g.sender_name}` : TXT.message[l], value: g.message.slice(0, 500) }] : []),
        ...(g.sender_name ? [{ key: "from", label: TXT.from[l], value: g.sender_name.slice(0, 60) }] : []),
        { key: "how", label: TXT.how[l], value: TXT.howText[l] },
        ...(g.holder_phone ? [{ key: "phone", label: TXT.phone[l], value: maskPhone(g.holder_phone) }] : []),
        { key: "online", label: TXT.online[l], value: url, attributedValue: `<a href="${url}">${TXT.open[l]}</a>` },
        ...(ctx.merchant.maps_url ? [{ key: "maps", label: l === "ar" ? "موقعنا" : l === "en" ? "Find us" : "Nous trouver", value: ctx.merchant.maps_url, attributedValue: `<a href="${ctx.merchant.maps_url}">${l === "ar" ? "الاتجاهات" : l === "en" ? "Directions" : "Itinéraire"}</a>` }] : []),
        { key: "serial", label: "N°", value: formatGiftSerial(g.serial) },
      ],
    },
    ...rel,
  };
}

const gState = (s: GiftStatus) => (s === "claimed" ? "ACTIVE" : s === "used" ? "COMPLETED" : s === "expired" ? "EXPIRED" : "INACTIVE");

export const giftOfferIds = (issuerId: string, serial: string) => ({
  classId: `${issuerId}.vayro_gift_${serial}`,
  objectId: `${issuerId}.vayro_giftcard_${serial}`,
});

export function buildGiftOfferClass(classId: string, ctx: { merchantName: string; locale: string; background: string; heroUrl: string; logoUrl: string }, g: Pick<GiftPassData, "title" | "amount_millimes" | "message" | "sender_name">) {
  const l = lang(ctx.locale);
  const amount = formatGiftAmount(g.amount_millimes, ctx.locale);
  return {
    id: classId,
    issuerName: ctx.merchantName.slice(0, 40),
    provider: ctx.merchantName.slice(0, 40),
    title: `🎁 ${amount ? `${amount} · ` : ""}${g.title}`.slice(0, 60),
    redemptionChannel: "INSTORE",
    reviewStatus: "UNDER_REVIEW",
    countryCode: "TN",
    hexBackgroundColor: ctx.background,
    titleImage: { sourceUri: { uri: ctx.logoUrl } },
    heroImage: { sourceUri: { uri: ctx.heroUrl } },
    multipleDevicesAndHoldersAllowedStatus: "ONE_USER_ALL_DEVICES",
    ...(g.message ? { details: `${g.sender_name ? `${g.sender_name} : ` : ""}${g.message}`.slice(0, 500) } : {}),
    finePrint: TXT.howText[l],
  };
}

export function buildGiftOfferObject(objectId: string, classId: string, g: Pick<GiftPassData, "serial" | "public_token" | "status" | "expires_at" | "holder_name" | "holder_phone" | "sender_name">, appUrl: string, locale: string) {
  const l = lang(locale);
  const holder = firstName(g.holder_name);
  return {
    id: objectId,
    classId,
    state: gState(g.status),
    barcode: { type: "QR_CODE", value: `VYG.${g.serial}`, alternateText: formatGiftSerial(g.serial) },
    ...(g.expires_at ? { validTimeInterval: { end: { date: g.expires_at } } } : {}),
    textModulesData: [
      ...(holder ? [{ id: "holder", header: TXT.forWhom[l], body: holder.slice(0, 40) }] : []),
      ...(g.sender_name ? [{ id: "from", header: TXT.from[l], body: g.sender_name.slice(0, 60) }] : []),
      ...(g.holder_phone ? [{ id: "phone", header: TXT.phone[l], body: maskPhone(g.holder_phone) }] : []),
    ],
    linksModuleData: { uris: [{ id: "online", uri: `${appUrl}/g/${g.public_token}`, description: TXT.online[l] }] },
  };
}

export type GiftDesign = { background_color: string; foreground_color: string; label_color: string; accent_color: string; logo_text: string; logo_path: string | null; strip_path: string | null };
type Partial7 = { background_color?: string | null; foreground_color?: string | null; label_color?: string | null; accent_color?: string | null; logo_text?: string | null; logo_path?: string | null; strip_path?: string | null };

/** The business's loyalty card colours when it has a card; otherwise its brand colour; otherwise VAYRO's gift defaults. */
export function resolveGiftDesign(card: Partial7 | null, merchant: { name: string; logo_path: string | null; brand_color?: string | null }): GiftDesign {
  const brand = merchant.brand_color && /^#[0-9a-f]{6}$/i.test(merchant.brand_color) ? merchant.brand_color : null;
  const lightBrand = !card?.background_color && !!brand && isLight(brand);
  return {
    background_color: card?.background_color ?? brand ?? "#7C2D4B",
    foreground_color: card?.foreground_color ?? (lightBrand ? "#111827" : "#FFFFFF"),
    label_color: card?.label_color ?? (lightBrand ? "#374151" : "#F9C6D8"),
    accent_color: card?.accent_color ?? "#C6F36B",
    logo_text: (card?.logo_text || merchant.name).slice(0, 40),
    logo_path: card?.logo_path ?? merchant.logo_path,
    strip_path: card?.strip_path ?? null,
  };
}

function isLight(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 > 0.6;
}
