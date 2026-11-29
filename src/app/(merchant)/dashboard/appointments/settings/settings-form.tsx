"use client";
import { useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import QRCode from "qrcode";
import { Copy, Download, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { ActionForm } from "@/components/forms/action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormAlert } from "@/components/forms/form-alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { saveBookingSettings } from "@/features/appointments/actions";
import type { Hours } from "@/lib/appointments/time";

type Settings = { enabled: boolean; code: string; program_id: string | null; hours: Hours; slot_minutes: number; step_minutes: number; capacity: number;
  min_notice_minutes: number; max_days_ahead: number; cancel_limit_minutes: number; packs: string[]; welcome_text: string | null };

const DEFAULT_HOURS: Hours = { 0: [], 1: [["09:00", "19:00"]], 2: [["09:00", "19:00"]], 3: [["09:00", "19:00"]], 4: [["09:00", "19:00"]], 5: [["09:00", "19:00"]], 6: [["09:00", "19:00"]] };
const ORDER = ["1", "2", "3", "4", "5", "6", "0"];
const sel = "h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm";

function Qr({ url }: { url: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => { QRCode.toString(url, { type: "svg", margin: 1, color: { dark: "#101828", light: "#FFFFFF" } }).then(setSvg); }, [url]);
  // svg is generated locally by the qrcode library from our own URL
  return <div className="aspect-square w-32 shrink-0 rounded-xl border border-border bg-white p-2 [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function BookingSettingsForm({ settings, programs, defaultProgram, appUrl }: { settings: Settings | null; programs: { id: string; name: string }[]; defaultProgram: string | null; appUrl: string }) {
  const t = useTranslations("appt.settings");
  const [state, action] = useActionState(saveBookingSettings, null);
  const [hours, setHours] = useState<Hours>(settings?.hours ?? DEFAULT_HOURS);
  const url = settings ? `${appUrl}/book/${settings.code}` : null;
  const setRange = (d: string, i: number, k: 0 | 1, v: string) => setHours((h) => ({ ...h, [d]: (h[d] ?? []).map((r, j) => (j === i ? (k === 0 ? [v, r[1]] : [r[0], v]) : r)) as [string, string][] }));
  const minutes = (opts: number[]) => opts.map((m) => <option key={m} value={m}>{m >= 1440 ? t("days", { count: m / 1440 }) : m >= 60 && m % 60 === 0 ? t("hours", { count: m / 60 }) : t("minutes", { count: m })}</option>);

  async function downloadQr() {
    if (!url) return;
    const a = document.createElement("a");
    a.href = await QRCode.toDataURL(url, { width: 1200, margin: 2, color: { dark: "#101828", light: "#FFFFFF" } });
    a.download = "vayro-rendez-vous.png"; a.click();
  }

  return (
    <ActionForm action={action} className="space-y-6">
      <input type="hidden" name="hours" value={JSON.stringify(hours)} />
      <FormAlert>{state?.error ? (t.has(`errors.${state.error}`) ? t(`errors.${state.error}` as "errors.generic") : t("errors.generic")) : null}</FormAlert>
      <FormAlert tone="success">{state?.ok ? t("saved") : null}</FormAlert>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-4 pt-6">
          <label className="flex flex-1 items-center gap-3 text-sm font-medium">
            <input type="checkbox" id="b-enabled" name="enabled" defaultChecked={settings?.enabled ?? true} className="size-5 accent-ink-900" />{t("enabled")}
          </label>
          <Field label={t("program")} htmlFor="b-program" hint={t("programHint")} className="w-full sm:w-72">
            <select id="b-program" name="program_id" defaultValue={settings?.program_id ?? defaultProgram ?? ""} className={sel}>
              <option value="">{t("noProgram")}</option>{programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        </CardContent>
      </Card>

      {url && (
        <Card>
          <CardHeader><div><CardTitle>{t("link")}</CardTitle><CardDescription>{t("linkDesc")}</CardDescription></div></CardHeader>
          <CardContent className="flex flex-wrap items-center gap-4">
            <Qr url={url} />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="truncate rounded-lg bg-surface-muted px-3 py-2 font-mono text-xs" dir="ltr" data-testid="booking-url">{url}</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="secondary" onClick={() => { navigator.clipboard.writeText(url); toast.success(t("copied")); }}><Copy />{t("copy")}</Button>
                <Button type="button" size="sm" variant="secondary" onClick={downloadQr}><Download />{t("downloadQr")}</Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><div><CardTitle>{t("openingHours")}</CardTitle><CardDescription>{t("openingHoursDesc")}</CardDescription></div></CardHeader>
        <CardContent className="space-y-2">
          {ORDER.map((d) => {
            const ranges = hours[d] ?? [];
            return (
              <div key={d} className="flex flex-wrap items-center gap-2 rounded-xl border border-border p-2.5">
                <label className="flex w-32 items-center gap-2 text-sm font-medium">
                  <input type="checkbox" checked={ranges.length > 0} onChange={(e) => setHours((h) => ({ ...h, [d]: e.target.checked ? [["09:00", "19:00"]] : [] }))} className="size-4 accent-ink-900" aria-label={t(`weekday.${d}`)} />
                  {t(`weekday.${d}`)}
                </label>
                {ranges.length === 0 ? <span className="text-sm text-fg-subtle">{t("closed")}</span> : ranges.map((r, i) => (
                  <span key={i} className="flex items-center gap-1" dir="ltr">
                    <Input type="time" value={r[0]} onChange={(e) => setRange(d, i, 0, e.target.value)} className="h-9 w-28" aria-label={`${t(`weekday.${d}`)} ${t("from")}`} />
                    <span className="text-fg-subtle">–</span>
                    <Input type="time" value={r[1]} onChange={(e) => setRange(d, i, 1, e.target.value)} className="h-9 w-28" aria-label={`${t(`weekday.${d}`)} ${t("to")}`} />
                    {i > 0 && <Button type="button" size="icon" variant="ghost" onClick={() => setHours((h) => ({ ...h, [d]: ranges.filter((_, j) => j !== i) }))} aria-label={t("removeRange")}><X /></Button>}
                  </span>
                ))}
                {ranges.length > 0 && ranges.length < 3 && (
                  <Button type="button" size="sm" variant="ghost" onClick={() => setHours((h) => ({ ...h, [d]: [...ranges, [ranges[ranges.length - 1]![1] < "23:00" ? ranges[ranges.length - 1]![1] : "14:00", "19:00"]] as [string, string][] }))}><Plus />{t("addRange")}</Button>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><div><CardTitle>{t("rules")}</CardTitle><CardDescription>{t("rulesDesc")}</CardDescription></div></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <Field label={t("slot")} htmlFor="b-slot" hint={t("slotHint")}><select id="b-slot" name="slot_minutes" defaultValue={settings?.slot_minutes ?? 60} className={sel}>{minutes([15, 20, 30, 45, 60, 90, 120, 150, 180, 240])}</select></Field>
          <Field label={t("step")} htmlFor="b-step" hint={t("stepHint")}><select id="b-step" name="step_minutes" defaultValue={settings?.step_minutes ?? 30} className={sel}>{minutes([10, 15, 20, 30, 60])}</select></Field>
          <Field label={t("capacity")} htmlFor="b-capacity" hint={t("capacityHint")}><Input id="b-capacity" name="capacity" type="number" min={1} max={50} defaultValue={settings?.capacity ?? 1} /></Field>
          <Field label={t("minNotice")} htmlFor="b-notice"><select id="b-notice" name="min_notice_minutes" defaultValue={settings?.min_notice_minutes ?? 120} className={sel}>{minutes([0, 30, 60, 120, 240, 720, 1440])}</select></Field>
          <Field label={t("maxDays")} htmlFor="b-max"><Input id="b-max" name="max_days_ahead" type="number" min={1} max={365} defaultValue={settings?.max_days_ahead ?? 30} /></Field>
          <Field label={t("cancelLimit")} htmlFor="b-cancel" hint={t("cancelLimitHint")}><select id="b-cancel" name="cancel_limit_minutes" defaultValue={settings?.cancel_limit_minutes ?? 180} className={sel}>{minutes([0, 60, 120, 180, 360, 720, 1440, 2880])}</select></Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><div><CardTitle>{t("packs")}</CardTitle><CardDescription>{t("packsDesc")}</CardDescription></div></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label={t("packsLabel")} htmlFor="b-packs" hint={t("packsHint")}><Textarea id="b-packs" name="packs" defaultValue={(settings?.packs ?? []).join("\n")} placeholder={"Pack mariée\nPromo -30% ongles"} className="min-h-28" /></Field>
          <Field label={t("welcome")} htmlFor="b-welcome" hint={t("welcomeHint")}><Textarea id="b-welcome" name="welcome_text" maxLength={300} defaultValue={settings?.welcome_text ?? ""} className="min-h-28" /></Field>
        </CardContent>
      </Card>

      <div className="flex justify-end"><SubmitButton size="lg">{t("save")}</SubmitButton></div>
    </ActionForm>
  );
}
