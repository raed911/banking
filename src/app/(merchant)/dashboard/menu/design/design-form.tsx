"use client";
import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { ActionForm } from "@/components/forms/action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormAlert } from "@/components/forms/form-alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { saveMenuSettings } from "@/features/menu/actions";
import { MENU_LANGS, MENU_THEMES, tableUrl, type MenuTheme } from "@/lib/menu/core";
import type { MenuSettingsRow } from "@/lib/menu/server";

// the colours of each design, as the public menu shows them
const SWATCH: Record<MenuTheme, [string, string, string]> = {
  noir: ["#0b0907", "#d4b072", "#f3ebde"], trattoria: ["#b8241a", "#fbf4e8", "#2f7a3e"], omakase: ["#0e0f11", "#ff7d5c", "#f2efe8"], blanc: ["#f7f3ec", "#1a1612", "#b59a6a"],
};

export function DesignForm({ settings, base, slug, merchantName }: { settings: MenuSettingsRow; base: string; slug: string; merchantName: string }) {
  const t = useTranslations("tableMenu.design");
  const tf = useTranslations("tableMenu.dishes.form");
  const te = useTranslations("tableMenu.errors");
  const [state, action] = useActionState(saveMenuSettings, null);
  const [theme, setTheme] = useState<MenuTheme>(settings.theme);
  const link = tableUrl(base, slug);
  useEffect(() => { if (state?.ok) toast.success(t("saved")); }, [state, t]);

  return (
    <ActionForm action={action} className="space-y-6">
      <FormAlert>{state?.error ? te(state.error as "generic") : null}</FormAlert>
      <div className="grid gap-3 md:grid-cols-2">
        {([["enabled", settings.enabled, "online", "onlineHint"], ["ordering_enabled", settings.ordering_enabled, "ordering", "orderingHint"]] as const).map(([name, on, label, hint]) => (
          <label key={name} className="flex items-start gap-3 rounded-2xl border border-border bg-surface p-4">
            <input type="checkbox" name={name} defaultChecked={on} className="mt-1 size-4" />
            <span><span className="block text-sm font-medium">{t(label)}</span><span className="block text-xs text-fg-muted">{t(hint)}</span></span>
          </label>
        ))}
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">{t("theme")}</legend>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {MENU_THEMES.map((d) => (
            <label key={d} className={cn("cursor-pointer overflow-hidden rounded-2xl border-2 bg-surface transition", theme === d ? "border-ink-900 dark:border-lime-300" : "border-border")}>
              <input type="radio" name="theme" value={d} checked={theme === d} onChange={() => setTheme(d)} className="sr-only" />
              <div className="flex h-20 items-end gap-1.5 p-3" style={{ background: SWATCH[d][0] }}>
                <span className="h-6 w-10 rounded-full" style={{ background: SWATCH[d][1] }} /><span className="size-6 rounded-full" style={{ background: SWATCH[d][2] }} />
              </div>
              <div className="p-3">
                <div className="text-sm font-medium">{t(`themes.${d}.name`)}</div>
                <div className="text-xs text-fg-muted">{t(`themes.${d}.hint`)}</div>
                <a href={`${link}?theme=${d}`} target="_blank" rel="noopener" className="mt-1 inline-flex items-center gap-1 text-xs underline-offset-2 hover:underline" onClick={(e) => e.stopPropagation()}><ExternalLink className="size-3" />{t("preview")}</a>
              </div>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t("name")} hint={t("nameHint")}>
          <div className="space-y-2">{MENU_LANGS.map((l) => <Input key={l} name={`name_${l}`} maxLength={60} dir={l === "ar" ? "rtl" : "ltr"} placeholder={`${merchantName} · ${tf(l)}`} aria-label={`${t("name")} · ${tf(l)}`} defaultValue={settings.name[l] ?? ""} />)}</div>
        </Field>
        <Field label={t("tagline")} optional={tf("optional")}>
          <div className="space-y-2">{MENU_LANGS.map((l) => <Input key={l} name={`tagline_${l}`} maxLength={120} dir={l === "ar" ? "rtl" : "ltr"} placeholder={`${t("taglinePlaceholder")} · ${tf(l)}`} aria-label={`${t("tagline")} · ${tf(l)}`} defaultValue={settings.tagline[l] ?? ""} />)}</div>
        </Field>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-sunken p-4">
        <div className="min-w-0"><div className="text-xs text-fg-muted">{t("link")}</div><div className="truncate text-sm font-medium" dir="ltr">{link}</div></div>
        <Button type="button" variant="secondary" size="sm" onClick={async () => { await navigator.clipboard.writeText(link); toast.success(t("copied")); }}><Copy />{t("copyLink")}</Button>
      </div>
      <div className="flex justify-end"><SubmitButton>{tf("save")}</SubmitButton></div>
    </ActionForm>
  );
}
