"use client";
import { useActionState, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { ActionForm } from "@/components/forms/action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormAlert } from "@/components/forms/form-alert";
import { WalletCard } from "@/components/loyalty/wallet-card";
import { applyTemplate } from "@/features/card-templates/actions";
import { FIELDS, FIELD_IDS, templatesFor } from "@/lib/card-templates/catalog";
import { cn } from "@/lib/utils";

/**
 * The ready-made cards: pick a business field, then one of its 20 templates.
 * `programId` restyles an existing card; without it the choice creates the merchant's first programme.
 */
export function TemplateGallery({ merchantName, initialField, programId = null, next, currentTemplate, footer }: {
  merchantName: string; initialField: string; programId?: string | null; next?: "welcome"; currentTemplate?: string | null; footer?: React.ReactNode;
}) {
  const t = useTranslations("templates");
  const ar = useLocale() === "ar";
  const [field, setField] = useState(FIELD_IDS.includes(initialField) ? initialField : "autre");
  const [picked, setPicked] = useState<string | null>(currentTemplate ?? null);
  const [state, action] = useActionState(applyTemplate.bind(null, programId), null);
  const list = useMemo(() => templatesFor(field), [field]);
  const chosen = list.find((x) => x.id === picked) ?? null;

  return (
    <>
    <ActionForm action={action} className="w-full">
      <input type="hidden" name="template" value={picked ?? ""} />
      {next && <input type="hidden" name="next" value={next} />}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-3 [scrollbar-width:none]" role="tablist" aria-label={t("fields")}>
        {FIELD_IDS.map((id) => (
          <button key={id} type="button" role="tab" aria-selected={field === id} onClick={() => setField(id)}
            className={cn("shrink-0 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors", field === id ? "border-ink-900 bg-ink-900 text-white" : "border-border bg-surface text-fg-muted hover:border-ink-900/40")}>
            {ar ? FIELDS[id]!.ar : FIELDS[id]!.fr}
          </button>
        ))}
      </div>
      <FormAlert>{state?.error ? t(`errors.${state.error === "points" ? "points" : "generic"}`) : null}</FormAlert>
      <div className="mt-4 grid gap-5 pb-6 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((tpl) => {
          const on = picked === tpl.id;
          return (
            <button key={tpl.id} type="button" onClick={() => setPicked(tpl.id)} aria-pressed={on} data-template={tpl.id}
              className={cn("group relative rounded-3xl border bg-surface p-3 text-start transition-all", on ? "border-ink-900 shadow-lg ring-2 ring-ink-900" : "border-border hover:-translate-y-0.5 hover:shadow-md")}>
              <WalletCard compact hideBarcode className="mx-auto max-w-none" merchantName={merchantName} programName={tpl.reward} type="stamps" stampsRequired={tpl.steps}
                balance={Math.max(1, Math.round(tpl.steps * 0.62))} rewardTitle={tpl.reward} backgroundColor={tpl.colors.bg} foregroundColor={tpl.colors.fg} labelColor={tpl.colors.label} accentColor={tpl.colors.accent}
                progress={{ style: tpl.style, colors: tpl.extra }} />
              <div className="flex items-center justify-between gap-2 px-1 pt-3">
                <span className="truncate text-sm font-semibold">{ar ? tpl.name.ar : tpl.name.fr}</span>
                {on && <span className="grid size-6 shrink-0 place-items-center rounded-full bg-ink-900 text-white"><Check className="size-3.5" /></span>}
              </div>
            </button>
          );
        })}
      </div>
      {/* stays in view while scrolling; in the dashboard it sits above the phone's bottom navigation */}
      <div className={cn("sticky z-20 rounded-2xl border border-border bg-surface/95 px-4 py-3 shadow-lg backdrop-blur", programId ? "bottom-28 lg:bottom-4" : "bottom-4")}>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 text-sm">
            {chosen ? <span className="block truncate font-medium">{ar ? chosen.name.ar : chosen.name.fr}</span> : <span className="text-fg-muted">{t("pick")}</span>}
          </div>
          <SubmitButton size="lg" variant="accent" disabled={!chosen}>{programId ? t("apply") : t("use")}</SubmitButton>
        </div>
      </div>
    </ActionForm>
    {/* outside the form above: the footer may hold its own form (back to classic stamps) */}
    {footer && <div className="mt-4 pb-28 text-center lg:pb-4">{footer}</div>}
    </>
  );
}
