/**
 * Account emails (sign-up code, password-reset code…) sent by our own server through Supabase's "Send Email Hook":
 * signed by VAYRO, or by the partner for accounts created on a partner's domain (white label). Pure: no network.
 */
import { escapeHtml } from "./template";

export type AuthEmailKind = "signup" | "recovery" | "email_change" | "reauthentication" | "other";
export type AuthEmailBrand = { name: string; logoUrl: string | null; dark: string; accent: string };
type L = "fr" | "ar" | "en";

const T: Record<AuthEmailKind, Record<L, { subject: string; title: string; intro: string; ignore: string }>> = {
  signup: {
    fr: { subject: "Votre code : {code}", title: "Votre code de confirmation", intro: "Entrez ce code sur la page d'inscription pour activer votre compte {brand}.", ignore: "Si vous n'avez pas demandé de compte, ignorez cet e-mail." },
    ar: { subject: "رمزك: {code}", title: "رمز تأكيد حسابك", intro: "أدخل هذا الرمز في صفحة التسجيل لتفعيل حسابك في {brand}.", ignore: "إذا لم تطلب إنشاء حساب، تجاهل هذه الرسالة." },
    en: { subject: "Your code: {code}", title: "Your confirmation code", intro: "Enter this code on the sign-up page to activate your {brand} account.", ignore: "If you didn't ask for an account, ignore this email." },
  },
  recovery: {
    fr: { subject: "Code de réinitialisation : {code}", title: "Réinitialiser votre mot de passe", intro: "Entrez ce code avec votre nouveau mot de passe {brand}.", ignore: "Si vous n'avez rien demandé, ignorez cet e-mail : votre mot de passe ne change pas." },
    ar: { subject: "رمز تغيير كلمة السر: {code}", title: "تغيير كلمة السر", intro: "أدخل هذا الرمز مع كلمة السر الجديدة لحسابك في {brand}.", ignore: "إذا لم تطلب ذلك، تجاهل هذه الرسالة: كلمة السر لن تتغير." },
    en: { subject: "Reset code: {code}", title: "Reset your password", intro: "Enter this code with your new {brand} password.", ignore: "If you didn't ask for this, ignore this email: your password stays the same." },
  },
  email_change: {
    fr: { subject: "Code de confirmation : {code}", title: "Confirmer votre adresse e-mail", intro: "Entrez ce code pour confirmer le changement d'adresse de votre compte {brand}.", ignore: "Si vous n'avez rien demandé, ignorez cet e-mail." },
    ar: { subject: "رمز التأكيد: {code}", title: "تأكيد بريدك الإلكتروني", intro: "أدخل هذا الرمز لتأكيد تغيير بريد حسابك في {brand}.", ignore: "إذا لم تطلب ذلك، تجاهل هذه الرسالة." },
    en: { subject: "Confirmation code: {code}", title: "Confirm your email address", intro: "Enter this code to confirm the new address of your {brand} account.", ignore: "If you didn't ask for this, ignore this email." },
  },
  reauthentication: {
    fr: { subject: "Code de vérification : {code}", title: "Code de vérification", intro: "Entrez ce code pour confirmer cette action sur votre compte {brand}.", ignore: "Si vous n'avez rien demandé, ignorez cet e-mail." },
    ar: { subject: "رمز التحقق: {code}", title: "رمز التحقق", intro: "أدخل هذا الرمز لتأكيد هذه العملية على حسابك في {brand}.", ignore: "إذا لم تطلب ذلك، تجاهل هذه الرسالة." },
    en: { subject: "Verification code: {code}", title: "Verification code", intro: "Enter this code to confirm this action on your {brand} account.", ignore: "If you didn't ask for this, ignore this email." },
  },
  other: {
    fr: { subject: "Votre code : {code}", title: "Votre code", intro: "Voici votre code pour votre compte {brand}.", ignore: "Si vous n'avez rien demandé, ignorez cet e-mail." },
    ar: { subject: "رمزك: {code}", title: "رمزك", intro: "هذا هو رمزك لحسابك في {brand}.", ignore: "إذا لم تطلب ذلك، تجاهل هذه الرسالة." },
    en: { subject: "Your code: {code}", title: "Your code", intro: "Here is your code for your {brand} account.", ignore: "If you didn't ask for this, ignore this email." },
  },
};
const VALID: Record<L, string> = { fr: "Ce code est valable 10 minutes.", ar: "هذا الرمز صالح لمدة 10 دقائق.", en: "This code is valid for 10 minutes." };

export const authEmailKind = (action: string): AuthEmailKind =>
  action === "signup" || action === "recovery" || action === "email_change" || action === "reauthentication" ? action : "other";

export function renderAuthEmail(kind: AuthEmailKind, locale: string | null | undefined, code: string, brand: AuthEmailBrand) {
  const l: L = locale === "ar" || locale === "en" ? locale : "fr";
  const t = T[kind][l];
  const fill = (s: string) => s.replaceAll("{code}", code).replaceAll("{brand}", brand.name);
  const dir = l === "ar" ? "rtl" : "ltr";
  const name = escapeHtml(brand.name);
  const header = brand.logoUrl
    ? `<img src="${escapeHtml(brand.logoUrl)}" alt="${name}" height="40" style="height:40px;max-width:160px;object-fit:contain;display:inline-block;vertical-align:middle"> <span style="font-size:16px;font-weight:700;color:#111827;vertical-align:middle">${name}</span>`
    : `<span style="font-size:18px;font-weight:800;letter-spacing:${brand.name === "VAYRO" ? "4px" : "0"};color:#111827">${name}</span>`;
  const html = `<!doctype html><html lang="${l}" dir="${dir}"><body style="margin:0;background:#f3f4f6;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:480px;background:#ffffff;border-radius:20px;padding:28px 24px;text-align:center" dir="${dir}">
<tr><td style="padding-bottom:18px">${header}</td></tr>
<tr><td>
<h1 style="margin:0 0 10px;font-size:22px;color:#111827">${escapeHtml(t.title)}</h1>
<p style="margin:0 0 22px;font-size:15px;color:#4b5563;line-height:1.5">${escapeHtml(fill(t.intro))}</p>
<div dir="ltr" style="display:inline-block;padding:14px 22px;border-radius:14px;background:${brand.dark};color:${brand.accent};font-family:monospace;font-size:34px;font-weight:700;letter-spacing:8px">${escapeHtml(code)}</div>
<p style="margin:22px 0 0;font-size:13px;color:#6b7280;line-height:1.5">${escapeHtml(VALID[l])}<br>${escapeHtml(t.ignore)}</p>
</td></tr>
<tr><td style="padding-top:22px;font-size:12px;color:#9ca3af">${name}</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${t.title}\n\n${fill(t.intro)}\n\n${code}\n\n${VALID[l]}\n${t.ignore}\n\n${brand.name}`;
  return { subject: fill(t.subject), html, text };
}

/**
 * Standard Webhooks signature (what Supabase Auth hooks send): base64 HMAC-SHA256 of "id.timestamp.body" with the
 * secret ("v1,whsec_<base64>"), in the "webhook-signature" header ("v1,<sig>" entries separated by spaces).
 */
export async function verifyHookSignature(secret: string, id: string | null, timestamp: string | null, signatureHeader: string | null, body: string, now = Date.now()) {
  if (!secret || !id || !timestamp || !signatureHeader) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(now / 1000 - ts) > 300) return false; // replay window: 5 minutes
  const raw = secret.replace(/^v1,/, "").replace(/^whsec_/, "");
  const key = await crypto.subtle.importKey("raw", Buffer.from(raw, "base64"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = Buffer.from(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`)));
  return signatureHeader.split(" ").some((part) => {
    const [version, value] = part.split(",");
    if (version !== "v1" || !value) return false;
    const given = Buffer.from(value, "base64");
    return given.length === sig.length && timingSafe(given, sig);
  });
}

function timingSafe(a: Buffer, b: Buffer) {
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}
