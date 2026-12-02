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
import { addPartnerMember, closePartnerStatement, createPartner, decidePartnerPrice, markPartnerPaid, setPartnerActive, updatePartner } from "@/features/partners/admin-actions";
import { enterPartner } from "@/features/partners/actions";

const errText = (t: ReturnType<typeof useTranslations>, e?: string) => (e && t.has(`errors.${e}`) ? t(`errors.${e}` as "errors.generic") : t("errors.generic"));

export function NewPartnerForm() {
  const t = useTranslations("admin.partners");
  const [state, action] = useActionState(createPartner, null);
  return (
    <ActionForm action={action} className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2"><FormAlert>{state?.error ? errText(t, state.error) : null}</FormAlert></div>
      <Field label={t("name")} htmlFor="np-name"><Input id="np-name" name="name" required maxLength={80} /></Field>
      <Field label={t("slug")} htmlFor="np-slug"><Input id="np-slug" name="slug" required pattern="[a-z0-9-]{2,40}" dir="ltr" /></Field>
      <Field label={t("domain")} htmlFor="np-domain" hint={t("domainHint")}><Input id="np-domain" name="domain" dir="ltr" /></Field>
      <Field label={t("owner")} htmlFor="np-owner"><Input id="np-owner" name="owner" type="email" dir="ltr" /></Field>
      <Field label={t("credit")} htmlFor="np-credit"><Input id="np-credit" name="credit" type="number" min={0} step="1" defaultValue={10000} /></Field>
      <Field label={t("share")} htmlFor="np-share"><Input id="np-share" name="share" type="number" min={0} max={100} step="0.5" defaultValue={50} /></Field>
      <Field label={t("trial")} htmlFor="np-trial"><Input id="np-trial" name="trial" type="number" min={0} max={60} defaultValue={7} /></Field>
      <div className="flex items-end justify-end"><SubmitButton>{t("create")}</SubmitButton></div>
    </ActionForm>
  );
}

export function PartnerSettingsForm({ partner }: { partner: { id: string; name: string; domain: string | null; credit_limit_millimes: number; share_percent: number; trial_days: number } }) {
  const t = useTranslations("admin.partners");
  const [state, action] = useActionState(updatePartner.bind(null, partner.id), null);
  return (
    <ActionForm action={action} className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2"><FormAlert>{state?.error ? errText(t, state.error) : null}</FormAlert><FormAlert tone="success">{state?.ok ? t("saved") : null}</FormAlert></div>
      <Field label={t("name")} htmlFor="ps-name"><Input id="ps-name" name="name" required defaultValue={partner.name} /></Field>
      <Field label={t("domain")} htmlFor="ps-domain" hint={t("domainHint")}><Input id="ps-domain" name="domain" defaultValue={partner.domain ?? ""} dir="ltr" /></Field>
      <Field label={t("credit")} htmlFor="ps-credit"><Input id="ps-credit" name="credit" type="number" min={0} defaultValue={partner.credit_limit_millimes / 1000} /></Field>
      <Field label={t("share")} htmlFor="ps-share"><Input id="ps-share" name="share" type="number" min={0} max={100} step="0.5" defaultValue={partner.share_percent} /></Field>
      <Field label={t("trial")} htmlFor="ps-trial"><Input id="ps-trial" name="trial" type="number" min={0} max={60} defaultValue={partner.trial_days} /></Field>
      <div className="flex items-end justify-end"><SubmitButton>{t("save")}</SubmitButton></div>
    </ActionForm>
  );
}

export function PartnerControls({ partnerId, active }: { partnerId: string; active: boolean }) {
  const t = useTranslations("admin.partners");
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="accent" disabled={pending} onClick={() => start(async () => { await enterPartner(partnerId); })}>{t("open")}</Button>
      <Button variant={active ? "danger" : "secondary"} disabled={pending} onClick={() => start(() => setPartnerActive(partnerId, !active))}>{active ? t("suspend") : t("reactivate")}</Button>
    </div>
  );
}

export function ApprovalButtons({ activationId }: { activationId: string }) {
  const t = useTranslations("admin.partners");
  const [pending, start] = useTransition();
  const go = (ok: boolean) => start(async () => { const r = await decidePartnerPrice(activationId, ok); if (!r?.ok) toast.error(errText(t, r?.error)); });
  return <div className="flex gap-1"><Button size="sm" disabled={pending} onClick={() => go(true)}>{t("approve")}</Button><Button size="sm" variant="ghost" disabled={pending} onClick={() => go(false)}>{t("reject")}</Button></div>;
}

export function CloseStatementButton({ partnerId }: { partnerId: string }) {
  const t = useTranslations("admin.partners");
  const [pending, start] = useTransition();
  return <Button size="sm" variant="secondary" disabled={pending} onClick={() => start(async () => { const r = await closePartnerStatement(partnerId); if (!r?.ok) toast.error(errText(t, r?.error)); })}>{t("close")}</Button>;
}

export function MarkPaidButton({ partnerId, settlementId }: { partnerId: string; settlementId: string }) {
  const t = useTranslations("admin.partners");
  const [pending, start] = useTransition();
  return <Button size="sm" disabled={pending} onClick={() => { const ref = prompt(t("paymentRef")) ?? ""; start(async () => { const r = await markPartnerPaid(partnerId, settlementId, ref); if (!r?.ok) toast.error(errText(t, r?.error)); }); }}>{t("markPaid")}</Button>;
}

export function AddMemberForm({ partnerId }: { partnerId: string }) {
  const t = useTranslations("admin.partners");
  const [email, setEmail] = useState("");
  const [pending, start] = useTransition();
  return (
    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await addPartnerMember(partnerId, email); if (r.ok) { toast.success(t("memberAdded")); setEmail(""); } else toast.error(errText(t, r.error)); }); }}>
      <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@…" dir="ltr" aria-label={t("owner")} />
      <Button type="submit" variant="secondary" disabled={pending}>{t("addMember")}</Button>
    </form>
  );
}
