import { renderBrandedEmail } from "./template";

/**
 * "Here is your card" e-mail (pure: no network): sent to the address stored on the customer record, when the customer
 * asks for it from the sign-up page (already enrolled) or when the merchant sends it from the dashboard.
 */
type L = "fr" | "ar" | "en";
const lang = (l: string | null | undefined): L => (l === "ar" || l === "en" ? l : "fr");
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");

const T = {
  subject: { fr: "Votre carte de fidélité {m}", ar: "بطاقة الولاء الخاصة بك من {m}", en: "Your {m} loyalty card" },
  title: { fr: "Voici votre carte, {p} !", ar: "هذه بطاقتك يا {p}!", en: "Here is your card, {p}!" },
  titleAnon: { fr: "Voici votre carte !", ar: "هذه بطاقتك!", en: "Here is your card!" },
  body: { fr: "Voici le lien de votre carte de fidélité « {prog} » chez {m}.", ar: "هذا رابط بطاقة الولاء «{prog}» الخاصة بك عند {m}.", en: "Here is the link to your \"{prog}\" loyalty card at {m}." },
  wallet: { fr: "Ouvrez-le sur votre téléphone et appuyez sur « Ajouter à Apple Wallet » ou « Ajouter à Google Wallet » : votre carte sera toujours avec vous.", ar: "افتحه على هاتفك واضغط على «Ajouter à Apple Wallet» أو «Ajouter à Google Wallet» لتبقى بطاقتك دائمًا معك.", en: "Open it on your phone and tap \"Add to Apple Wallet\" or \"Add to Google Wallet\": your card will always be with you." },
  cta: { fr: "Ouvrir ma carte", ar: "فتح بطاقتي", en: "Open my card" },
  footer: { fr: "Vous recevez cet e-mail car le lien de votre carte {m} a été demandé. Si ce n'était pas vous, ignorez-le : votre carte reste à vous.", ar: "تصلك هذه الرسالة لأنه تم طلب رابط بطاقتك من {m}. إذا لم تكن أنت من طلبه فتجاهلها: بطاقتك تبقى لك.", en: "You get this email because the link to your {m} card was requested. If it wasn't you, ignore it: your card stays yours." },
} as const;

export type CardLinkEmailInput = { locale: string | null; merchantName: string; programName: string; firstName: string | null; logoUrl: string | null; color: string | null; url: string };

export function renderCardLinkEmail(o: CardLinkEmailInput) {
  const l = lang(o.locale);
  const m = o.merchantName;
  const subject = fill(T.subject[l], { m });
  const title = o.firstName ? fill(T.title[l], { p: o.firstName }) : T.titleAnon[l];
  const { html, text } = renderBrandedEmail({
    locale: l, headerName: m, logoUrl: o.logoUrl, color: o.color ?? "#101828", title,
    paragraphs: [fill(T.body[l], { prog: o.programName, m }), T.wallet[l]],
    cta: { label: T.cta[l], url: o.url }, footer: fill(T.footer[l], { m }),
  });
  return { subject, html, text };
}
