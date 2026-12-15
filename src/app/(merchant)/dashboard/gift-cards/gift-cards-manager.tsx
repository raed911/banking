"use client";
import { useActionState, useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CheckCircle2, Copy, Gift, Mail, Plus, RotateCw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { ActionForm } from "@/components/forms/action-form";
import { cancelGiftCard, createGiftCard, resendGiftCard } from "@/features/gift-cards/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/states";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormAlert } from "@/components/forms/form-alert";
import { GIFT_VALIDITY_MONTHS, formatGiftAmount, type GiftStatus } from "@/lib/gift-cards/format";

export type GiftRow = {
  id: string; url: string; serial: string; status: GiftStatus; title: string; amount_millimes: number | null; sender_name: string | null; recipient_name: string | null;
  recipient_email: string; holder_name: string | null; expires_at: string | null; claimed_at: string | null; used_at: string | null; email_sent_at: string | null; email_error: string | null; created_at: string;
};
const TONE = { sent: "info", claimed: "success", used: "neutral", expired: "danger", cancelled: "neutral" } as const;
const sel = "h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm";

function NewGiftForm({ onDone }: { onDone: () => void }) {
  const t = useTranslations("giftCards");
  const [state, action] = useActionState(createGiftCard, null);
  if (state?.ok) {
    const url = String(state.data?.url ?? "");
    return (
      <div className="space-y-4 text-center" data-testid="gift-sent">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-lime-300 text-ink-900"><CheckCircle2 className="size-7" /></div>
        <p className="font-semibold">{t("sentTitle")}</p>
        <p className="text-sm text-fg-muted">{t("sentBody", { email: String(state.data?.email ?? "") })}</p>
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Button variant="secondary" onClick={async () => { await navigator.clipboard.writeText(url); toast.success(t("copied")); }}><Copy />{t("copyLink")}</Button>
          <Button onClick={onDone}>{t("done")}</Button>
        </div>
      </div>
    );
  }
  return (
    <ActionForm action={action} className="space-y-4">
      <FormAlert>{state?.error ? t(`errors.${state.error}` as "errors.generic") : null}</FormAlert>
      <Field label={t("giftTitle")} htmlFor="g-title" hint={t("giftTitleHint")}><Input id="g-title" name="title" required maxLength={80} placeholder={t("giftTitlePlaceholder")} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("amount")} htmlFor="g-amount" optional={t("optional")} error={state?.fieldErrors?.amount ? t("errors.invalid_amount") : undefined}>
          <div className="relative"><Input id="g-amount" name="amount" inputMode="decimal" placeholder="90" className="pe-14" dir="ltr" /><span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-sm text-fg-muted">TND</span></div>
        </Field>
        <Field label={t("validity")} htmlFor="g-validity">
          <select id="g-validity" name="validity" className={sel} defaultValue={6}>{GIFT_VALIDITY_MONTHS.map((m) => <option key={m} value={m}>{t("months", { count: m })}</option>)}</select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("sender")} htmlFor="g-sender" optional={t("optional")}><Input id="g-sender" name="sender_name" maxLength={60} placeholder={t("senderPlaceholder")} /></Field>
        <Field label={t("recipientName")} htmlFor="g-rname" optional={t("optional")}><Input id="g-rname" name="recipient_name" maxLength={60} /></Field>
      </div>
      <Field label={t("recipientEmail")} htmlFor="g-email" hint={t("recipientEmailHint")} error={state?.fieldErrors?.recipient_email ? t("errors.invalid_email") : undefined}>
        <Input id="g-email" name="recipient_email" type="email" required maxLength={254} dir="ltr" />
      </Field>
      <Field label={t("message")} htmlFor="g-message" optional={t("optional")}><Textarea id="g-message" name="message" maxLength={500} className="min-h-20" placeholder={t("messagePlaceholder")} /></Field>
      <p className="rounded-xl bg-surface-sunken p-3 text-xs text-fg-muted">{t("howItWorks")}</p>
      <div className="flex justify-end"><SubmitButton><Mail />{t("send")}</SubmitButton></div>
    </ActionForm>
  );
}

export function GiftCardsManager({ rows, canEdit }: { rows: GiftRow[]; canEdit: boolean }) {
  const t = useTranslations("giftCards");
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [pending, start] = useTransition();
  const day = (iso: string) => format.dateTime(new Date(iso), { day: "numeric", month: "short", year: "numeric" });
  const count = (s: GiftStatus) => rows.filter((r) => r.status === s).length;
  const run = (p: Promise<{ ok: boolean; error?: string }>, done: string) => start(async () => { const r = await p; if (r.ok) toast.success(done); else toast.error(t(`errors.${r.error}` as "errors.generic")); });

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2 text-sm">
          {(["sent", "claimed", "used"] as const).map((s) => <Badge key={s} tone={TONE[s]}>{t(`statuses.${s}`)} · {count(s)}</Badge>)}
        </div>
        {canEdit && <Button onClick={() => { setFormKey((k) => k + 1); setOpen(true); }}><Plus />{t("new")}</Button>}
      </div>

      {!rows.length ? <EmptyState icon={<Gift />} title={t("emptyTitle")} description={t("empty")} /> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((g) => {
            const amount = formatGiftAmount(g.amount_millimes);
            const live = g.status === "sent" || g.status === "claimed";
            return (
              <article key={g.id} className="flex flex-col overflow-hidden rounded-3xl border border-border bg-surface" data-testid="gift-row">
                <div className="flex items-start justify-between gap-3 bg-ink-900 px-5 py-4 text-white">
                  <div className="min-w-0"><div className="font-display text-3xl leading-none text-lime-300" dir="ltr">{amount ?? "🎁"}</div><div className="mt-1.5 truncate text-sm font-medium">{g.title}</div></div>
                  <Badge tone={TONE[g.status]} dot>{t(`statuses.${g.status}`)}</Badge>
                </div>
                <div className="flex-1 space-y-1.5 p-5 text-sm">
                  <div className="truncate"><span className="text-fg-muted">{t("to")} </span><span className="font-medium">{g.holder_name ?? g.recipient_name ?? g.recipient_email}</span></div>
                  <div className="truncate text-xs text-fg-muted" dir="ltr">{g.recipient_email}</div>
                  {g.sender_name && <div className="truncate"><span className="text-fg-muted">{t("from")} </span>{g.sender_name}</div>}
                  <div className="text-xs text-fg-muted">
                    {g.used_at ? t("usedOn", { date: day(g.used_at) }) : g.claimed_at ? t("claimedOn", { date: day(g.claimed_at) }) : t("sentOn", { date: day(g.created_at) })}
                    {g.expires_at && live && <> · {t("until", { date: day(g.expires_at) })}</>}
                  </div>
                  {g.status === "sent" && (g.email_error
                    ? <p className="flex items-center gap-1.5 text-xs font-medium text-danger-700"><XCircle className="size-3.5" />{t("emailFailed")}</p>
                    : g.email_sent_at ? <p className="flex items-center gap-1.5 text-xs text-success-700"><CheckCircle2 className="size-3.5" />{t("emailSent")}</p>
                    : <p className="text-xs text-fg-muted">{t("emailPending")}</p>)}
                </div>
                <div className="flex flex-wrap gap-1 border-t border-border p-3">
                  <Button size="sm" variant="secondary" onClick={async () => { await navigator.clipboard.writeText(g.url); toast.success(t("copied")); }}><Copy />{t("copyLink")}</Button>
                  {canEdit && live && <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(resendGiftCard(g.id), t("resent"))}><RotateCw />{t("resend")}</Button>}
                  {canEdit && live && <Button size="sm" variant="ghost" disabled={pending} onClick={() => { if (confirm(t("cancelConfirm"))) run(cancelGiftCard(g.id), t("cancelled")); }}><XCircle />{t("cancel")}</Button>}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        {open && <DialogContent title={t("new")}><NewGiftForm key={formKey} onDone={() => setOpen(false)} /></DialogContent>}
      </Dialog>
    </>
  );
}
