"use server";
import { getBrand } from "@/lib/brand";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicEnv } from "@/lib/env";
import { safeNext, type ActionState } from "@/lib/action";
import { getLocale } from "next-intl/server";
import { clientIp } from "@/lib/request";
import { IG_REF_COOKIE, signupCodeOf } from "@/lib/ig-sales/core";

const KNOWN = new Set(["invalid_credentials", "email_not_confirmed", "user_already_exists", "weak_password", "over_email_send_rate_limit", "email_address_invalid", "otp_expired", "invalid_code"]);
function mapAuthError(code?: string) {
  if (!code) return "generic";
  if (code === "email_address_invalid") return "invalid_email";
  if (code.includes("rate_limit") && code !== "over_email_send_rate_limit") return "rate_limited";
  return KNOWN.has(code) ? code : "generic";
}


async function allow(action: string, max: number, windowSeconds: number, subject = "") {
  try {
    const key = `${action}:${await clientIp()}${subject ? `:${subject}` : ""}`;
    const { data } = await createAdminClient().rpc("check_rate_limit", { p_key: key, p_max: max, p_window_seconds: windowSeconds });
    return data !== false;
  } catch {
    return true; // never lock users out because the limiter is unavailable; Supabase Auth has its own limits
  }
}

const email = z.email().max(254).transform((v) => v.toLowerCase().trim());
const password = z.string().min(8).max(72).regex(/[A-Za-z]/).regex(/[0-9]/);

export async function signIn(_: ActionState, form: FormData): Promise<ActionState> {
  const parsed = z.object({ email, password: z.string().min(1).max(72) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "invalid_credentials" };
  // per account+IP (brute force) and per IP (credential stuffing); shops often share one IP
  if (!(await allow("login", 8, 300, parsed.data.email)) || !(await allow("login-ip", 60, 300))) return { error: "rate_limited" };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error?.code === "email_not_confirmed") {
    await supabase.auth.resend({ type: "signup", email: parsed.data.email });
    return { error: "email_not_confirmed", data: { email: parsed.data.email, verify: true } };
  }
  if (error) return { error: mapAuthError(error.code) };
  let next = safeNext(form.get("next"));
  // sales reps own a demo business, but their home after signing in is the sales portal
  if (next === "/dashboard" && !form.get("next")) {
    const { data: rep } = await supabase.rpc("my_sales_rep");
    if (rep) next = "/sales";
  }
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") redirect(`/account/mfa?next=${encodeURIComponent(next)}`);
  redirect(next);
}

export async function signUp(_: ActionState, form: FormData): Promise<ActionState> {
  const parsed = z.object({ fullName: z.string().trim().min(2).max(80), email, password }).safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return { error: field === "password" ? "weak_password" : field === "email" ? "invalid_email" : "required", fieldErrors: { [String(field)]: "1" } };
  }
  if (!(await allow("signup", 20, 3600))) return { error: "rate_limited" };
  const next = safeNext(form.get("next"), "/onboarding");
  const supabase = await createClient();
  // came through the personal sign-up link of an Instagram conversation: kept with the account, so the business is
  // linked to that conversation even when the e-mail confirmation opens in another browser
  const igRef = signupCodeOf((await cookies()).get(IG_REF_COOKIE)?.value);
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${await siteUrl()}/auth/confirm?next=${encodeURIComponent(next)}`,
      // signup_partner: which brand signs the account emails (code, password reset) — a label only, grants nothing
      data: { full_name: parsed.data.fullName, locale: await getLocale(), ...((await getBrand()).partnerId ? { signup_partner: (await getBrand()).partnerId } : {}), ...(igRef ? { ig_ref: igRef } : {}) },
    },
  });
  if (error) return { error: mapAuthError(error.code) };
  // Supabase returns a user with no identities when the email is already registered (anti-enumeration)
  if (data.user && data.user.identities?.length === 0) return { ok: true, data: { email: parsed.data.email } };
  if (data.session) redirect(next);
  return { ok: true, data: { email: parsed.data.email, next } };
}

/**
 * Sign-up confirmation by a 6-digit code (valid 10 minutes) instead of a link: mail apps that pre-open links
 * and links opened in another browser no longer break the confirmation.
 */
export async function verifySignupCode(_: ActionState, form: FormData): Promise<ActionState> {
  const parsed = z.object({ email, code: z.string().trim().regex(/^\d{6}$/) }).safeParse({ email: form.get("email"), code: String(form.get("code") ?? "").replace(/\s/g, "") });
  if (!parsed.success) return { error: "invalid_code" };
  if (!(await allow("verify", 10, 600, parsed.data.email))) return { error: "rate_limited" };
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ email: parsed.data.email, token: parsed.data.code, type: "signup" });
  if (error) return { error: error.code === "otp_expired" ? "otp_expired" : "invalid_code" };
  redirect(safeNext(form.get("next"), "/onboarding"));
}

export async function resendSignupCode(emailAddress: string) {
  const parsed = email.safeParse(emailAddress);
  if (!parsed.success) return { ok: false as const, error: "invalid_email" };
  if (!(await allow("resend", 3, 600, parsed.data))) return { ok: false as const, error: "rate_limited" };
  const { error } = await (await createClient()).auth.resend({ type: "signup", email: parsed.data });
  return error ? { ok: false as const, error: mapAuthError(error.code) } : { ok: true as const };
}

export async function requestPasswordReset(_: ActionState, form: FormData): Promise<ActionState> {
  const parsed = z.object({ email }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "invalid_email" };
  if (!(await allow("reset", 5, 3600))) return { error: "rate_limited" };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, { redirectTo: `${await siteUrl()}/auth/confirm?next=/reset-password` });
  return { ok: true, data: { email: parsed.data.email } }; // same answer whether or not the account exists
}

/** Password reset by the 6-digit code from the email (valid 10 minutes), then the new password, in one step. */
export async function resetPasswordWithCode(_: ActionState, form: FormData): Promise<ActionState> {
  const parsed = z.object({ email, code: z.string().regex(/^\d{6}$/), password }).safeParse({
    email: form.get("email"), code: String(form.get("code") ?? "").replace(/\s/g, ""), password: form.get("password"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.path[0] === "password" ? "weak_password" : "invalid_code" };
  if (!(await allow("reset-code", 10, 600, parsed.data.email))) return { error: "rate_limited" };
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ email: parsed.data.email, token: parsed.data.code, type: "recovery" });
  if (error) return { error: "invalid_code" };
  const { error: e2 } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (e2) return { error: mapAuthError(e2.code) };
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") redirect("/account/mfa?next=/dashboard");
  redirect("/dashboard");
}

export async function resendResetCode(emailAddress: string) {
  const parsed = email.safeParse(emailAddress);
  if (!parsed.success) return { ok: false as const, error: "invalid_email" };
  if (!(await allow("reset", 5, 3600))) return { ok: false as const, error: "rate_limited" };
  await (await createClient()).auth.resetPasswordForEmail(parsed.data, { redirectTo: `${await siteUrl()}/auth/confirm?next=/reset-password` });
  return { ok: true as const };
}

export async function updatePassword(_: ActionState, form: FormData): Promise<ActionState> {
  const parsed = z.object({ password }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: "weak_password" };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: mapAuthError(error.code) };
  redirect("/dashboard");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

/** Links in sign-up / reset emails bring people back to the domain they used (VAYRO or a partner's). */
async function siteUrl() {
  const b = await getBrand();
  return b.domain ? `https://${b.domain}` : publicEnv.NEXT_PUBLIC_APP_URL;
}
