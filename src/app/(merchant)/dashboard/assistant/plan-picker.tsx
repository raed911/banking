"use client";
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { requestAssistantPlan } from "@/features/assistant/plan";
import { ActionForm } from "@/components/forms/action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormAlert } from "@/components/forms/form-alert";
import { cn, formatTND } from "@/lib/utils";

type Price = { months: number; amount_millimes: number; reply_cap: number };

export function AssistantPlanPicker({ prices, canBuy }: { prices: Price[]; canBuy: boolean }) {
  const t = useTranslations("assistant.plan");
  const [months, setMonths] = useState(prices.find((p) => p.months === 6)?.months ?? prices[0]?.months ?? 1);
  const [state, action] = useActionState(requestAssistantPlan, null);
  const monthly = prices.find((p) => p.months === 1)?.amount_millimes ?? 0;
  return (
    <ActionForm action={action} className="space-y-4">
      <input type="hidden" name="months" value={months} />
      <FormAlert>{state?.error ? t("error") : null}</FormAlert>
      <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" data-testid="assistant-plans">
        {prices.map((p) => {
          const perMonth = p.amount_millimes / p.months;
          const saving = monthly && p.months > 1 ? Math.round((1 - perMonth / monthly) * 100) : 0;
          return (
            <button key={p.months} type="button" role="radio" aria-checked={months === p.months} disabled={!canBuy} onClick={() => setMonths(p.months)}
              className={cn("relative rounded-2xl border p-4 text-start transition disabled:opacity-60", months === p.months ? "border-ink-900 ring-2 ring-ink-900" : "border-border-strong hover:border-ink-400")}>
              {saving > 0 && <span className="absolute end-3 top-3 rounded-full bg-lime-300 px-2 py-0.5 text-xs font-semibold text-ink-900">−{saving}%</span>}
              <div className="text-sm font-medium text-fg-muted">{t("months", { count: p.months })}</div>
              <div className="mt-1 font-display text-2xl tabular">{formatTND(p.amount_millimes)}</div>
              <div className="text-xs text-fg-muted">{p.months > 1 ? t("perMonth", { amount: formatTND(Math.round(perMonth)) }) : t("ttc")}</div>
              <div className="mt-3 flex items-center gap-1.5 text-xs"><Check className="size-3.5 text-lime-600" />{t("cap", { count: p.reply_cap })}</div>
            </button>
          );
        })}
      </div>
      {canBuy ? <div className="flex justify-end"><SubmitButton data-testid="assistant-plan-submit">{t("choose")}</SubmitButton></div> : <p className="text-sm text-fg-muted">{t("askOwner")}</p>}
    </ActionForm>
  );
}
