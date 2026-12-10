"use client";
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { Ban, CalendarClock, Check } from "lucide-react";
import { ActionForm } from "@/components/forms/action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormAlert } from "@/components/forms/form-alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { WalletCard } from "@/components/loyalty/wallet-card";
import { saveSeason } from "@/features/programs/actions";
import { SEASONS, SEASON_IDS, seasonBanner, suggestedPeriod, tunisToday, type SeasonId } from "@/lib/wallet/seasons";
import { publicAssetUrl } from "@/lib/storage";
import { cn } from "@/lib/utils";

type Current = { season_theme: string | null; season_starts: string | null; season_ends: string | null; season_message: string | null };

export function SeasonPicker({ programId, canEdit, locale, merchantName, program, design, current }: {
  programId: string; canEdit: boolean; locale: string; merchantName: string;
  program: { name: string; type: "stamps" | "points" | "visits"; stamps_required: number | null; reward_title: string | null };
  design: { logo_text: string | null; logo_path: string | null; stamp_icon: string; stamp_image_path?: string | null } | null;
  current: Current;
}) {
  const t = useTranslations("programs.season");
  const tf = useTranslations("programs");
  const [state, action] = useActionState(saveSeason.bind(null, programId), null);
  const [theme, setTheme] = useState<SeasonId | "">((SEASON_IDS as readonly string[]).includes(current.season_theme ?? "") ? (current.season_theme as SeasonId) : "");
  const [starts, setStarts] = useState(current.season_starts ?? "");
  const [ends, setEnds] = useState(current.season_ends ?? "");
  const [message, setMessage] = useState(current.season_message ?? "");
  const fe = state?.fieldErrors ?? {};
  const today = tunisToday();
  const l = locale === "ar" || locale === "en" ? locale : "fr";

  function pick(id: SeasonId | "") {
    setTheme(id);
    if (id && id !== current.season_theme) { const p = suggestedPeriod(id, today); setStarts(p.starts); setEnds(p.ends); }
    if (!id) { setStarts(""); setEnds(""); }
  }

  const saved = current.season_theme && current.season_starts && current.season_ends;
  const status = !saved ? null : current.season_ends! < today ? "ended" : current.season_starts! > today ? "scheduled" : "live";
  const s = theme ? SEASONS[theme] : null;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><CardTitle>{t("title")}</CardTitle><CardDescription>{t("desc")}</CardDescription></div>
          {status && (
            <Badge tone={status === "live" ? "success" : status === "scheduled" ? "warning" : "neutral"} dot>
              {t(`status.${status}`, { theme: t(`themes.${current.season_theme}` as "themes.newyear"), from: current.season_starts!, to: current.season_ends! })}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <ActionForm action={action} className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <input type="hidden" name="season_theme" value={theme} />
          <div className="space-y-5">
            <FormAlert>{state?.error && state.error !== "validation" ? tf(`errors.${state.error}` as "errors.generic") : null}</FormAlert>
            <FormAlert tone="success">{state?.ok ? t("saved") : null}</FormAlert>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {SEASON_IDS.map((id) => (
                <button type="button" key={id} disabled={!canEdit} onClick={() => pick(id)} aria-pressed={theme === id}
                  className={cn("group overflow-hidden rounded-xl border text-start transition", theme === id ? "border-ink-900 ring-2 ring-ink-900" : "border-border-strong hover:border-ink-400")}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={seasonBanner(id)} alt="" className="aspect-[1125/369] w-full object-cover" />
                  <span className="flex items-center justify-between gap-2 px-2.5 py-2 text-sm font-medium">
                    <span className="truncate">{SEASONS[id].emoji} {t(`themes.${id}`)}</span>
                    {theme === id && <Check className="size-4 shrink-0" />}
                  </span>
                </button>
              ))}
              <button type="button" disabled={!canEdit} onClick={() => pick("")} aria-pressed={theme === ""}
                className={cn("grid min-h-24 place-items-center gap-1 rounded-xl border border-dashed p-3 text-sm font-medium transition", theme === "" ? "border-ink-900 ring-2 ring-ink-900" : "border-border-strong text-fg-muted hover:border-ink-400")}>
                <Ban className="size-5" />{t("none")}
              </button>
            </div>

            {theme && (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t("starts")} htmlFor="season_starts" error={fe.season_starts ? t("errors.dates") : undefined}>
                    <Input id="season_starts" name="season_starts" type="date" required disabled={!canEdit} value={starts} onChange={(e) => setStarts(e.target.value)} />
                  </Field>
                  <Field label={t("ends")} htmlFor="season_ends" error={fe.season_ends ? t(fe.season_ends.includes("too_long") ? "errors.tooLong" : "errors.dates") : undefined}>
                    <Input id="season_ends" name="season_ends" type="date" required min={starts || undefined} disabled={!canEdit} value={ends} onChange={(e) => setEnds(e.target.value)} />
                  </Field>
                </div>
                {(theme === "ramadan" || theme === "eid") && <p className="flex items-center gap-2 text-xs text-fg-muted"><CalendarClock className="size-4 shrink-0" />{t("lunarHint")}</p>}
                <Field label={t("message")} htmlFor="season_message" optional={t("optional")} hint={t("messageHint")}>
                  <textarea id="season_message" name="season_message" rows={2} maxLength={200} disabled={!canEdit} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={s!.message[l]}
                    className="w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm outline-none transition focus:ring-4 focus:ring-[var(--ring)]" />
                </Field>
              </>
            )}
            <p className="text-xs text-fg-muted">{t("how")}</p>
            {canEdit && <div className="flex justify-end"><SubmitButton>{tf("form.save")}</SubmitButton></div>}
          </div>

          <div className="lg:sticky lg:top-8">
            <div className="text-xs font-medium uppercase tracking-[0.14em] text-fg-subtle">{t("preview")}</div>
            <div className="mt-3 flex justify-center rounded-3xl border border-border bg-gradient-to-b from-surface-muted to-surface p-5">
              {s ? (
                <WalletCard compact merchantName={design?.logo_text || merchantName} programName={program.name} type={program.type} stampsRequired={program.stamps_required}
                  balance={program.type === "points" ? 340 : Math.ceil((program.stamps_required ?? 10) * 0.6)} customerName="Leila B." rewardTitle={program.reward_title}
                  backgroundColor={s.background_color} foregroundColor={s.foreground_color} labelColor={s.label_color} accentColor={s.accent_color}
                  stampIcon={design?.stamp_icon} stampImageUrl={publicAssetUrl(design?.stamp_image_path ?? null)} logoUrl={publicAssetUrl(design?.logo_path ?? null)} stripUrl={seasonBanner(theme as SeasonId)} serial="VY7K-29QM" />
              ) : <p className="py-10 text-center text-sm text-fg-muted">{t("noneHint")}</p>}
            </div>
            {s && program.type !== "points" && <p className="mt-2 text-xs text-fg-muted">{t("stampsHint")}</p>}
          </div>
        </ActionForm>
      </CardContent>
    </Card>
  );
}
