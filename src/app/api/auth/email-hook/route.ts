import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { brandForHost, brandForPartner, VAYRO_BRAND, type Brand } from "@/lib/brand";
import { partnerThemeVars } from "@/lib/brand/palette";
import { authEmailKind, renderAuthEmail, verifyHookSignature, type AuthEmailBrand } from "@/lib/email/auth-email";
import { fromHeader, isTestAddress, resendCreds, sendOne } from "@/lib/email/resend";

/**
 * Supabase Auth "Send Email Hook": Supabase hands us each account email (sign-up code, password-reset code…) and we
 * send it through Resend, signed by VAYRO — or by the partner when the account belongs to a partner's domain.
 * Only Supabase can call it (Standard Webhooks signature with SEND_EMAIL_HOOK_SECRET).
 */
export const dynamic = "force-dynamic";

type Payload = {
  user: { id: string; email: string; new_email?: string; user_metadata?: { locale?: string; signup_partner?: string } };
  email_data: { token: string; token_new?: string; redirect_to?: string; email_action_type: string; site_url?: string };
};

const fail = (status: number, message: string) => NextResponse.json({ error: { http_code: status, message } }, { status });

/** Which brand signs this account's emails: the domain the request came from, else the domain it signed up on, else its business's partner. */
async function brandFor(p: Payload): Promise<Brand> {
  try {
    const host = p.email_data.redirect_to ? new URL(p.email_data.redirect_to).host : null;
    const byHost = await brandForHost(host);
    if (byHost.partnerId) return byHost;
  } catch { /* malformed redirect: ignore */ }
  const tagged = p.user.user_metadata?.signup_partner;
  if (tagged && /^[0-9a-f-]{36}$/.test(tagged)) {
    const b = await brandForPartner(tagged);
    if (b.partnerId) return b;
  }
  const { data } = await createAdminClient().from("merchant_members").select("merchant:merchants(partner_id)").eq("user_id", p.user.id).eq("is_support", false).limit(1).maybeSingle();
  const partnerId = (data?.merchant as { partner_id: string | null } | null)?.partner_id;
  return partnerId ? brandForPartner(partnerId) : VAYRO_BRAND;
}

function emailBrand(b: Brand): AuthEmailBrand {
  if (!b.partnerId) return { name: "VAYRO", logoUrl: null, dark: "#101828", accent: "#C6F36B" };
  const v = partnerThemeVars(b.primary, b.accent);
  return { name: b.name, logoUrl: b.logoUrl, dark: v["--color-ink-900"]!, accent: v["--color-lime-300"]! };
}

export async function POST(req: Request) {
  const body = await req.text();
  const secret = process.env.SEND_EMAIL_HOOK_SECRET ?? "";
  if (!(await verifyHookSignature(secret, req.headers.get("webhook-id"), req.headers.get("webhook-timestamp"), req.headers.get("webhook-signature"), body))) {
    return fail(401, "invalid signature");
  }
  let p: Payload;
  try { p = JSON.parse(body) as Payload; } catch { return fail(400, "invalid payload"); }
  if (!p?.user?.email || !p.email_data?.token) return fail(400, "invalid payload");

  const creds = await resendCreds();
  if (!creds) return fail(500, "email provider not configured");
  const brand = emailBrand(await brandFor(p));
  const kind = authEmailKind(p.email_data.email_action_type);
  const locale = p.user.user_metadata?.locale;

  // secure email change: one code to the current address, one to the new one
  const sends: { to: string; code: string }[] = [{ to: p.user.email, code: p.email_data.token }];
  if (kind === "email_change" && p.user.new_email && p.email_data.token_new) sends.push({ to: p.user.new_email, code: p.email_data.token_new });

  for (const s of sends) {
    if (isTestAddress(s.to)) continue; // test addresses never get real mail
    const m = renderAuthEmail(kind, locale, s.code, brand);
    const r = await sendOne(creds, { from: fromHeader(brand.name, creds.fromEmail), to: [s.to], subject: m.subject, html: m.html, text: m.text });
    if (!r.ok) {
      console.error("auth email hook: send failed", kind, r.error);
      return fail(502, "email not sent");
    }
  }
  return NextResponse.json({});
}
