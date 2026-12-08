"use client";
import { ActionForm } from "@/components/forms/action-form";
import { useActionState, useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Ban, CalendarPlus, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { extendTrial, recordPayment, setMerchantStatus, startSupport } from "@/features/admin/actions";
import { recordAssistantPayment } from "@/features/admin/assistant-plan";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormAlert } from "@/components/forms/form-alert";

const selectCls = "h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm";

export function PaymentForm({ merchantId, prices, quantity, openInvoices }: { merchantId: string; prices: { id: string; period: string; interval_months: number; amount_millimes: number }[]; quantity: number; openInvoices: { id: string; number: string; total: number }[] }) {
  const t = useTranslations("admin");
  const format = useFormatter();
  const [state, action] = useActionState(recordPayment.bind(null, merchantId), null);
  const [priceId, setPriceId] = useState(prices[0]?.id ?? "");
  const [qty, setQty] = useState(quantity);
  const price = prices.find((p) => p.id === priceId);
  const suggested = price ? (price.amount_millimes * qty) / 1000 : 0;
  return (
    <Card className="border-ink-900/10 shadow-md">
      <CardHeader><div><CardTitle>{t("merchant.recordPayment")}</CardTitle><CardDescription>{t("merchant.recordDesc")}</CardDescription></div></CardHeader>
      <CardContent>
        <ActionForm action={action} className="space-y-4" key={state?.ok ? String(state.data?.payment_id) : "form"}>
          <FormAlert>{state?.error ? t(`errors.${state.error}` as "errors.generic") : null}</FormAlert>
          <FormAlert tone="success">{state?.ok ? t("merchant.paymentSaved", { date: format.dateTime(new Date(String(state.data?.current_period_end)), { dateStyle: "long" }) }) : null}</FormAlert>
          {openInvoices.length > 0 && (
            <Field label={t("merchant.invoice")} htmlFor="invoice_id">
              <select id="invoice_id" name="invoice_id" className={selectCls} defaultValue={openInvoices[0]!.id}>
                <option value="">{t("merchant.noInvoice")}</option>
                {openInvoices.map((i) => <option key={i.id} value={i.id}>{i.number} · {i.total} TND</option>)}
              </select>
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("merchant.price")} htmlFor="price_id">
              <select id="price_id" name="price_id" className={selectCls} value={priceId} onChange={(e) => setPriceId(e.target.value)}>
                {prices.map((p) => <option key={p.id} value={p.id}>{t(`period.${p.period}`)} · {p.amount_millimes / 1000} TND</option>)}
              </select>
            </Field>
            <Field label={t("merchant.quantity")} htmlFor="quantity"><Input id="quantity" name="quantity" type="number" min={1} max={1000} value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("merchant.amount")} htmlFor="amount"><Input id="amount" name="amount" type="number" step="0.001" min="0.001" required defaultValue={suggested} key={suggested} /></Field>
            <Field label={t("merchant.method")} htmlFor="method">
              <select id="method" name="method" className={selectCls} defaultValue="cash">
                {(["cash", "bank_transfer", "cheque", "card", "other"] as const).map((m) => <option key={m} value={m}>{t(`merchant.methods.${m}`)}</option>)}
              </select>
            </Field>
          </div>
          <Field label={t("merchant.reference")} htmlFor="reference"><Input id="reference" name="reference" maxLength={80} /></Field>
          <Field label={t("merchant.notes")} htmlFor="notes"><Input id="notes" name="notes" maxLength={500} /></Field>
          <SubmitButton variant="accent" size="lg" className="w-full"><CheckCircle2 />{t("merchant.save")}</SubmitButton>
        </ActionForm>
      </CardContent>
    </Card>
  );
}

export function AccountControls({ merchantId, status, canExtend }: { merchantId: string; status: string; canExtend: boolean }) {
  const t = useTranslations("admin.merchant");
  const [pending, start] = useTransition();
  const [days, setDays] = useState(14);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {canExtend && (
        <div className="flex items-center gap-1 rounded-xl border border-border-strong bg-surface p-1">
          <Input type="number" min={1} max={365} value={days} onChange={(e) => setDays(Number(e.target.value) || 1)} className="h-8 w-16 border-0 shadow-none" aria-label={t("days")} />
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => { const r = await extendTrial(merchantId, days); if (r.ok) toast.success(t("trialExtended")); })}><CalendarPlus />{t("extend")}</Button>
        </div>
      )}
      {status === "active" ? (
        <Button variant="danger" size="sm" disabled={pending} onClick={() => { if (!confirm(t("suspendConfirm"))) return; const reason = prompt(t("suspendReason")) ?? ""; start(async () => { const r = await setMerchantStatus(merchantId, "suspended", reason); if (r.ok) toast.success(t("statusChanged")); }); }}><Ban />{t("suspend")}</Button>
      ) : (
        <Button size="sm" disabled={pending} onClick={() => start(async () => { const r = await setMerchantStatus(merchantId, "active"); if (r.ok) toast.success(t("statusChanged")); })}>{t("reactivate")}</Button>
      )}
    </div>
  );
}

/** "Manage this account": enter the merchant's dashboard as owner for a few hours. */
export function SupportAccess({ merchantId }: { merchantId: string }) {
  const t = useTranslations("admin.merchant");
  const [pending, start] = useTransition();
  const [hours, setHours] = useState(8);
  return (
    <div className="flex flex-wrap items-center gap-2" title={t("supportHint")}>
      <select value={hours} onChange={(e) => setHours(Number(e.target.value))} aria-label={t("supportHours", { count: hours })} className="h-9 rounded-lg border border-border-strong bg-surface px-2 text-sm">
        {[2, 8, 24, 72].map((h) => <option key={h} value={h}>{t("supportHours", { count: h })}</option>)}
      </select>
      <Button size="sm" variant="accent" disabled={pending} onClick={() => start(async () => { const r = await startSupport(merchantId, hours); if (r && !r.ok) toast.error(t("supportError")); })}>{t("support")}</Button>
    </div>
  );
}

const isFuture = (iso: string | null) => !!iso && Date.parse(iso) > Date.now();

/** Assistant add-on: status + record its payment (activates or extends it). */
export function AssistantPlanForm({ merchantId, until, isDemo, prices, openInvoices }: { merchantId: string; until: string | null; isDemo: boolean; prices: { months: number; amount_millimes: number }[]; openInvoices: { id: string; number: string; total: number; months: number }[] }) {
  const t = useTranslations("admin");
  const format = useFormatter();
  const [state, action] = useActionState(recordAssistantPayment.bind(null, merchantId), null);
  const [months, setMonths] = useState(openInvoices[0]?.months ?? prices[0]?.months ?? 1);
  const [invoiceId, setInvoiceId] = useState(openInvoices[0]?.id ?? "");
  const inv = openInvoices.find((i) => i.id === invoiceId);
  const suggested = inv ? inv.total : (prices.find((p) => p.months === months)?.amount_millimes ?? 0) / 1000;
  const active = isFuture(until);
  return (
    <Card data-testid="admin-assistant-plan">
      <CardHeader><div><CardTitle>{t("merchant.assistantTitle")}</CardTitle>
        <CardDescription>{isDemo ? t("merchant.assistantDemo") : active ? t("merchant.assistantUntil", { date: format.dateTime(new Date(until!), { dateStyle: "long" }) }) : t("merchant.assistantOff")}</CardDescription></div></CardHeader>
      <CardContent>
        <ActionForm action={action} className="space-y-4" key={state?.ok ? String(state.data?.payment_id) : "form"}>
          <FormAlert>{state?.error ? t(`errors.${state.error}` as "errors.generic") : null}</FormAlert>
          <FormAlert tone="success">{state?.ok ? t("merchant.assistantSaved", { date: format.dateTime(new Date(String(state.data?.active_until)), { dateStyle: "long" }) }) : null}</FormAlert>
          {openInvoices.length > 0 && (
            <Field label={t("merchant.invoice")} htmlFor="a-invoice">
              <select id="a-invoice" name="invoice_id" className={selectCls} value={invoiceId} onChange={(e) => { setInvoiceId(e.target.value); const i = openInvoices.find((x) => x.id === e.target.value); if (i) setMonths(i.months); }}>
                <option value="">{t("merchant.noInvoice")}</option>
                {openInvoices.map((i) => <option key={i.id} value={i.id}>{i.number} · {i.total} TND</option>)}
              </select>
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("merchant.assistantMonths")} htmlFor="a-months">
              <select id="a-months" name="months" className={selectCls} value={months} onChange={(e) => setMonths(Number(e.target.value))} disabled={!!inv}>
                {prices.map((p) => <option key={p.months} value={p.months}>{p.months} · {p.amount_millimes / 1000} TND</option>)}
              </select>
              {inv && <input type="hidden" name="months" value={months} />}
            </Field>
            <Field label={t("merchant.amount")} htmlFor="a-amount"><Input id="a-amount" name="amount" type="number" step="0.001" min="0" required defaultValue={suggested} key={`${invoiceId}-${months}`} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("merchant.method")} htmlFor="a-method">
              <select id="a-method" name="method" className={selectCls} defaultValue="cash">
                {(["cash", "bank_transfer", "cheque", "card", "other"] as const).map((m) => <option key={m} value={m}>{t(`merchant.methods.${m}`)}</option>)}
              </select>
            </Field>
            <Field label={t("merchant.reference")} htmlFor="a-reference"><Input id="a-reference" name="reference" maxLength={80} /></Field>
          </div>
          <SubmitButton className="w-full" data-testid="admin-assistant-save"><CheckCircle2 />{t("merchant.assistantSave")}</SubmitButton>
        </ActionForm>
      </CardContent>
    </Card>
  );
}
