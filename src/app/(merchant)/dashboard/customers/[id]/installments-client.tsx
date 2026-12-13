"use client";
import { useActionState, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Check, Plus, X } from "lucide-react";
import { ActionForm } from "@/components/forms/action-form";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cancelInstallmentPlan, createInstallmentPlan, setInstallmentPaid } from "@/features/installments/actions";

export function NewInstallmentPlan({ customerId }: { customerId: string }) {
  const t = useTranslations("customers.installments");
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(async (prev: Awaited<ReturnType<typeof createInstallmentPlan>>, fd: FormData) => {
    const r = await createInstallmentPlan(customerId, prev, fd);
    if (r?.ok) setOpen(false);
    return r;
  }, null);
  const [nextMonth] = useState(() => new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10));
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}><Plus />{t("new")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title={t("new")}>
          <ActionForm action={action} className="space-y-4">
            <FormAlert>{state?.error ? t(state.error === "invalid" ? "errorInvalid" : "errorGeneric") : null}</FormAlert>
            <Field label={t("title")}><Input name="title" required maxLength={80} placeholder={t("titlePlaceholder")} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("total")}><Input name="total" required inputMode="decimal" placeholder="3000" /></Field>
              <Field label={t("count")}><Input name="count" type="number" required min={1} max={36} defaultValue={6} /></Field>
            </div>
            <Field label={t("firstDue")}><Input name="first_due" type="date" required defaultValue={nextMonth} /></Field>
            <Field label={t("note")}><Input name="note" maxLength={300} /></Field>
            <p className="text-xs text-fg-muted">{t("hint")}</p>
            <div className="flex justify-end"><SubmitButton>{t("create")}</SubmitButton></div>
          </ActionForm>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function PaidToggle({ id, paid }: { id: string; paid: boolean }) {
  const t = useTranslations("customers.installments");
  const [pending, start] = useTransition();
  return paid
    ? <Button variant="ghost" size="sm" disabled={pending} onClick={() => confirm(t("unpayConfirm")) && start(() => setInstallmentPaid(id, false))}><Check className="text-success" />{t("paid")}</Button>
    : <Button variant="secondary" size="sm" disabled={pending} onClick={() => start(() => setInstallmentPaid(id, true))}>{t("markPaid")}</Button>;
}

export function CancelPlan({ id }: { id: string }) {
  const t = useTranslations("customers.installments");
  const [pending, start] = useTransition();
  return <Button variant="ghost" size="icon" aria-label={t("cancel")} disabled={pending} onClick={() => confirm(t("cancelConfirm")) && start(() => cancelInstallmentPlan(id))}><X /></Button>;
}
