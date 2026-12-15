import { escapeHtml, renderBrandedEmail } from "./template";
import { formatGiftAmount } from "@/lib/gift-cards/format";

/**
 * The e-mail that delivers a carte cadeau (pure: no network). The person who receives it opens the link,
 * enters first name, phone and birthday, and gets the gift card in their Wallet.
 */
type L = "fr" | "ar" | "en";
const lang = (l: string | null | undefined): L => (l === "ar" || l === "en" ? l : "fr");
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");

const T = {
  subjectFrom: { fr: "🎁 {s} vous offre une carte cadeau {m}", ar: "🎁 {s} أهداك بطاقة هدية من {m}", en: "🎁 {s} sent you a {m} gift card" },
  subject: { fr: "🎁 Vous avez reçu une carte cadeau {m}", ar: "🎁 وصلتك بطاقة هدية من {m}", en: "🎁 You received a {m} gift card" },
  title: { fr: "Une carte cadeau pour vous{n} !", ar: "بطاقة هدية لك{n}!", en: "A gift card for you{n}!" },
  offered: { fr: "{s} vous offre une carte cadeau chez {m} : {t}.", ar: "{s} أهداك بطاقة هدية عند {m}: {t}.", en: "{s} is giving you a gift card at {m}: {t}." },
  offeredAnon: { fr: "Vous avez reçu une carte cadeau chez {m} : {t}.", ar: "وصلتك بطاقة هدية عند {m}: {t}.", en: "You received a gift card at {m}: {t}." },
  how: {
    fr: "Pour la recevoir, ouvrez le lien ci-dessous et entrez votre prénom, votre numéro de téléphone et votre date de naissance. Vous pourrez ensuite l'ajouter à Apple Wallet ou Google Wallet.",
    ar: "لاستلامها، افتح الرابط أدناه وأدخل اسمك ورقم هاتفك وتاريخ ميلادك. بعدها يمكنك إضافتها إلى Apple Wallet أو Google Wallet.",
    en: "To get it, open the link below and enter your first name, phone number and date of birth. You can then add it to Apple Wallet or Google Wallet.",
  },
  rules: { fr: "Utilisable une seule fois, en caisse, avec le numéro de téléphone que vous aurez donné.", ar: "تُستعمل مرة واحدة فقط عند الدفع، بنفس رقم الهاتف الذي ستدخله.", en: "It can be used once, at checkout, with the phone number you give." },
  until: { fr: "Valable jusqu'au {d}.", ar: "صالحة حتى {d}.", en: "Valid until {d}." },
  card: { fr: "Carte cadeau", ar: "بطاقة هدية", en: "Gift card" },
  cta: { fr: "Recevoir ma carte cadeau", ar: "استلام بطاقة الهدية", en: "Get my gift card" },
  footerFrom: { fr: "Vous recevez cet e-mail car {s} vous a offert une carte cadeau {m}. Si vous ne connaissez pas cette personne, ignorez-le.", ar: "تصلك هذه الرسالة لأن {s} أهداك بطاقة هدية من {m}. إذا كنت لا تعرف هذا الشخص فتجاهلها.", en: "You get this email because {s} gave you a {m} gift card. If you don't know this person, ignore it." },
  footer: { fr: "Vous recevez cet e-mail car une carte cadeau {m} vous a été offerte.", ar: "تصلك هذه الرسالة لأنك تلقيت بطاقة هدية من {m}.", en: "You get this email because you were given a {m} gift card." },
} as const;

export type GiftEmailInput = {
  locale: string; timezone?: string | null; merchantName: string; logoUrl: string | null; color: string; cardColor: string; cardText: string;
  title: string; amount_millimes: number | string | null; message: string | null; sender_name: string | null; recipient_name: string | null;
  expires_at: string | null; url: string;
};

export function renderGiftEmail(o: GiftEmailInput) {
  const l = lang(o.locale);
  const m = o.merchantName;
  const amount = formatGiftAmount(o.amount_millimes, l);
  const gift = amount ? `${o.title} (${amount})` : o.title;
  const date = o.expires_at ? new Date(o.expires_at).toLocaleDateString(l === "ar" ? "ar-TN" : l === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: o.timezone || "Africa/Tunis" }) : null;
  const subject = o.sender_name ? fill(T.subjectFrom[l], { s: o.sender_name, m }) : fill(T.subject[l], { m });
  const title = fill(T.title[l], { n: o.recipient_name ? (l === "ar" ? ` يا ${o.recipient_name}` : `, ${o.recipient_name}`) : "" });
  const paragraphs = [
    o.sender_name ? fill(T.offered[l], { s: o.sender_name, m, t: gift }) : fill(T.offeredAnon[l], { m, t: gift }),
    T.how[l],
    [date ? fill(T.until[l], { d: date }) : "", T.rules[l]].filter(Boolean).join(" "),
  ];
  const bg = /^#[0-9a-f]{6}$/i.test(o.cardColor) ? o.cardColor : "#7C2D4B";
  const fg = /^#[0-9a-f]{6}$/i.test(o.cardText) ? o.cardText : "#FFFFFF";
  const quote = o.message
    ? `<div style="margin-top:14px;padding:12px 14px;background:rgba(255,255,255,0.14);border-radius:12px;font-size:15px;line-height:1.5;font-style:italic">“${escapeHtml(o.message).replace(/\n/g, "<br>")}”${o.sender_name ? `<div style="margin-top:6px;font-size:13px;font-style:normal;opacity:0.9">— ${escapeHtml(o.sender_name)}</div>` : ""}</div>`
    : "";
  const extraHtml = `<table role="presentation" width="100%" style="margin:4px 0 18px"><tr><td style="background:${bg};border-radius:18px;padding:22px;color:${fg}">`
    + `<div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;opacity:0.85">🎁 ${escapeHtml(T.card[l])} · ${escapeHtml(m)}</div>`
    + `<div style="margin-top:8px;font-size:38px;font-weight:800;line-height:1.1">${escapeHtml(amount ?? o.title)}</div>`
    + (amount ? `<div style="margin-top:6px;font-size:16px;font-weight:600">${escapeHtml(o.title)}</div>` : "")
    + quote + `</td></tr></table>`;
  const extraText = [`🎁 ${T.card[l]} · ${m}`, gift, ...(o.message ? [`“${o.message}”${o.sender_name ? ` — ${o.sender_name}` : ""}`] : [])].join("\n");
  const footer = o.sender_name ? fill(T.footerFrom[l], { s: o.sender_name, m }) : fill(T.footer[l], { m });
  const { html, text } = renderBrandedEmail({ locale: l, headerName: m, logoUrl: o.logoUrl, color: o.color, title, paragraphs, extraHtml, extraText, cta: { label: T.cta[l], url: o.url }, footer });
  return { subject, html, text };
}
