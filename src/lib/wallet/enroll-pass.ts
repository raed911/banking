import { createHash } from "node:crypto";
import { AFFICHE_COPY, type AfficheOffer, type ProgramType } from "@/lib/affiche/copy";
import { hexToRgb } from "./apple-pass";

/**
 * The merchant's own pass, "carte d'inscription": the programme's card without stamps, whose QR is the enrolment link.
 * The merchant keeps it in the Wallet of their own phone and shows it; a customer scans the QR with the camera and signs up.
 * Pure builders (no network):
 *   enrollFront          → the words on the front (also drawn by the preview in the dashboard)
 *   enrollStripCopy      → the words drawn on the strip image
 *   buildEnrollPassJson  → Apple pass.json, style "storeCard" like the customers' cards
 *   buildEnrollObject    → Google Wallet LoyaltyObject, in a class of its own that several people may hold
 *                          (google-pass buildEnrollClass): the owner and the staff can all add it
 * The pass is static: no web service, no row in wallet_passes (it is not a customer's card and must not be counted as one).
 * Adding it again replaces it, which is how it takes a new card design.
 */
type L = "fr" | "ar" | "en";
const lang = (l: string): L => (l === "ar" || l === "en" ? l : "fr");

const TXT = {
  signup: { fr: "Inscription", ar: "التسجيل", en: "Sign-up" },
  offer: { fr: "Offre", ar: "المكافأة", en: "Offer" },
  giftGeneric: { fr: "Un cadeau vous attend", ar: "هدية بانتظارك", en: "A gift is waiting for you" },
  scan: { fr: "Scannez pour recevoir votre carte", ar: "امسح الرمز واحصل على بطاقتك", en: "Scan to get your card" },
  how: { fr: "Comment ça marche", ar: "طريقة الاستعمال", en: "How it works" },
  howText: {
    fr: "Montrez ce QR code à votre client : il le scanne avec l'appareil photo de son téléphone, s'inscrit et ajoute sa carte de fidélité.",
    ar: "اعرض هذا الرمز على العميل: يمسحه بكاميرا هاتفه، يسجّل ويضيف بطاقة الولاء.",
    en: "Show this QR code to your customer: they scan it with their phone camera, sign up and add their loyalty card.",
  },
  yours: { fr: "Carte du commerce", ar: "بطاقة المحل", en: "The business's card" },
  yoursText: {
    fr: "Cette carte est celle du commerce : elle sert à inscrire les clients, sans tampons ni points.",
    ar: "هذه بطاقة المحل: تُستعمل لتسجيل العملاء، بلا أختام ولا نقاط.",
    en: "This card belongs to the business: it is for signing customers up, with no stamps or points.",
  },
  link: { fr: "Lien d'inscription", ar: "رابط التسجيل", en: "Sign-up link" },
  open: { fr: "Ouvrir", ar: "فتح", en: "Open" },
} as const;

/** One pass per enrolment link; the prefix keeps it apart from the serials of cards, coupons and gift cards. */
export const enrollSerial = (code: string) => `join-${code}`;

/** The words on the front of the pass, in the merchant's language. */
export function enrollFront(locale: string, type: ProgramType, offer: AfficheOffer) {
  const l = lang(locale);
  const gift = offer.title ?? TXT.giftGeneric[l];
  // Arabic counted nouns change form with the number: the gift alone is always right
  const value = l === "ar" || !offer.count || !offer.title ? gift : `${offer.count} ${AFFICHE_COPY[l].unit[type](offer.count)} = ${offer.title}`;
  return { signup: TXT.signup[l], offer: { label: TXT.offer[l], value: value.slice(0, 48) }, scan: TXT.scan[l] };
}
export type EnrollFront = ReturnType<typeof enrollFront>;

/** The strip is drawn with Latin fonts only: Arabic accounts get the French wording (the fields under it are in Arabic). */
export function enrollStripCopy(locale: string) {
  return locale === "en"
    ? { pill: "LOYALTY CARD", headline: "SCAN ME", subtitle: "Your card in your phone" }
    : { pill: "CARTE DE FIDÉLITÉ", headline: "SCANNEZ-MOI", subtitle: "Votre carte dans votre téléphone" };
}

export type EnrollDesign = { background_color: string; foreground_color: string; label_color: string; accent_color?: string | null; logo_text: string | null; strip_path?: string | null };
export type EnrollLink = { code: string; name: string; joinUrl: string };
export type EnrollPassContext = {
  passTypeIdentifier: string; teamIdentifier: string;
  merchant: { name: string; locale: string };
  program: { type: ProgramType };
  design: EnrollDesign | null;
  offer: AfficheOffer;
};

export function buildEnrollPassJson(ctx: EnrollPassContext, link: EnrollLink) {
  const l = lang(ctx.merchant.locale);
  const front = enrollFront(ctx.merchant.locale, ctx.program.type, ctx.offer);
  return {
    formatVersion: 1,
    passTypeIdentifier: ctx.passTypeIdentifier,
    teamIdentifier: ctx.teamIdentifier,
    serialNumber: enrollSerial(link.code),
    organizationName: ctx.merchant.name.slice(0, 64),
    description: `${ctx.merchant.name} · ${front.signup}`.slice(0, 120),
    logoText: (ctx.design?.logo_text || ctx.merchant.name).slice(0, 40),
    backgroundColor: hexToRgb(ctx.design?.background_color, "rgb(16,24,40)"),
    foregroundColor: hexToRgb(ctx.design?.foreground_color, "rgb(255,255,255)"),
    labelColor: hexToRgb(ctx.design?.label_color, "rgb(198,243,107)"),
    // the QR is the enrolment link itself: any phone camera opens it
    barcodes: [{ format: "PKBarcodeFormatQR", message: link.joinUrl, messageEncoding: "iso-8859-1", altText: front.scan }],
    storeCard: {
      // the link's own name ("Comptoir") tells two of these passes apart in the Wallet
      headerFields: [{ key: "kind", label: front.signup, value: link.name.slice(0, 16) || "QR" }],
      // no stamps and no balance: the strip carries "scan me"
      primaryFields: [],
      secondaryFields: [{ key: "offer", label: front.offer.label, value: front.offer.value }],
      backFields: [
        { key: "how", label: TXT.how[l], value: TXT.howText[l] },
        { key: "link", label: TXT.link[l], value: link.joinUrl, attributedValue: `<a href="${link.joinUrl}">${TXT.open[l]}</a>` },
        { key: "yours", label: TXT.yours[l], value: TXT.yoursText[l] },
      ],
    },
  };
}

export const enrollObjectId = (issuerId: string, code: string) => `${issuerId}.vayro_enroll_${code}`;

/** Google caches pass images by URL: the strip's address changes whenever what it shows changes. */
export function enrollImageVersion(design: EnrollDesign | null, locale: string) {
  return createHash("sha1").update(JSON.stringify([design?.background_color, design?.foreground_color, design?.accent_color, design?.label_color, design?.strip_path, enrollStripCopy(locale)])).digest("hex").slice(0, 10);
}

export function buildEnrollObject(objectId: string, classId: string, ctx: { appUrl: string; locale: string; type: ProgramType; offer: AfficheOffer; imageVersion: string }, link: EnrollLink) {
  const l = lang(ctx.locale);
  const front = enrollFront(ctx.locale, ctx.type, ctx.offer);
  return {
    id: objectId,
    classId,
    state: "ACTIVE",
    accountId: link.code.toUpperCase(),
    accountName: `${front.signup} · ${link.name}`.slice(0, 40),
    loyaltyPoints: { label: front.offer.label, balance: { string: front.offer.value } },
    barcode: { type: "QR_CODE", value: link.joinUrl, alternateText: front.scan },
    heroImage: { sourceUri: { uri: `${ctx.appUrl}/api/wallet/enroll-image/${link.code}?v=${ctx.imageVersion}` } },
    textModulesData: [{ id: "how", header: TXT.how[l], body: TXT.howText[l] }],
    linksModuleData: { uris: [{ id: "join", uri: link.joinUrl, description: TXT.link[l] }] },
  };
}
