"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AtSign, Bot, Copy, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { saveIntegration } from "@/features/integrations/actions";
import { ActionForm } from "@/components/forms/action-form";
import { FormAlert } from "@/components/forms/form-alert";
import { PasswordInput } from "@/components/forms/password-input";
import { SubmitButton } from "@/components/forms/submit-button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Shell, type IntegrationState } from "./wallet-forms";

function CopyRow({ label, value }: { label: string; value: string }) {
  const t = useTranslations("integ");
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-fg-muted">{label}</p>
      <div className="flex items-center gap-2">
        <code dir="ltr" className="min-w-0 flex-1 break-all rounded-lg bg-surface-sunken px-3 py-2 text-xs">{value}</code>
        <button type="button" aria-label={t("copy")} className="rounded-lg border border-border p-2 hover:bg-surface-muted" onClick={() => { navigator.clipboard.writeText(value); toast.success(t("copied")); }}><Copy className="size-4" /></button>
      </div>
    </div>
  );
}

/** VAYRO's Meta app (Facebook + Instagram messages for the AI assistant). */
export function MetaAppForm({ state, origin }: { state: IntegrationState; origin: string }) {
  const t = useTranslations("integ");
  const scope = { kind: "platform" } as const;
  const [secret, setSecret] = useState("");
  const [res, action] = useActionState(async (p: Awaited<ReturnType<typeof saveIntegration>>, fd: FormData) => { const r = await saveIntegration(scope, "meta", p, fd); if (r?.ok) setSecret(""); return r; }, null);
  return (
    <Shell icon={<MessageCircle className="size-6" />} title={t("meta.title")} desc={t("meta.desc")} state={state} scope={scope} provider="meta">
      <ActionForm action={action} className="space-y-4" autoComplete="off" data-testid="meta-form">
        <FormAlert>{res?.error ? t(`errors.${res.error}` as "errors.generic") : null}</FormAlert>
        <FormAlert tone="success">{res?.ok ? t("saved") : null}</FormAlert>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("meta.appId")} htmlFor="mt-id"><Input id="mt-id" name="appId" required inputMode="numeric" defaultValue={state?.config.appId ?? ""} dir="ltr" /></Field>
          <Field label={t("meta.version")} htmlFor="mt-v" hint={t("meta.versionHint")}><Input id="mt-v" name="graphVersion" defaultValue={state?.config.graphVersion ?? "v26.0"} pattern="v\d{2}\.0" dir="ltr" /></Field>
        </div>
        <Field label={t("meta.appSecret")} htmlFor="mt-secret" hint={state?.hints.appSecret ? `${t("secretSaved", { hint: state.hints.appSecret })} · ${t("keepSecret")}` : t("meta.appSecretHint")}>
          <PasswordInput id="mt-secret" name="appSecret" value={secret} onChange={(e) => setSecret(e.target.value)} required={!state?.hints.appSecret} dir="ltr" autoComplete="off" />
        </Field>
        {state?.config.verifyToken && (
          <div className="space-y-3 rounded-xl border border-border p-4" data-testid="meta-setup-values">
            <p className="text-sm font-medium">{t("meta.pasteInMeta")}</p>
            <CopyRow label={t("meta.redirectUri")} value={`${origin}/api/meta/callback`} />
            <CopyRow label={t("meta.webhookUrl")} value={`${origin}/api/meta/webhook`} />
            <CopyRow label={t("meta.verifyToken")} value={state.config.verifyToken} />
          </div>
        )}
        <div className="flex justify-end"><SubmitButton>{t("save")}</SubmitButton></div>
      </ActionForm>
    </Shell>
  );
}

/** Claude API key and model for the AI assistant. */
export function AnthropicForm({ state }: { state: IntegrationState }) {
  const t = useTranslations("integ");
  const scope = { kind: "platform" } as const;
  const [key, setKey] = useState("");
  const [res, action] = useActionState(async (p: Awaited<ReturnType<typeof saveIntegration>>, fd: FormData) => { const r = await saveIntegration(scope, "anthropic", p, fd); if (r?.ok) setKey(""); return r; }, null);
  return (
    <Shell icon={<Bot className="size-6" />} title={t("anthropic.title")} desc={t("anthropic.desc")} state={state} scope={scope} provider="anthropic">
      <ActionForm action={action} className="space-y-4" autoComplete="off" data-testid="anthropic-form">
        <FormAlert>{res?.error ? t(`errors.${res.error}` as "errors.generic") : null}</FormAlert>
        <FormAlert tone="success">{res?.ok ? t("saved") : null}</FormAlert>
        <Field label={t("anthropic.apiKey")} htmlFor="an-key" hint={state?.hints.apiKey ? `${t("secretSaved", { hint: state.hints.apiKey })} · ${t("keepSecret")}` : t("anthropic.apiKeyHint")}>
          <PasswordInput id="an-key" name="apiKey" value={key} onChange={(e) => setKey(e.target.value)} required={!state?.hints.apiKey} placeholder="sk-ant-…" dir="ltr" autoComplete="off" />
        </Field>
        <Field label={t("anthropic.model")} htmlFor="an-model" hint={t("anthropic.modelHint")}>
          <select id="an-model" name="model" defaultValue={state?.config.model ?? "claude-opus-5-5"} className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm">
            <option value="claude-opus-5-5">{t("anthropic.best")}</option>
            <option value="claude-sonnet-5-5">{t("anthropic.balanced")}</option>
            <option value="claude-haiku-5-5">{t("anthropic.cheapest")}</option>
          </select>
        </Field>
        <div className="flex justify-end"><SubmitButton>{t("save")}</SubmitButton></div>
      </ActionForm>
    </Shell>
  );
}

/** VAYRO's own Instagram account (vayrocard.company) for the sales assistant, through the «Vayro studio» Meta app. */
export function InstagramVayroForm({ state }: { state: IntegrationState }) {
  const t = useTranslations("integ");
  const scope = { kind: "platform" } as const;
  const [token, setToken] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [res, action] = useActionState(async (p: Awaited<ReturnType<typeof saveIntegration>>, fd: FormData) => { const r = await saveIntegration(scope, "instagram_vayro", p, fd); if (r?.ok) { setToken(""); setAppSecret(""); } return r; }, null);
  return (
    <Shell icon={<AtSign className="size-6" />} title={t("igVayro.title")} desc={t("igVayro.desc")} state={state} scope={scope} provider="instagram_vayro">
      <ActionForm action={action} className="space-y-4" autoComplete="off" data-testid="ig-vayro-form">
        <FormAlert>{res?.error ? t(`errors.${res.error}` as "errors.generic") : null}</FormAlert>
        <FormAlert tone="success">{res?.ok ? t("saved") : null}</FormAlert>
        <Field label={t("igVayro.igUserId")} htmlFor="igv-id"><Input id="igv-id" name="igUserId" required inputMode="numeric" defaultValue={state?.config.igUserId ?? "17841413759076643"} dir="ltr" className="font-mono" /></Field>
        <Field label={t("igVayro.accessToken")} htmlFor="igv-token" hint={state?.hints.accessToken ? `${t("secretSaved", { hint: state.hints.accessToken })} · ${t("keepSecret")}` : t("igVayro.accessTokenHint")}>
          <PasswordInput id="igv-token" name="accessToken" value={token} onChange={(e) => setToken(e.target.value)} required={!state?.hints.accessToken} dir="ltr" autoComplete="off" />
        </Field>
        <Field label={t("igVayro.appSecret")} htmlFor="igv-secret" hint={state?.hints.appSecret ? `${t("secretSaved", { hint: state.hints.appSecret })} · ${t("keepSecret")}` : t("igVayro.appSecretHint")}>
          <PasswordInput id="igv-secret" name="appSecret" value={appSecret} onChange={(e) => setAppSecret(e.target.value)} dir="ltr" autoComplete="off" data-testid="igv-app-secret" />
        </Field>
        <div className="flex items-center justify-between gap-3">
          <Link href="/admin/ig-sales/connect" className="text-sm font-medium underline" data-testid="igv-connect-link">{t("igVayro.connect")}</Link>
          <SubmitButton>{t("save")}</SubmitButton>
        </div>
      </ActionForm>
    </Shell>
  );
}
