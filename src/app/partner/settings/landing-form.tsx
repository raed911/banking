"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { ActionForm } from "@/components/forms/action-form";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { savePartnerLanding } from "@/features/partners/actions";

type L = { landing_title: string | null; landing_subtitle: string | null; landing_points: string | null };

/** Text of the partner's home page; empty fields keep the default text (in the visitor's language). */
export function LandingForm({ partner, defaults, url }: { partner: L; defaults: { title: string; subtitle: string; points: string }; url: string | null }) {
  const t = useTranslations("partner");
  const [state, action] = useActionState(savePartnerLanding, null);
  return (
    <ActionForm action={action} className="space-y-5" data-testid="partner-landing-form">
      <p className="text-sm text-fg-muted">{t("landingHint")}</p>
      <FormAlert>{state?.error ? t(`errors.${state.error}` as "errors.generic") : null}</FormAlert>
      <FormAlert tone="success">{state?.ok ? t("saved") : null}</FormAlert>
      <Field label={t("landingTitle")} htmlFor="pl-title"><Input id="pl-title" name="landing_title" maxLength={120} defaultValue={partner.landing_title ?? ""} placeholder={defaults.title} /></Field>
      <Field label={t("landingSubtitle")} htmlFor="pl-subtitle"><Textarea id="pl-subtitle" name="landing_subtitle" maxLength={400} rows={3} defaultValue={partner.landing_subtitle ?? ""} placeholder={defaults.subtitle} /></Field>
      <Field label={t("landingPoints")} htmlFor="pl-points"><Textarea id="pl-points" name="landing_points" rows={5} defaultValue={partner.landing_points ?? ""} placeholder={defaults.points} /></Field>
      <div className="flex items-center justify-end gap-3">
        {url && <a href={url} target="_blank" rel="noopener" className="text-sm font-medium text-fg-muted underline underline-offset-4">{t("view")}</a>}
        <SubmitButton>{t("save")}</SubmitButton>
      </div>
    </ActionForm>
  );
}
