"use server";
import { revalidatePath } from "next/cache";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { isPlatformAdmin, requireMerchant, requirePlatformAdmin } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret, encryptSecret, hint } from "@/lib/crypto/vault";
import { integrationRow as current, loadCredentials, secretAad as aad } from "@/lib/integrations";
import { normalizePrivateKey, verifyGoogleCredentials } from "@/lib/wallet/google";
import { certificateIdentity, createCsr, inspectAppleCertificate, signingMaterial } from "@/lib/wallet/apple-cert";
import { appleWwdrPem } from "@/lib/wallet/apple-wwdr";
import { signManifest } from "@/lib/wallet/apple-pass";
import type { ActionState } from "@/lib/action";

type Provider = "google_wallet" | "apple_wallet" | "resend" | "meta" | "anthropic" | "instagram_vayro";
type Scope = { kind: "platform" } | { kind: "merchant" };

async function resolveScope(scope: Scope) {
  if (scope.kind === "platform") { const u = await requirePlatformAdmin(); return { merchantId: null as string | null, userId: u.id, email: u.email }; }
  const { merchantId, user } = await requireMerchant("integrations.manage");
  // merchant-level Wallet accounts: VAYRO staff only (inside the business account)
  if (!(await isPlatformAdmin())) throw new Error("forbidden");
  return { merchantId, userId: user.id, email: user.email };
}
export async function saveIntegration(scope: Scope, provider: Provider, _: ActionState, form: FormData): Promise<ActionState> {
  const { merchantId, userId } = await resolveScope(scope);
  if ((provider === "resend" || provider === "meta" || provider === "anthropic" || provider === "instagram_vayro") && merchantId) return { error: "forbidden" }; // platform services
  const existing = await current(provider, merchantId);
  const prevSecrets = existing?.secret_ciphertext ? (JSON.parse(decryptSecret(existing.secret_ciphertext, aad(provider, merchantId))) as Record<string, string>) : {};
  const s = (k: string) => String(form.get(k) ?? "").trim();
  let config: Record<string, string>, secrets: Record<string, string>, hints: Record<string, string>;
  if (provider === "meta") {
    const p = z.object({ appId: z.string().regex(/^\d{6,25}$/), graphVersion: z.string().regex(/^v\d{2}\.0$/) }).safeParse({ appId: s("appId"), graphVersion: s("graphVersion") || "v26.0" });
    if (!p.success) return { error: "validation" };
    const appSecret = s("appSecret") || prevSecrets.appSecret || "";
    if (!/^[a-f0-9]{32}$/i.test(appSecret)) return { error: "invalid_api_key" };
    // the webhook verify token is ours (random), kept across saves; it is pasted in Meta's webhook settings
    const verifyToken = (existing?.config as Record<string, string> | undefined)?.verifyToken || randomBytes(24).toString("base64url");
    config = { ...p.data, verifyToken }; secrets = { appSecret }; hints = { appSecret: hint(appSecret) };
  } else if (provider === "instagram_vayro") {
    // VAYRO's own Instagram account, through the «Vayro studio» Meta app (instagram_basic + instagram_manage_messages)
    const p = z.object({ igUserId: z.string().regex(/^\d{6,25}$/) }).safeParse({ igUserId: s("igUserId") || "17841413759076643" });
    if (!p.success) return { error: "validation" };
    const accessToken = s("accessToken") || prevSecrets.accessToken || "";
    if (!/^[A-Za-z0-9_|.-]{40,1000}$/.test(accessToken)) return { error: "invalid_api_key" };
    // the app secret signs the webhook of this account (/api/ig-sales/webhook); optional until the webhook is set up
    const appId = s("appId") || (existing?.config as Record<string, string> | undefined)?.appId || "1143984845149867";
    if (!/^\d{6,25}$/.test(appId)) return { error: "validation" };
    const appSecret = s("appSecret") || prevSecrets.appSecret || "";
    if (appSecret && !/^[a-f0-9]{32}$/i.test(appSecret)) return { error: "invalid_app_secret" };
    // the webhook verify token is ours (random), kept across saves; it is pasted in Meta's webhook settings
    const verifyToken = (existing?.config as Record<string, string> | undefined)?.verifyToken || randomBytes(24).toString("base64url");
    config = { ...p.data, appId, verifyToken };
    secrets = { accessToken, ...(appSecret ? { appSecret } : {}) };
    hints = { accessToken: hint(accessToken), ...(appSecret ? { appSecret: hint(appSecret) } : {}) };
  } else if (provider === "anthropic") {
    const p = z.object({ model: z.enum(["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"]) }).safeParse({ model: s("model") || "claude-opus-5-5" });
    if (!p.success) return { error: "validation" };
    const apiKey = s("apiKey") || prevSecrets.apiKey || "";
    if (!/^sk-ant-[A-Za-z0-9_-]{20,300}$/.test(apiKey)) return { error: "invalid_api_key" };
    config = p.data; secrets = { apiKey }; hints = { apiKey: hint(apiKey) };
  } else if (provider === "resend") {
    const p = z.object({ fromEmail: z.email().max(120), fromName: z.string().trim().min(1).max(60) }).safeParse({ fromEmail: s("fromEmail").toLowerCase(), fromName: s("fromName") || "VAYRO" });
    if (!p.success) return { error: "validation" };
    const apiKey = s("apiKey") || prevSecrets.apiKey || "";
    if (!/^re_[A-Za-z0-9_]{10,200}$/.test(apiKey)) return { error: "invalid_api_key" };
    config = p.data; secrets = { apiKey }; hints = { apiKey: hint(apiKey) };
  } else if (provider === "google_wallet") {
    const p = z.object({ issuerId: z.string().regex(/^\d{10,25}$/), serviceAccountEmail: z.email().regex(/\.gserviceaccount\.com$/) }).safeParse({ issuerId: s("issuerId"), serviceAccountEmail: s("serviceAccountEmail") });
    if (!p.success) return { error: "validation" };
    let privateKey = s("privateKey") || prevSecrets.privateKey || "";
    try { privateKey = normalizePrivateKey(privateKey); } catch { return { error: "invalid_private_key" }; }
    config = p.data; secrets = { privateKey }; hints = { privateKey: hint(privateKey.replace(/-----[^-]+-----|\s/g, "")) };
  } else {
    const p = z.object({ teamId: z.string().regex(/^[A-Z0-9]{10}$/), passTypeIdentifier: z.string().regex(/^pass\.[A-Za-z0-9.-]+$/) }).safeParse({ teamId: s("teamId").toUpperCase(), passTypeIdentifier: s("passTypeIdentifier") });
    if (!p.success) return { error: "validation" };
    const certificate = s("certificate") || prevSecrets.certificate || "";
    const password = String(form.get("password") ?? "") || prevSecrets.password || "";
    if (!certificate) return { error: "certificate_unreadable" };
    // The key comes from the .p12 itself, a pasted PEM, or the key generated with our CSR (pendingKey), else the current one.
    const tryKey = (k?: string) => inspectAppleCertificate({ certificate, privateKey: k, password, passTypeIdentifier: p.data.passTypeIdentifier, teamId: p.data.teamId });
    let privateKey = s("privateKey");
    let check = tryKey(privateKey || undefined);
    if (!privateKey && !check.ok && check.error === "private_key_missing") {
      for (const k of [prevSecrets.pendingKey, prevSecrets.privateKey].filter((x): x is string => !!x)) {
        privateKey = k; check = tryKey(k);
        if (check.ok || check.error !== "key_does_not_match_certificate") break;
      }
    }
    if (!check.ok) return { error: check.error };
    secrets = { certificate, privateKey, password };
    config = { ...p.data, certificateExpiresAt: check.expiresAt };
    hints = { certificate: `exp. ${check.expiresAt.slice(0, 10)}` };
  }
  const row = { config, secret_ciphertext: encryptSecret(JSON.stringify(secrets), aad(provider, merchantId)), secret_hints: hints, status: "configured" as const, last_error: null, updated_by: userId };
  const db = createAdminClient();
  const { error } = existing ? await db.from("integrations").update(row).eq("id", existing.id) : await db.from("integrations").insert({ ...row, provider, merchant_id: merchantId });
  if (error) return { error: "generic" };
  await db.from("audit_logs").insert({ merchant_id: merchantId, actor_id: userId, actor_type: scope.kind === "platform" ? "admin" : "user", action: "integration.saved", entity_type: "integration", entity_id: provider, details: { config } });
  revalidatePath(scope.kind === "platform" ? "/admin/integrations" : "/dashboard/integrations");
  return { ok: true };
}

export async function testIntegration(scope: Scope, provider: Provider): Promise<{ ok: boolean; error?: string; detail?: string }> {
  const { merchantId, email } = await resolveScope(scope);
  const creds = await loadCredentials(provider, merchantId);
  if (!creds) return { ok: false, error: "not_configured" };
  const result = provider === "resend"
    ? await testResend(creds, email)
    : provider === "meta"
    ? await testMeta(creds)
    : provider === "anthropic"
    ? await testAnthropic(creds)
    : provider === "instagram_vayro"
    ? await testInstagramVayro(creds)
    : provider === "google_wallet"
    ? await verifyGoogleCredentials({ issuerId: creds.config.issuerId!, serviceAccountEmail: creds.config.serviceAccountEmail!, privateKey: creds.secrets.privateKey! })
    : await testApple(creds);
  const db = createAdminClient();
  const q = db.from("integrations").update(result.ok ? { status: "verified", last_verified_at: new Date().toISOString(), last_error: null } : { status: "error", last_error: result.error }).eq("provider", provider);
  await (merchantId ? q.eq("merchant_id", merchantId) : q.is("merchant_id", null));
  revalidatePath(scope.kind === "platform" ? "/admin/integrations" : "/dashboard/integrations");
  return result.ok ? { ok: true, detail: "issuerName" in result ? result.issuerName : undefined } : { ok: false, error: result.error };
}

export async function removeIntegration(scope: Scope, provider: Provider) {
  const { merchantId, userId } = await resolveScope(scope);
  const db = createAdminClient();
  const q = db.from("integrations").delete().eq("provider", provider);
  await (merchantId ? q.eq("merchant_id", merchantId) : q.is("merchant_id", null));
  await db.from("audit_logs").insert({ merchant_id: merchantId, actor_id: userId, actor_type: scope.kind === "platform" ? "admin" : "user", action: "integration.removed", entity_type: "integration", entity_id: provider });
  revalidatePath(scope.kind === "platform" ? "/admin/integrations" : "/dashboard/integrations");
}

/** Meta: the App ID + App Secret pair, checked with an app access token. */
async function testMeta(creds: { config: Record<string, string>; secrets: Record<string, string> }) {
  const { verifyApp, subscribeAppWebhooks, META_DEFAULT_VERSION } = await import("@/lib/meta/graph");
  const { appOrigin } = await import("@/lib/request");
  const c = { appId: creds.config.appId!, appSecret: creds.secrets.appSecret!, version: creds.config.graphVersion || META_DEFAULT_VERSION, verifyToken: creds.config.verifyToken ?? "" };
  let name: string;
  try {
    name = await verifyApp(c);
  } catch {
    return { ok: false as const, error: "meta_rejected" };
  }
  // also (re)subscribe the app to Messenger + Instagram message events on our webhook
  try {
    await subscribeAppWebhooks(c, `${await appOrigin()}/api/meta/webhook`);
  } catch {
    return { ok: false as const, error: "meta_webhook_failed" };
  }
  return { ok: true as const, issuerName: name };
}

/** VAYRO's Instagram token: reads the account's username (read-only, nothing is sent). */
async function testInstagramVayro(creds: { config: Record<string, string>; secrets: Record<string, string> }) {
  const { igUsername } = await import("@/lib/ig-sales/server");
  try {
    const username = await igUsername({ igUserId: creds.config.igUserId!, token: creds.secrets.accessToken! });
    return { ok: true as const, issuerName: username ? `@${username}` : undefined };
  } catch {
    return { ok: false as const, error: "instagram_rejected" };
  }
}

/** Claude: the key can read the chosen model. */
async function testAnthropic(creds: { config: Record<string, string>; secrets: Record<string, string> }) {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  try {
    const m = await new Anthropic({ apiKey: creds.secrets.apiKey! }).models.retrieve(creds.config.model || "claude-opus-5-5");
    return { ok: true as const, issuerName: m.display_name };
  } catch (e) {
    return { ok: false as const, error: e instanceof Anthropic.AuthenticationError ? "invalid_api_key" : "anthropic_unavailable" };
  }
}

/** Resend: a real test email to the admin who clicks "Test" (proves the key, the sender domain and delivery). */
async function testResend(creds: { config: Record<string, string>; secrets: Record<string, string> }, to: string | undefined) {
  if (!to) return { ok: false as const, error: "no_admin_email" };
  const { sendOne, fromHeader } = await import("@/lib/email/resend");
  const r = await sendOne({ apiKey: creds.secrets.apiKey!, fromEmail: creds.config.fromEmail!, fromName: creds.config.fromName! }, {
    from: fromHeader(creds.config.fromName || "VAYRO", creds.config.fromEmail!), to: [to], subject: "VAYRO · test e-mail ✓",
    html: "<p>Les e-mails VAYRO fonctionnent. ✓</p><p>VAYRO emails are working.</p>", text: "Les e-mails VAYRO fonctionnent. / VAYRO emails are working.",
  });
  return r.ok ? { ok: true as const, issuerName: to } : { ok: false as const, error: r.error };
}

/** Apple: certificate checks + Apple WWDR chain download + a real test signature. */
async function testApple(creds: { config: Record<string, string>; secrets: Record<string, string> }) {
  const check = inspectAppleCertificate({ certificate: creds.secrets.certificate!, privateKey: creds.secrets.privateKey, password: creds.secrets.password, passTypeIdentifier: creds.config.passTypeIdentifier!, teamId: creds.config.teamId! });
  if (!check.ok) return check;
  let wwdr: string;
  try { wwdr = await appleWwdrPem(); } catch { return { ok: false as const, error: "wwdr_unavailable" }; }
  try { signManifest(Buffer.from("{}"), signingMaterial({ certificate: creds.secrets.certificate!, privateKey: creds.secrets.privateKey, password: creds.secrets.password }), wwdr); }
  catch { return { ok: false as const, error: "signature_failed" }; }
  return check;
}

/**
 * Step 1 of the Apple assistant: VAYRO creates the private key and a Certificate Signing Request.
 * The key is stored encrypted as `pendingKey` (the live key, if any, keeps working until the new certificate is saved).
 */
export async function generateAppleCsr(scope: Scope): Promise<{ ok: true; csr: string } | { ok: false; error: string }> {
  const { merchantId, userId } = await resolveScope(scope);
  const existing = await current("apple_wallet", merchantId);
  const prev = existing?.secret_ciphertext ? (JSON.parse(decryptSecret(existing.secret_ciphertext, aad("apple_wallet", merchantId))) as Record<string, string>) : {};
  const { csrPem, keyPem } = createCsr("VAYRO Pass Type ID");
  const db = createAdminClient();
  const secret_ciphertext = encryptSecret(JSON.stringify({ ...prev, pendingKey: keyPem }), aad("apple_wallet", merchantId));
  const { error } = existing
    ? await db.from("integrations").update({ secret_ciphertext, updated_by: userId }).eq("id", existing.id)
    : await db.from("integrations").insert({ provider: "apple_wallet", merchant_id: merchantId, config: {}, secret_ciphertext, secret_hints: {}, status: "not_configured", updated_by: userId });
  if (error) return { ok: false, error: "generic" };
  await db.from("audit_logs").insert({ merchant_id: merchantId, actor_id: userId, actor_type: scope.kind === "platform" ? "admin" : "user", action: "integration.csr_created", entity_type: "integration", entity_id: "apple_wallet" });
  return { ok: true, csr: csrPem };
}

/** Reads Pass Type ID + Team ID from an uploaded certificate so the form fills itself. */
export async function readAppleCertificate(scope: Scope, certificate: string, password?: string) {
  await resolveScope(scope);
  try {
    const id = certificateIdentity(z.string().min(100).max(20000).parse(certificate), password);
    return id ?? { passTypeIdentifier: null, teamId: null };
  } catch {
    return { passTypeIdentifier: null, teamId: null };
  }
}
