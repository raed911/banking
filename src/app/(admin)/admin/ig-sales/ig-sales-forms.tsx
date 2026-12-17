"use client";
import { useActionState, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { RefreshCw, Send, X } from "lucide-react";
import { ActionForm } from "@/components/forms/action-form";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { dismissDraft, pollNow, saveIgSalesSettings, sendDraft, setThreadStatus } from "@/features/ig-sales/actions";
import { IG_SALES_MODELS, THREAD_STATUSES } from "@/lib/ig-sales/core";
import { cn } from "@/lib/utils";

const errText = (t: ReturnType<typeof useTranslations>, e?: string) => (e && t.has(`errors.${e}`) ? t(`errors.${e}` as "errors.generic") : t("errors.generic"));
const MODEL_LABEL: Record<string, string> = { "claude-haiku-5-5": "Claude Haiku 5.5", "claude-sonnet-5-5": "Claude Sonnet 5.5", "claude-opus-5-5": "Claude Opus 5.5" };

export function IgSalesSettingsForm({ settings }: { settings: { enabled: boolean; hourly_cap: number; daily_cap: number; model: string; mode: string; concierge_auto: boolean } }) {
  const t = useTranslations("admin.igSales");
  const [state, action] = useActionState(saveIgSalesSettings, null);
  return (
    <ActionForm action={action} className="space-y-4" data-testid="ig-sales-settings">
      <FormAlert>{state?.error ? errText(t, state.error) : null}</FormAlert>
      <FormAlert tone="success">{state?.ok ? t("settings.saved") : null}</FormAlert>
      <label className="flex items-start gap-3">
        <Switch name="enabled" defaultChecked={settings.enabled} aria-label={t("settings.enabled")} />
        <span><span className="block text-sm font-medium">{t("settings.enabled")}</span><span className="block text-xs text-fg-muted">{t("settings.enabledHint")}</span></span>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("settings.hourlyCap")} htmlFor="igs-hour"><Input id="igs-hour" name="hourly_cap" type="number" min={0} max={1000} required defaultValue={settings.hourly_cap} /></Field>
        <Field label={t("settings.dailyCap")} htmlFor="igs-day"><Input id="igs-day" name="daily_cap" type="number" min={0} max={10000} required defaultValue={settings.daily_cap} /></Field>
      </div>
      <Field label={t("settings.model")} htmlFor="igs-model">
        <select id="igs-model" name="model" defaultValue={settings.model} className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm">
          {IG_SALES_MODELS.map((m) => <option key={m} value={m}>{MODEL_LABEL[m]}</option>)}
        </select>
      </Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("settings.mode")}</legend>
        <label className="flex items-center gap-2 text-sm"><input type="radio" name="mode" value="draft" defaultChecked={settings.mode !== "auto"} /> {t("settings.modeDraft")}</label>
        <label className="flex items-center gap-2 text-sm"><input type="radio" name="mode" value="auto" defaultChecked={settings.mode === "auto"} data-testid="ig-mode-auto" /> {t("settings.modeAuto")}</label>
        <p className="text-xs text-fg-muted">{t("settings.modeAutoHint")}</p>
      </fieldset>
      <label className="flex items-start gap-3">
        <Switch name="concierge_auto" defaultChecked={settings.concierge_auto} aria-label={t("settings.concierge")} />
        <span><span className="block text-sm font-medium">{t("settings.concierge")}</span><span className="block text-xs text-fg-muted">{t("settings.conciergeHint")}</span></span>
      </label>
      <div className="flex justify-end"><SubmitButton>{t("settings.save")}</SubmitButton></div>
    </ActionForm>
  );
}

export function PollNowButton() {
  const t = useTranslations("admin.igSales");
  const [pending, start] = useTransition();
  return (
    <Button size="sm" variant="secondary" loading={pending} onClick={() => start(async () => {
      const r = await pollNow();
      if (r.skipped) toast.message(t("pollSkipped", { reason: r.skipped }));
      else if (r.ok) toast.success(t("polled", { count: r.drafts ?? 0 }));
      else toast.error(t("errors.generic"));
    })}><RefreshCw />{t("pollNow")}</Button>
  );
}

/** «إرسال» / «تعديل وإرسال» / «تجاهل» for the pending draft. */
export function DraftActions({ draftId, text, windowOpen }: { draftId: string; text: string; windowOpen: boolean }) {
  const t = useTranslations("admin.igSales");
  const [value, setValue] = useState(text);
  const [state, action] = useActionState(sendDraft.bind(null, draftId), null);
  const [pending, start] = useTransition();
  const edited = value.trim() !== text.trim();
  return (
    <ActionForm action={action} className="space-y-3" data-testid="ig-draft-form">
      <FormAlert>{state?.error ? errText(t, state.error) : null}</FormAlert>
      <FormAlert tone="success">{state?.ok ? t("sent") : null}</FormAlert>
      <Textarea name="text" value={value} onChange={(e) => setValue(e.target.value)} maxLength={1000} className="min-h-32" dir="auto" />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="me-auto text-xs text-fg-subtle">{value.length}/1000</span>
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => start(() => dismissDraft(draftId))}><X />{t("dismiss")}</Button>
        <SubmitButton disabled={!windowOpen}><Send />{edited ? t("editSend") : t("send")}</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function ThreadStatusButtons({ threadId, status }: { threadId: string; status: string }) {
  const t = useTranslations("admin.igSales");
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap gap-2">
      {THREAD_STATUSES.map((s) => (
        <button key={s} type="button" disabled={pending || s === status} onClick={() => start(() => setThreadStatus(threadId, s))}
          className={cn("rounded-full border px-3 py-1 text-xs font-medium transition", s === status ? "border-ink-900 bg-ink-900 text-white dark:border-lime-300 dark:bg-lime-300 dark:text-ink-900" : "border-border hover:bg-surface-muted")}>
          {t(`status.${s}`)}
        </button>
      ))}
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const t = useTranslations("admin.igSales");
  const tone = status === "bot" ? "lime" : status === "needs_raed" ? "warning" : "info";
  return <Badge tone={tone}>{t.has(`status.${status}`) ? t(`status.${status}` as "status.bot") : status}</Badge>;
}
