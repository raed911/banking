"use client";
import { useActionState, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ActionForm } from "@/components/forms/action-form";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { paySalesMonth, saveSalesRep, setMerchantSalesRep } from "@/features/sales/actions";

const errText = (t: ReturnType<typeof useTranslations>, e?: string) => (e && t.has(`errors.${e}`) ? t(`errors.${e}` as "errors.generic") : t("errors.generic"));

type RepValues = { id: string; full_name: string; email: string; phone: string | null; code: string; base_salary_millimes: number; first_rate: number; renewal_rate: number; monthly_target: number; target_bonus_millimes: number; start_date: string; end_date: string | null };

export function SalesRepForm({ rep }: { rep?: RepValues }) {
  const t = useTranslations("admin.sales");
  const [state, action] = useActionState(saveSalesRep.bind(null, rep?.id ?? null), null);
  const p = rep?.id ?? "new";
  const today = new Date().toISOString().slice(0, 10);
  return (
    <ActionForm action={action} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="sales-rep-form">
      <div className="sm:col-span-2 lg:col-span-3"><FormAlert>{state?.error ? errText(t, state.error) : null}</FormAlert><FormAlert tone="success">{state?.ok ? t("saved") : null}</FormAlert></div>
      <Field label={t("fullName")} htmlFor={`${p}-name`}><Input id={`${p}-name`} name="full_name" required maxLength={80} defaultValue={rep?.full_name} /></Field>
      <Field label={t("email")} htmlFor={`${p}-email`} hint={t("emailHint")}><Input id={`${p}-email`} name="email" type="email" required dir="ltr" defaultValue={rep?.email} /></Field>
      <Field label={t("phone")} htmlFor={`${p}-phone`}><Input id={`${p}-phone`} name="phone" type="tel" dir="ltr" defaultValue={rep?.phone ?? ""} /></Field>
      <Field label={t("code")} htmlFor={`${p}-code`} hint={t("codeHint")}><Input id={`${p}-code`} name="code" required pattern="[a-z0-9][a-z0-9-]{2,29}" dir="ltr" defaultValue={rep?.code} /></Field>
      <Field label={t("salary")} htmlFor={`${p}-salary`}><Input id={`${p}-salary`} name="salary" type="number" min={0} step="1" required defaultValue={rep ? rep.base_salary_millimes / 1000 : 600} /></Field>
      <Field label={t("firstRate")} htmlFor={`${p}-first`}><Input id={`${p}-first`} name="first_rate" type="number" min={0} max={100} step="0.5" required defaultValue={rep ? Number(rep.first_rate) : 20} /></Field>
      <Field label={t("renewalRate")} htmlFor={`${p}-renew`}><Input id={`${p}-renew`} name="renewal_rate" type="number" min={0} max={100} step="0.5" required defaultValue={rep ? Number(rep.renewal_rate) : 10} /></Field>
      <Field label={t("target")} htmlFor={`${p}-target`} hint={t("targetHint")}><Input id={`${p}-target`} name="target" type="number" min={0} max={1000} step="1" required defaultValue={rep?.monthly_target ?? 0} /></Field>
      <Field label={t("bonus")} htmlFor={`${p}-bonus`}><Input id={`${p}-bonus`} name="bonus" type="number" min={0} step="1" required defaultValue={rep ? rep.target_bonus_millimes / 1000 : 0} /></Field>
      <Field label={t("start")} htmlFor={`${p}-start`}><Input id={`${p}-start`} name="start" type="date" required defaultValue={rep?.start_date ?? today} /></Field>
      {rep && <Field label={t("end")} htmlFor={`${p}-end`} hint={t("endHint")}><Input id={`${p}-end`} name="end" type="date" defaultValue={rep.end_date ?? ""} /></Field>}
      <div className="flex items-end justify-end sm:col-span-2 lg:col-span-3"><SubmitButton>{rep ? t("save") : t("new")}</SubmitButton></div>
    </ActionForm>
  );
}

export function PayMonthButton({ repId, month, label }: { repId: string; month: string; label: string }) {
  const t = useTranslations("admin.sales");
  const [pending, start] = useTransition();
  return (
    <Button size="sm" variant="accent" disabled={pending} onClick={() => {
      if (!confirm(t("confirmPay", { month: label }))) return;
      start(async () => { const r = await paySalesMonth(repId, month); if (!r.ok) toast.error(errText(t, r.error)); });
    }}>{t("pay")}</Button>
  );
}

export function DetachMerchantButton({ repId, merchantId }: { repId: string; merchantId: string }) {
  const t = useTranslations("admin.sales");
  const [pending, start] = useTransition();
  return <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => { await setMerchantSalesRep(merchantId, null, `/admin/sales/${repId}`); })}>{t("detach")}</Button>;
}

export function AssignMerchant({ repId, merchants }: { repId: string; merchants: { id: string; name: string; city: string | null }[] }) {
  const t = useTranslations("admin.sales");
  const [id, setId] = useState("");
  const [pending, start] = useTransition();
  if (!merchants.length) return <p className="text-sm text-fg-muted">—</p>;
  return (
    <div className="flex flex-wrap gap-2">
      <select aria-label={t("assign")} value={id} onChange={(e) => setId(e.target.value)} className="h-10 min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 text-sm">
        <option value="">…</option>
        {merchants.map((m) => <option key={m.id} value={m.id}>{m.name}{m.city ? ` · ${m.city}` : ""}</option>)}
      </select>
      <Button disabled={!id || pending} onClick={() => start(async () => { const r = await setMerchantSalesRep(id, repId, `/admin/sales/${repId}`); if (!r.ok) toast.error(t("errors.generic")); else setId(""); })}>{t("assignBtn")}</Button>
    </div>
  );
}
