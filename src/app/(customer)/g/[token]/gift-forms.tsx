"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { ActionForm } from "@/components/forms/action-form";
import { claimGift, unlockGift } from "@/features/gift-cards/public-actions";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormAlert } from "@/components/forms/form-alert";
import { BirthdayInput } from "@/components/forms/birthday-input";

/** Activation: first name, phone, birthday (the phone the gift will be bound to). */
export function ClaimForm({ token, merchant }: { token: string; merchant: string }) {
  const t = useTranslations("public.gift");
  const [state, action] = useActionState(claimGift.bind(null, token), null);
  return (
    <ActionForm action={action} className="mt-4 space-y-4">
      <FormAlert>{state?.error && !state.fieldErrors ? t(`errors.${state.error}` as "errors.generic") : null}</FormAlert>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("firstName")} htmlFor="first_name"><Input id="first_name" name="first_name" autoComplete="given-name" required maxLength={60} className="h-12 text-base" /></Field>
        <Field label={t("lastName")} htmlFor="last_name" optional={t("optional")}><Input id="last_name" name="last_name" autoComplete="family-name" maxLength={60} className="h-12 text-base" /></Field>
      </div>
      <Field label={t("phone")} htmlFor="phone" hint={t("phoneHint")} error={state?.fieldErrors?.phone ? t("errors.invalid_phone") : undefined}>
        <Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required placeholder="20 123 456" className="h-12 text-base" dir="ltr" />
      </Field>
      <Field label={t("birthday")} htmlFor="birthday" error={state?.fieldErrors?.birthday ? t("errors.invalid_birthday") : undefined}><BirthdayInput id="birthday" size="lg" /></Field>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <label className="flex items-start gap-3 text-sm text-fg-muted"><input type="checkbox" name="consent" className="mt-0.5 size-4 accent-ink-900" />{t("consent", { merchant })}</label>
      <SubmitButton size="xl" variant="accent" className="w-full">{t("activate")}</SubmitButton>
      <p className="text-center text-xs text-fg-subtle">{t("privacy", { merchant })}</p>
    </ActionForm>
  );
}

/** An activated card on another device: the same phone shows it again. */
export function UnlockForm({ token }: { token: string }) {
  const t = useTranslations("public.gift");
  const [state, action] = useActionState(unlockGift.bind(null, token), null);
  return (
    <ActionForm action={action} className="mt-4 space-y-4">
      <FormAlert>{state?.error && !state.fieldErrors ? t(`errors.${state.error}` as "errors.generic") : null}</FormAlert>
      <Field label={t("phone")} htmlFor="phone" error={state?.fieldErrors?.phone ? t(state.error === "wrong_phone" ? "errors.wrong_phone" : "errors.invalid_phone") : undefined}>
        <Input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required placeholder="20 123 456" className="h-12 text-base" dir="ltr" />
      </Field>
      <SubmitButton size="xl" variant="accent" className="w-full">{t("show")}</SubmitButton>
    </ActionForm>
  );
}
