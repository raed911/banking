import { createHash } from "node:crypto";
import forge from "node-forge";
import { appleRelevance, proximityText, type ActiveLocationCampaign, type GeoLocation } from "./relevance";
import { zipStore } from "./zip";
import { STAMP_ICON_SVG } from "./stamp-icons";
import { glowColor } from "./glow";

/**
 * Apple Wallet (PassKit) — pure builders, no network:
 *   buildPassJson  → pass.json for a store card (stamps / points / visits)
 *   stampStripSvg  → the stamp grid shown on the card's strip
 *   packagePass    → manifest.json (SHA-1 per file) + detached PKCS#7 signature (SHA-256, signer cert + Apple WWDR) → .pkpass zip
 */
export type ApplePassContext = {
  /** public links (the merchant's partner domain when it has one) */
  appUrl: string;
  /** PassKit web service base: always VAYRO's own domain (a pass keeps it for life) */
  serviceUrl?: string;
  passTypeIdentifier: string;
  teamIdentifier: string;
  merchant: { id: string; name: string; locale: string; maps_url?: string | null; review_url?: string | null };
  program: { id: string; name: string; type: "stamps" | "points" | "visits"; stamps_required: number | null; reward_title: string | null; terms: string | null };
  design: { background_color: string; foreground_color: string; label_color: string; logo_text: string | null } | null;
  locations: GeoLocation[];
  campaign: ActiveLocationCampaign | null;
};
export type ApplePassCard = { serial: string; balance: number; public_token: string; status: string; customerName: string; authenticationToken: string; news: string | null; referralUrl?: string | null; appointment?: { text: string; relevantDate: string | null } | null; installment?: string | null; couponsField?: Record<string, string> | null };

type L = "fr" | "ar" | "en";
const lang = (l: string): L => (l === "ar" || l === "en" ? l : "fr");
const TXT = {
  stamps: { fr: "Tampons", ar: "أختام", en: "Stamps" },
  points: { fr: "Points", ar: "نقاط", en: "Points" },
  visits: { fr: "Passages", ar: "زيارات", en: "Visits" },
  member: { fr: "Membre", ar: "العضو", en: "Member" },
  reward: { fr: "Récompense", ar: "المكافأة", en: "Reward" },
  news: { fr: "Actualité", ar: "جديد", en: "News" },
  welcome: { fr: "Bienvenue chez {m} !", ar: "أهلاً بك في {m}!", en: "Welcome to {m}!" },
  myCard: { fr: "Ma carte en ligne", ar: "بطاقتي على الإنترنت", en: "My card online" },
  open: { fr: "Ouvrir", ar: "فتح", en: "Open" },
  terms: { fr: "Conditions", ar: "الشروط", en: "Terms" },
  balanceChange: { fr: "Votre carte : %@", ar: "بطاقتك: %@", en: "Your card: %@" },
  number: { fr: "N° de carte", ar: "رقم البطاقة", en: "Card number" },
  invite: { fr: "Invitez un ami", ar: "ادعُ صديقًا", en: "Invite a friend" },
  appointment: { fr: "Rendez-vous", ar: "الموعد", en: "Appointment" },
  installment: { fr: "Paiement par tranches", ar: "الأقساط", en: "Instalments" },
  inviteLink: { fr: "Partager mon lien", ar: "مشاركة رابطي", en: "Share my link" },
  review: { fr: "Votre avis compte", ar: "رأيك يهمنا", en: "Leave a review" },
  reviewLink: { fr: "Laisser un avis ⭐", ar: "اترك تقييمًا ⭐", en: "Write a review ⭐" },
  maps: { fr: "Nous trouver", ar: "موقعنا", en: "Find us" },
  mapsLink: { fr: "Itinéraire", ar: "الاتجاهات", en: "Directions" },
} as const;

export function hexToRgb(hex: string | null | undefined, fallback = "rgb(16,24,40)") {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? "");
  if (!m) return fallback;
  const n = parseInt(m[1]!, 16);
  return `rgb(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255})`;
}

export function progressText(type: ApplePassContext["program"]["type"], balance: number, required: number | null) {
  return type !== "points" && required ? `${Math.min(balance, required)} / ${required}` : String(balance);
}

export function buildPassJson(ctx: ApplePassContext, card: ApplePassCard) {
  const l = lang(ctx.merchant.locale);
  const p = ctx.program;
  const name = (ctx.design?.logo_text || ctx.merchant.name).slice(0, 40);
  const cardUrl = `${ctx.appUrl}/c/${card.public_token}`;
  const rel = appleRelevance(ctx.locations, { merchantName: ctx.merchant.name, campaign: ctx.campaign, prenom: card.customerName });
  const campaignNews = ctx.campaign ? proximityText(ctx.campaign.message, { prenom: card.customerName, commerce: ctx.merchant.name }) : null;
  const news = (card.news || campaignNews || TXT.welcome[l].replace("{m}", ctx.merchant.name)).slice(0, 500);
  const secondary = [
    ...(card.customerName ? [{ key: "member", label: TXT.member[l], value: card.customerName.slice(0, 40) }] : []),
    ...(p.reward_title ? [{ key: "reward", label: TXT.reward[l], value: p.reward_title.slice(0, 40), textAlignment: "PKTextAlignmentRight" }] : []),
  ];
  return {
    formatVersion: 1,
    passTypeIdentifier: ctx.passTypeIdentifier,
    teamIdentifier: ctx.teamIdentifier,
    serialNumber: card.serial,
    organizationName: ctx.merchant.name.slice(0, 64),
    description: `${ctx.merchant.name} · ${p.name}`.slice(0, 120),
    logoText: name,
    backgroundColor: hexToRgb(ctx.design?.background_color, "rgb(16,24,40)"),
    foregroundColor: hexToRgb(ctx.design?.foreground_color, "rgb(255,255,255)"),
    labelColor: hexToRgb(ctx.design?.label_color, "rgb(198,243,107)"),
    sharingProhibited: true,
    webServiceURL: `${ctx.serviceUrl ?? ctx.appUrl}/api/wallet/apple/ws`,
    authenticationToken: card.authenticationToken,
    barcodes: [{ format: "PKBarcodeFormatQR", message: `VYS.${card.serial}`, messageEncoding: "iso-8859-1", altText: card.serial }],
    ...(card.status !== "active" ? { voided: true } : {}),
    storeCard: {
      headerFields: [{ key: "balance", label: TXT[p.type][l], value: progressText(p.type, card.balance, p.stamps_required), changeMessage: TXT.balanceChange[l] }],
      // Stamp programs show the grid on the strip image; points show the big number.
      primaryFields: p.type === "points" ? [{ key: "points", label: TXT.points[l], value: card.balance }] : [],
      secondaryFields: secondary,
      backFields: [
        ...(card.appointment ? [{ key: "appointment", label: TXT.appointment[l], value: card.appointment.text, changeMessage: "%@" }] : []),
        ...(card.installment ? [{ key: "installment", label: TXT.installment[l], value: card.installment, changeMessage: "%@" }] : []),
        ...(card.couponsField ? [card.couponsField] : []),
        { key: "news", label: TXT.news[l], value: news, changeMessage: "%@" },
        { key: "card", label: TXT.myCard[l], value: cardUrl, attributedValue: `<a href="${cardUrl}">${TXT.open[l]}</a>` },
        ...(ctx.merchant.review_url ? [{ key: "review", label: TXT.review[l], value: ctx.merchant.review_url, attributedValue: `<a href="${ctx.merchant.review_url}">${TXT.reviewLink[l]}</a>` }] : []),
        ...(ctx.merchant.maps_url ? [{ key: "maps", label: TXT.maps[l], value: ctx.merchant.maps_url, attributedValue: `<a href="${ctx.merchant.maps_url}">${TXT.mapsLink[l]}</a>` }] : []),
        ...(card.referralUrl ? [{ key: "invite", label: TXT.invite[l], value: card.referralUrl, attributedValue: `<a href="${card.referralUrl}">${TXT.inviteLink[l]}</a>` }] : []),
        { key: "serial", label: TXT.number[l], value: card.serial },
        ...(p.terms ? [{ key: "terms", label: TXT.terms[l], value: p.terms.slice(0, 1000) }] : []),
      ],
    },
    ...(card.appointment?.relevantDate ? { relevantDate: card.appointment.relevantDate } : {}),
    ...rel,
  };
}

/**
 * Stamp grid for the strip (1125×369 = @3x of 375×123), matching the web card:
 * earned stamps are solid discs (accent colour) showing the program's icon; the rest are outlined discs with a faint icon.
 * With a background photo, every disc gets an opaque backing so stamps stay readable on any image.
 */
const GIFT_SVG = '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>';

export function stampStripSvg(opts: { required: number; balance: number; background: string; filled: string; empty: string; icon?: string | null; iconImage?: string; backgroundImage?: string; glow?: boolean; milestones?: number[] }) {
  const W = 1125, H = 369;
  const n = Math.max(1, Math.min(opts.required, 20));
  const rows = n <= 6 ? 1 : 2;
  const perRow = Math.ceil(n / rows);
  const gap = 28;
  const d = Math.min((W - 120 - gap * (perRow - 1)) / perRow, (H - 70 - gap * (rows - 1)) / rows, 170);
  const totalH = rows * d + (rows - 1) * gap;
  const photo = !!opts.backgroundImage;
  const iconInner = STAMP_ICON_SVG[opts.icon ?? ""] ?? null;
  // the merchant's own image as the stamp, drawn as is (no disc behind it)
  const picture = (cx: number, cy: number, r: number, opacity: number) => {
    const size = r * 1.9;
    return `<image href="${opts.iconImage}" x="${cx - size / 2}" y="${cy - size / 2}" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet"${opacity < 1 ? ` opacity="${opacity}"` : ""}/>`;
  };
  const glyph = (cx: number, cy: number, r: number, color: string, opacity: number, gift = false) => {
    const size = r * 0.95;
    if (gift) return `<svg x="${cx - size / 2}" y="${cy - size / 2}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-opacity="${opacity}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${GIFT_SVG}</svg>`;
    if (!iconInner) {
      const s = r * 0.42;
      return `<path d="M ${cx - s} ${cy} L ${cx - s * 0.25} ${cy + s * 0.75} L ${cx + s} ${cy - s * 0.65}" fill="none" stroke="${color}" stroke-opacity="${opacity}" stroke-width="${Math.max(6, r * 0.16)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    return `<svg x="${cx - size / 2}" y="${cy - size / 2}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-opacity="${opacity}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${iconInner}</svg>`;
  };
  let circles = "";
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / perRow), col = i % perRow;
    const inRow = row === rows - 1 ? n - perRow * (rows - 1) : perRow;
    const rowW = inRow * d + (inRow - 1) * gap;
    const cx = (W - rowW) / 2 + col * (d + gap) + d / 2;
    const cy = (H - totalH) / 2 + row * (d + gap) + d / 2;
    const r = d / 2;
    const gift = (opts.milestones ?? []).includes(i + 1);
    if (i < opts.balance && opts.iconImage && !gift) {
      circles += picture(cx, cy, r, 1);
    } else if (i < opts.balance) {
      circles += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${opts.filled}"${photo ? ` stroke="${opts.background}" stroke-width="6"` : ""}/>` + glyph(cx, cy, r, opts.background, 1, gift);
    } else if (gift) {
      // a gift on the way: dashed ring + gift icon in the accent colour
      circles += (photo ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${opts.background}" fill-opacity="0.72"/>` : "")
        + `<circle cx="${cx}" cy="${cy}" r="${r - 4}" fill="none" stroke="${opts.filled}" stroke-width="7" stroke-dasharray="14 10"/>`
        + glyph(cx, cy, r, opts.filled, 1, true);
    } else if (opts.iconImage) {
      circles += picture(cx, cy, r, photo ? 0.45 : 0.3);
    } else {
      circles += (photo ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${opts.background}" fill-opacity="0.72"/>` : "")
        + `<circle cx="${cx}" cy="${cy}" r="${r - 4}" fill="none" stroke="${opts.empty}" stroke-opacity="${photo ? 0.9 : 0.45}" stroke-width="6"/>`
        + (iconInner ? glyph(cx, cy, r, opts.empty, photo ? 0.6 : 0.35) : "");
    }
  }
  const bg = photo
    ? `<image href="${opts.backgroundImage}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/><rect width="${W}" height="${H}" fill="${opts.background}" fill-opacity="0.25"/>`
    : opts.glow
      // lighter centre fading to the card colour well before the edges, so the strip blends into the rest of the pass
      ? `<defs><radialGradient id="glow" cx="50%" cy="50%" r="65%"><stop offset="0" stop-color="${glowColor(opts.background)}"/><stop offset="0.75" stop-color="${opts.background}"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#glow)"/>`
      : `<rect width="${W}" height="${H}" fill="${opts.background}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${bg}${circles}</svg>`;
}

export const sha1Hex = (b: Buffer) => createHash("sha1").update(b).digest("hex");

export function manifestFor(files: Record<string, Buffer>) {
  return Object.fromEntries(Object.entries(files).map(([name, data]) => [name, sha1Hex(data)]));
}

/** Detached PKCS#7 signature of manifest.json, signed by the Pass Type ID cert and chained to Apple WWDR. */
export function signManifest(manifest: Buffer, material: { certPem: string; keyPem: string }, wwdrPem: string, signingTime = new Date()) {
  const cert = forge.pki.certificateFromPem(material.certPem);
  const key = forge.pki.privateKeyFromPem(material.keyPem);
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(manifest.toString("binary"));
  p7.addCertificate(cert);
  p7.addCertificate(forge.pki.certificateFromPem(wwdrPem));
  p7.addSigner({
    key: key as forge.pki.rsa.PrivateKey,
    certificate: cert,
    digestAlgorithm: forge.pki.oids.sha256!,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType!, value: forge.pki.oids.data! },
      { type: forge.pki.oids.messageDigest! },
      { type: forge.pki.oids.signingTime!, value: signingTime as unknown as string },
    ],
  });
  p7.sign({ detached: true });
  return Buffer.from(forge.asn1.toDer(p7.toAsn1()).getBytes(), "binary");
}

export function packagePass(files: Record<string, Buffer>, material: { certPem: string; keyPem: string }, wwdrPem: string) {
  const manifest = Buffer.from(JSON.stringify(manifestFor(files)));
  const signature = signManifest(manifest, material, wwdrPem);
  return zipStore([...Object.entries(files).map(([name, data]) => ({ name, data })), { name: "manifest.json", data: manifest }, { name: "signature", data: signature }]);
}
