/**
 * Campaign email (merchant-branded, inline styles for every mail client). Pure: no network.
 * The merchant's text is escaped; line breaks become paragraphs.
 */
type L = "fr" | "ar" | "en";
const lang = (l: string): L => (l === "ar" || l === "en" ? l : "fr");
const TXT = {
  card: { fr: "Voir ma carte de fidélité", ar: "عرض بطاقة الولاء", en: "See my loyalty card" },
  coupon: { fr: "Votre code", ar: "رمزك", en: "Your code" },
  why: { fr: "Vous recevez cet e-mail car vous êtes client(e) de {m} et avez accepté de recevoir ses offres.", ar: "تصلك هذه الرسالة لأنك زبون لدى {m} ووافقت على تلقي عروضه.", en: "You get this email because you are a customer of {m} and agreed to receive its offers." },
  unsub: { fr: "Se désinscrire", ar: "إلغاء الاشتراك", en: "Unsubscribe" },
} as const;

export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export function renderCampaignEmail(o: {
  locale: string; merchantName: string; logoUrl: string | null; color: string; subject: string; body: string;
  couponCode?: string | null; cardUrl?: string | null; unsubscribeUrl: string;
}) {
  const l = lang(o.locale);
  const dir = l === "ar" ? "rtl" : "ltr";
  const color = /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : "#101828";
  const m = escapeHtml(o.merchantName);
  const paragraphs = o.body.split(/\n{2,}|\r\n\r\n/).map((p) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:#1f2937">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("");
  const header = o.logoUrl
    ? `<img src="${escapeHtml(o.logoUrl)}" alt="${m}" height="44" style="display:block;height:44px;max-width:180px;border:0">`
    : `<div style="font-size:20px;font-weight:700;color:#ffffff">${m}</div>`;
  const coupon = o.couponCode
    ? `<table role="presentation" width="100%" style="margin:6px 0 18px"><tr><td style="border:2px dashed ${color};border-radius:14px;padding:14px;text-align:center"><div style="font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#6b7280">${TXT.coupon[l]}</div><div style="font-family:monospace;font-size:24px;font-weight:700;letter-spacing:3px;color:#111827">${escapeHtml(o.couponCode)}</div></td></tr></table>`
    : "";
  const cta = o.cardUrl
    ? `<table role="presentation" style="margin:8px 0 4px"><tr><td style="background:${color};border-radius:12px"><a href="${escapeHtml(o.cardUrl)}" style="display:inline-block;padding:13px 22px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none">${TXT.card[l]}</a></td></tr></table>`
    : "";
  const html = `<!doctype html><html lang="${l}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(o.subject)}</title></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" style="background:#f3f4f6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:20px;overflow:hidden" dir="${dir}">
<tr><td style="background:${color};padding:20px 24px">${header}</td></tr>
<tr><td style="padding:26px 24px 20px;text-align:${dir === "rtl" ? "right" : "left"}">${paragraphs}${coupon}${cta}</td></tr>
<tr><td style="padding:16px 24px 22px;border-top:1px solid #e5e7eb;font-size:12px;line-height:1.5;color:#6b7280;text-align:${dir === "rtl" ? "right" : "left"}">${TXT.why[l].replace("{m}", m)}<br><a href="${escapeHtml(o.unsubscribeUrl)}" style="color:#6b7280">${TXT.unsub[l]}</a></td></tr>
</table></td></tr></table></body></html>`;
  const text = [o.merchantName, "", o.body, ...(o.couponCode ? ["", `${TXT.coupon[l]} : ${o.couponCode}`] : []), ...(o.cardUrl ? ["", `${TXT.card[l]} : ${o.cardUrl}`] : []), "", "—", TXT.why[l].replace("{m}", o.merchantName), `${TXT.unsub[l]} : ${o.unsubscribeUrl}`].join("\n");
  return { html, text };
}

/** Generic branded layout for automatic emails: header (logo or name), title, paragraphs, optional extra block and button, footer. */
export function renderBrandedEmail(o: {
  locale: string; headerName: string; logoUrl: string | null; color: string; title: string; paragraphs: string[];
  extraHtml?: string; extraText?: string; cta?: { label: string; url: string } | null; footer: string; unsubscribeUrl?: string | null;
}) {
  const l = lang(o.locale);
  const dir = l === "ar" ? "rtl" : "ltr";
  const align = dir === "rtl" ? "right" : "left";
  const color = /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : "#101828";
  const header = o.logoUrl
    ? `<img src="${escapeHtml(o.logoUrl)}" alt="${escapeHtml(o.headerName)}" height="44" style="display:block;height:44px;max-width:180px;border:0">`
    : `<div style="font-size:20px;font-weight:700;color:#ffffff">${escapeHtml(o.headerName)}</div>`;
  const ps = o.paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:#1f2937">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("");
  const cta = o.cta ? `<table role="presentation" style="margin:8px 0 4px"><tr><td style="background:${color};border-radius:12px"><a href="${escapeHtml(o.cta.url)}" style="display:inline-block;padding:13px 22px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none">${escapeHtml(o.cta.label)}</a></td></tr></table>` : "";
  const html = `<!doctype html><html lang="${l}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(o.title)}</title></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" style="background:#f3f4f6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:20px;overflow:hidden" dir="${dir}">
<tr><td style="background:${color};padding:20px 24px">${header}</td></tr>
<tr><td style="padding:26px 24px 20px;text-align:${align}"><h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#111827">${escapeHtml(o.title)}</h1>${ps}${o.extraHtml ?? ""}${cta}</td></tr>
<tr><td style="padding:16px 24px 22px;border-top:1px solid #e5e7eb;font-size:12px;line-height:1.5;color:#6b7280;text-align:${align}">${escapeHtml(o.footer)}${o.unsubscribeUrl ? `<br><a href="${escapeHtml(o.unsubscribeUrl)}" style="color:#6b7280">${TXT.unsub[l]}</a>` : ""}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [o.title, "", ...o.paragraphs.flatMap((p) => [p, ""]), ...(o.extraText ? [o.extraText, ""] : []), ...(o.cta ? [`${o.cta.label} : ${o.cta.url}`, ""] : []), "—", o.footer, ...(o.unsubscribeUrl ? [`${TXT.unsub[l]} : ${o.unsubscribeUrl}`] : [])].join("\n");
  return { html, text };
}
