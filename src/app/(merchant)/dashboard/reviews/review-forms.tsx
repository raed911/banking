"use client";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import QRCode from "qrcode";
import { Copy, Download } from "lucide-react";
import { toast } from "sonner";
import { ActionForm } from "@/components/forms/action-form";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { saveReviewAutomation, saveReviewLink, setFeedbackStatus } from "@/features/reviews/actions";

const useErr = () => {
  const t = useTranslations("reviews");
  // raw: some messages show literal {avis}
  return (e?: string) => String(e && t.has(`errors.${e}`) ? t.raw(`errors.${e}`) : t.raw("errors.generic"));
};

function useSaved(state: { ok?: boolean } | null) {
  const t = useTranslations("reviews");
  useEffect(() => { if (state?.ok) toast.success(t("saved")); }, [state, t]);
}

export function ReviewLinkForm({ url, canEdit }: { url: string | null; canEdit: boolean }) {
  const t = useTranslations("reviews");
  const err = useErr();
  const [state, action] = useActionState(saveReviewLink, null);
  useSaved(state);
  return (
    <ActionForm action={action} className="space-y-3" data-testid="review-link-form">
      <Field label={t("link.label")} htmlFor="review_url" hint={t("link.hint")}>
        <Input id="review_url" name="review_url" type="url" defaultValue={url ?? ""} dir="ltr" placeholder="https://g.page/r/…/review" disabled={!canEdit} />
      </Field>
      <details className="rounded-xl bg-surface-sunken px-3.5 py-2.5 text-sm">
        <summary className="cursor-pointer font-medium">{t("link.howTitle")}</summary>
        <ol className="mt-2 list-decimal space-y-1 ps-5 text-fg-muted">
          <li>{t("link.how1")}</li><li>{t("link.how2")}</li><li>{t("link.how3")}</li><li>{t("link.how4")}</li>
        </ol>
      </details>
      {state?.error && <FormAlert>{err(state.error)}</FormAlert>}
      {canEdit && <SubmitButton size="sm">{t("save")}</SubmitButton>}
    </ActionForm>
  );
}

export function ReviewAutomationForm({ a, canEdit }: { a: { enabled: boolean; delay_minutes: number; cooldown_days: number; message: string } | null; canEdit: boolean }) {
  const t = useTranslations("reviews");
  const err = useErr();
  const [state, action] = useActionState(saveReviewAutomation, null);
  const mins = a?.delay_minutes ?? 120;
  const inHours = mins >= 60 && mins % 60 === 0;
  useSaved(state);
  return (
    <ActionForm action={action} className="space-y-4" data-testid="review-auto-form">
      <label className="flex items-center justify-between gap-3">
        <span><span className="block font-medium">{t("auto.enabled")}</span><span className="text-sm text-fg-muted">{t("auto.enabledHint")}</span></span>
        <Switch name="enabled" defaultChecked={a?.enabled ?? false} disabled={!canEdit} aria-label={t("auto.enabled")} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("auto.delay")} htmlFor="delay_value" hint={t("auto.delayHint")}>
          <div className="flex gap-2">
            <Input id="delay_value" name="delay_value" type="number" min={0} max={4320} required defaultValue={inHours ? mins / 60 : mins} disabled={!canEdit} className="min-w-0 flex-1" />
            <select name="delay_unit" aria-label={t("auto.unit")} defaultValue={inHours ? "hours" : "minutes"} disabled={!canEdit}
              className="h-10 rounded-lg border border-border-strong bg-surface px-3 text-sm">
              <option value="minutes">{t("auto.minutes")}</option>
              <option value="hours">{t("auto.hours")}</option>
            </select>
          </div>
        </Field>
        <Field label={t("auto.cooldown")} htmlFor="cooldown_days" hint={t("auto.cooldownHint")}><Input id="cooldown_days" name="cooldown_days" type="number" min={7} max={365} defaultValue={a?.cooldown_days ?? 60} disabled={!canEdit} /></Field>
      </div>
      <Field label={t("auto.message")} htmlFor="review-msg" hint={String(t.raw("auto.messageHint"))}>
        <Textarea id="review-msg" name="message" required minLength={3} maxLength={300} defaultValue={a?.message ?? String(t.raw("auto.default"))} className="min-h-20" disabled={!canEdit} />
      </Field>
      <p className="text-xs text-fg-muted">{t("auto.policy")}</p>
      {state?.error && <FormAlert>{err(state.error)}</FormAlert>}
      {canEdit && <SubmitButton size="sm">{t("save")}</SubmitButton>}
    </ActionForm>
  );
}

export function ReviewQr({ url, name }: { url: string; name: string }) {
  const t = useTranslations("reviews");
  const [svg, setSvg] = useState("");
  useEffect(() => { QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#101828", light: "#FFFFFF" } }).then(setSvg); }, [url]);
  const copy = async () => { await navigator.clipboard.writeText(url); toast.success(t("copied")); };
  const download = async () => {
    const a = document.createElement("a");
    a.href = await QRCode.toDataURL(url, { width: 1200, margin: 2, color: { dark: "#101828", light: "#FFFFFF" } });
    a.download = `avis-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
    a.click();
  };
  return (
    <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
      <div className="size-36 shrink-0 rounded-xl border border-border bg-white p-2 [&_svg]:size-full" aria-hidden dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="min-w-0 flex-1 space-y-3">
        <p className="text-sm text-fg-muted">{t("qr.hint")}</p>
        <p data-testid="review-qr-link" dir="ltr" className="break-all rounded-lg bg-surface-sunken px-3 py-2 font-mono text-sm">{url}</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={copy}><Copy className="size-4" />{t("copy")}</Button>
          <Button size="sm" variant="secondary" onClick={download}><Download className="size-4" />{t("qr.download")}</Button>
        </div>
      </div>
    </div>
  );
}

export function FeedbackStatusButton({ id, status }: { id: string; status: "new" | "handled" }) {
  const t = useTranslations("reviews");
  const [pending, start] = useTransition();
  return (
    <Button size="sm" variant={status === "new" ? "primary" : "secondary"} loading={pending} data-testid="feedback-toggle"
      onClick={() => start(async () => { try { await setFeedbackStatus(id, status === "new" ? "handled" : "new"); } catch { toast.error(t("errors.generic")); } })}>
      {status === "new" ? t("inbox.markHandled") : t("inbox.reopen")}
    </Button>
  );
}
