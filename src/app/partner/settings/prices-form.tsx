"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { ActionForm } from "@/components/forms/action-form";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { savePartnerPrices } from "@/features/partners/actions";
import { formatTND } from "@/lib/utils";

type Plan = { id: string; label: string; reference_millimes: number; display_millimes: number | null };

/** Prices the partner shows on its Pricing page and to its merchants; empty = the reference price. */
export function PricesForm({ plans }: { plans: Plan[] }) {
  const t = useTranslations("partner");
  const [state, action] = useActionState(savePartnerPrices, null);
  return (
    <ActionForm action={action} className="space-y-5" data-testid="partner-prices-form">
      <p className="text-sm text-fg-muted">{t("pricesHint")}</p>
      <FormAlert>{state?.error ? t(`errors.${state.error}` as "errors.generic") : null}</FormAlert>
      <FormAlert tone="success">{state?.ok ? t("pricesSaved") : null}</FormAlert>
      <div className="grid gap-4 sm:grid-cols-2">
        {plans.map((p) => (
          <Field key={p.id} label={p.label} htmlFor={`pp-${p.id}`} hint={t("pricesReference", { price: formatTND(p.reference_millimes) })}>
            <div className="relative">
              <Input id={`pp-${p.id}`} name={`price_${p.id}`} inputMode="decimal" dir="ltr" className="pe-12"
                defaultValue={p.display_millimes == null ? "" : String(p.display_millimes / 1000)} placeholder={String(p.reference_millimes / 1000)} />
              <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-sm text-fg-muted">TND</span>
            </div>
          </Field>
        ))}
      </div>
      <div className="flex justify-end"><SubmitButton>{t("pricesSave")}</SubmitButton></div>
    </ActionForm>
  );
}
