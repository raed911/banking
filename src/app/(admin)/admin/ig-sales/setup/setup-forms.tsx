"use client";
import { useActionState, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, Check, Copy, RotateCcw, Send, X } from "lucide-react";
import { ActionForm } from "@/components/forms/action-form";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { WalletCard } from "@/components/loyalty/wallet-card";
import { applySetup, queueSetup, rejectSetup, requeueSetup, testPush } from "@/features/account-setup/actions";
import { contrastRatio } from "@/features/programs/schemas";
import { BUSINESS_TYPES, JOIN_LINK_TOKEN, TONES, type SetupDesign } from "@/lib/account-setup/core";
import { STAMP_ICON_SVG } from "@/lib/wallet/stamp-icons";

const select = "h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm";
type T = ReturnType<typeof useTranslations>;
const err = (t: T, e?: string) => (e && t.has(`errors.${e}`) ? t(`errors.${e}` as "errors.generic") : t("errors.generic"));

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button type="button" size="sm" variant="secondary" onClick={() => navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }).catch(() => undefined)}>
      {done ? <Check /> : <Copy />}{label}
    </Button>
  );
}

/** «ابعث للمصمّم»: the admin queues a set-up by hand (logo file or a picture of the conversation). */
export function QueueForm({ merchantId, threadId, media, industry }: { merchantId: string; threadId: string | null; media: { path: string; url: string }[]; industry: string | null }) {
  const t = useTranslations("admin.igSales.setup");
  const [state, action] = useActionState(queueSetup, null);
  return (
    <ActionForm action={action} className="space-y-4" data-testid="setup-queue-form">
      <FormAlert>{state?.error ? err(t, state.error) : null}</FormAlert>
      <input type="hidden" name="merchant_id" value={merchantId} />
      <input type="hidden" name="thread_id" value={threadId ?? ""} />
      <Field label={t("logo")} hint={t("logoHint")} htmlFor="su-logo"><input id="su-logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp" className="block w-full text-sm" /></Field>
      {media.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("fromThread")}</legend>
          <div className="flex flex-wrap gap-3">
            {media.map((m, i) => (
              <label key={m.path} className="flex cursor-pointer flex-col items-center gap-1 text-xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.url} alt="" className="size-20 rounded-xl border border-border bg-white object-contain" />
                <input type="radio" name="media_path" value={m.path} defaultChecked={i === media.length - 1} />
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("businessType")} htmlFor="su-type">
          <select id="su-type" name="business_type" defaultValue={(BUSINESS_TYPES as readonly string[]).includes(industry ?? "") ? industry! : ""} className={select}>
            <option value="">—</option>
            {BUSINESS_TYPES.map((b) => <option key={b} value={b}>{t(`business.${b}`)}</option>)}
          </select>
        </Field>
        <Field label={t("tone")} htmlFor="su-tone">
          <select id="su-tone" name="tone" defaultValue="" className={select}>
            <option value="">{t("toneAuto")}</option>
            {TONES.map((b) => <option key={b} value={b}>{t(`tones.${b}`)}</option>)}
          </select>
        </Field>
      </div>
      <Field label={t("colourHint")} htmlFor="su-colour"><Input id="su-colour" name="colour_hint" maxLength={120} placeholder={t("colourPlaceholder")} /></Field>
      <Field label={t("mapsUrl")} htmlFor="su-maps"><Input id="su-maps" name="maps_url" maxLength={1000} dir="ltr" placeholder="https://maps.app.goo.gl/…" /></Field>
      <Field label={t("reviewUrl")} hint={t("reviewUrlHint")} htmlFor="su-review"><Input id="su-review" name="review_url" maxLength={500} dir="ltr" /></Field>
      <Field label={t("notes")} hint={t("notesHint")} htmlFor="su-notes"><Textarea id="su-notes" name="notes" maxLength={2000} className="min-h-24" dir="auto" /></Field>
      <div className="flex justify-end"><SubmitButton><Send />{t("queue")}</SubmitButton></div>
    </ActionForm>
  );
}

/** «أعد التصميم» (with what to change) and «ارفض». */
export function RequeueForm({ runId, canReject, onlyReject }: { runId: string; canReject: boolean; onlyReject?: boolean }) {
  const t = useTranslations("admin.igSales.setup");
  const [state, action] = useActionState(requeueSetup.bind(null, runId), null);
  const [pending, start] = useTransition();
  const reject = () => { if (confirm(t("confirmReject"))) start(() => rejectSetup(runId)); };
  if (onlyReject) return <div className="flex justify-end"><Button type="button" variant="ghost" size="sm" disabled={pending} onClick={reject}><X />{t("reject")}</Button></div>;
  return (
    <ActionForm action={action} className="space-y-3" data-testid="setup-requeue-form">
      <FormAlert>{state?.error ? err(t, state.error) : null}</FormAlert>
      <FormAlert tone="success">{state?.ok ? t("requeued") : null}</FormAlert>
      <Textarea name="instruction" maxLength={1000} className="min-h-20" dir="auto" placeholder={t("instructionPlaceholder")} />
      <div className="flex flex-wrap justify-end gap-2">
        {canReject && <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={reject}><X />{t("reject")}</Button>}
        <SubmitButton variant="secondary"><RotateCcw />{t("redesign")}</SubmitButton>
      </div>
    </ActionForm>
  );
}

export type EditorProps = {
  runId: string; merchantName: string; design: SetupDesign; applied: boolean;
  assets: { logoUrl: string | null; stampUrl: string | null; stripUrl: string | null };
  location: { lat: number; lng: number; radius_m: number } | null;
  reviewUrl: string; programs: { id: string; name: string; type: string }[]; appliedProgramId: string | null; hasClients: boolean;
};

/** The live preview (the product's own card component) with every field of the design editable, and «طبّق». */
export function RunEditor({ runId, merchantName, design, applied, assets, location, reviewUrl, programs, appliedProgramId, hasClients }: EditorProps) {
  const t = useTranslations("admin.igSales.setup");
  const [d, setD] = useState<SetupDesign>(design);
  const [state, action] = useActionState(async (prev: Awaited<ReturnType<typeof applySetup>>, fd: FormData) => (confirm(t("confirmApply", { merchant: merchantName })) ? applySetup(runId, prev, fd) : prev), null);
  const set = <K extends keyof SetupDesign>(k: K, v: SetupDesign[K]) => setD((p) => ({ ...p, [k]: v }));
  const colour = (k: keyof SetupDesign["palette"], v: string) => setD((p) => ({ ...p, palette: { ...p.palette, [k]: v.toUpperCase() } }));
  const message = (k: keyof SetupDesign["messages"], v: string) => setD((p) => ({ ...p, messages: { ...p.messages, [k]: v } }));
  const points = d.card_type === "points";
  const lowContrast = contrastRatio(d.palette.background, d.palette.foreground) < 4.5 || contrastRatio(d.palette.background, d.palette.accent) < 3;
  const needsProgramChoice = !appliedProgramId && programs.length > 0;

  return (
    <ActionForm action={action} className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_380px]" data-testid="setup-editor">
      <input type="hidden" name="design" value={JSON.stringify(d)} />
      <div className="min-w-0 space-y-5">
        <FormAlert>{state?.error ? `${err(t, state.error)}${state.message ? ` (${state.message})` : ""}` : null}</FormAlert>
        <FormAlert tone="success">{state?.ok ? `${t("appliedOk")}${state.message ? ` · ${t("skipped")}: ${state.message}` : ""}` : null}</FormAlert>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("f.programName")} htmlFor="ed-name"><Input id="ed-name" value={d.program_name} maxLength={80} onChange={(e) => set("program_name", e.target.value)} dir="auto" /></Field>
          <Field label={t("f.cardType")} htmlFor="ed-type">
            <select id="ed-type" className={select} value={d.card_type} onChange={(e) => set("card_type", e.target.value as SetupDesign["card_type"])}>
              {(["stamps", "visits", "points"] as const).map((k) => <option key={k} value={k}>{t(`cardTypes.${k}`)}</option>)}
            </select>
          </Field>
          {!points && <Field label={t("f.stampsRequired")} htmlFor="ed-count"><Input id="ed-count" type="number" min={3} max={20} value={d.stamps_required} onChange={(e) => set("stamps_required", Number(e.target.value))} /></Field>}
          {points && <Field label={t("f.pointsPerUnit")} htmlFor="ed-ppu"><Input id="ed-ppu" type="number" min={0.1} step={0.1} max={1000} value={d.points_per_unit} onChange={(e) => set("points_per_unit", Number(e.target.value))} /></Field>}
          {points && <Field label={t("f.rewardCost")} htmlFor="ed-cost"><Input id="ed-cost" type="number" min={1} value={d.reward_cost} onChange={(e) => set("reward_cost", Number(e.target.value))} /></Field>}
          <Field label={t("f.reward")} htmlFor="ed-reward"><Input id="ed-reward" value={d.reward_title} maxLength={80} onChange={(e) => set("reward_title", e.target.value)} dir="auto" /></Field>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(["background", "foreground", "label", "accent"] as const).map((k) => (
            <label key={k} className="flex items-center gap-3 rounded-xl border border-border-strong p-2.5">
              <span className="relative size-8 shrink-0 overflow-hidden rounded-lg ring-1 ring-black/10" style={{ background: d.palette[k] }}>
                <input type="color" value={d.palette[k]} onChange={(e) => colour(k, e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" aria-label={t(`colours.${k}`)} />
              </span>
              <span className="min-w-0"><span className="block text-xs text-fg-muted">{t(`colours.${k}`)}</span><span className="font-mono text-xs uppercase" dir="ltr">{d.palette[k]}</span></span>
            </label>
          ))}
        </div>
        {lowContrast && <p className="flex items-center gap-2 text-sm text-warning-700"><AlertTriangle className="size-4" />{t("contrastWarn")}</p>}

        {!points ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t("f.stampStyle")} htmlFor="ed-stamp">
              <select id="ed-stamp" className={select} value={d.stamp.style} onChange={(e) => set("stamp", { ...d.stamp, style: e.target.value as SetupDesign["stamp"]["style"] })}>
                {(["logo", "icon", "custom"] as const).map((k) => <option key={k} value={k}>{t(`stampStyles.${k}`)}</option>)}
              </select>
            </Field>
            {d.stamp.style === "icon" && (
              <Field label={t("f.icon")} htmlFor="ed-icon">
                <select id="ed-icon" className={select} dir="ltr" value={d.stamp.icon} onChange={(e) => set("stamp", { ...d.stamp, icon: e.target.value })}>
                  {Object.keys(STAMP_ICON_SVG).map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              </Field>
            )}
            <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={d.glow} onChange={(e) => set("glow", e.target.checked)} />{t("f.glow")}</label>
          </div>
        ) : (
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.hero_strip} onChange={(e) => set("hero_strip", e.target.checked)} />{t("f.hero")}</label>
        )}
        <p className="text-xs text-fg-subtle">{t("imagesNote")}</p>

        <div className="space-y-4">
          <p className="text-xs text-fg-muted">{String(t.raw("tokensHint"))}</p>
          {(["birthday", "winback", "review", "proximity"] as const).map((k) => (
            <Field key={k} label={t(`messages.${k}`)} htmlFor={`ed-m-${k}`} hint={`${d.messages[k].length}/${k === "proximity" ? 120 : 300}`}>
              <Textarea id={`ed-m-${k}`} value={d.messages[k]} maxLength={k === "proximity" ? 120 : 300} onChange={(e) => message(k, e.target.value)} className="min-h-16" dir="auto" />
            </Field>
          ))}
          <Field label={t("f.winbackDays")} htmlFor="ed-wb" className="max-w-48"><Input id="ed-wb" type="number" min={7} max={365} value={d.winback_days} onChange={(e) => set("winback_days", Number(e.target.value))} /></Field>
          <Field label={t("f.followup")} hint={t("followupHint", { token: JOIN_LINK_TOKEN })} htmlFor="ed-followup"><Textarea id="ed-followup" value={d.followup_dm} maxLength={880} onChange={(e) => set("followup_dm", e.target.value)} className="min-h-28" dir="auto" /></Field>
          <Field label={t("f.testNotification")} htmlFor="ed-test"><Textarea id="ed-test" value={d.test_notification} maxLength={300} onChange={(e) => set("test_notification", e.target.value)} className="min-h-16" dir="auto" /></Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t("f.lat")} htmlFor="ed-lat"><Input id="ed-lat" name="lat" dir="ltr" defaultValue={location?.lat ?? ""} placeholder="36.8065" /></Field>
          <Field label={t("f.lng")} htmlFor="ed-lng"><Input id="ed-lng" name="lng" dir="ltr" defaultValue={location?.lng ?? ""} placeholder="10.1815" /></Field>
          <Field label={t("f.radius")} htmlFor="ed-radius"><Input id="ed-radius" name="radius_m" type="number" min={20} max={1000} defaultValue={location?.radius_m ?? 100} /></Field>
        </div>
        {!location && <p className="flex items-center gap-2 text-sm text-warning-700"><AlertTriangle className="size-4" />{t("locationUnknown")}</p>}
        <Field label={t("reviewUrl")} hint={t("reviewUrlHint")} htmlFor="ed-review"><Input id="ed-review" name="review_url" dir="ltr" maxLength={500} defaultValue={reviewUrl} /></Field>

        {needsProgramChoice && (
          <Field label={t("f.program")} hint={t("programHint")} htmlFor="ed-program">
            <select id="ed-program" name="program_id" className={select} defaultValue="new">
              {programs.map((p) => <option key={p.id} value={p.id} disabled={p.type !== d.card_type}>{t("programExisting", { name: p.name, type: t(`cardTypes.${p.type}` as "cardTypes.stamps") })}</option>)}
              <option value="new">{t("programNew")}</option>
            </select>
          </Field>
        )}
        {hasClients && (
          <label className="flex items-start gap-2 rounded-xl border border-danger-500/40 bg-danger-50/50 p-3 text-sm dark:bg-danger-500/5" data-testid="setup-force">
            <input type="checkbox" name="force" className="mt-1" />
            <span>{t("forceConfirm")}</span>
          </label>
        )}
        <div className="flex justify-end"><SubmitButton data-testid="setup-apply"><Check />{applied ? t("applyAgain") : t("apply")}</SubmitButton></div>
      </div>

      <div className="sticky top-6 space-y-3">
        <WalletCard merchantName={merchantName} programName={d.program_name} type={d.card_type} stampsRequired={d.stamps_required} balance={points ? 120 : Math.min(3, d.stamps_required)}
          rewardTitle={d.reward_title} backgroundColor={d.palette.background} foregroundColor={d.palette.foreground} labelColor={d.palette.label} accentColor={d.palette.accent}
          logoUrl={assets.logoUrl} stripUrl={points && assets.stripUrl && (d.hero_strip || !assets.stripUrl.includes("/hero-")) ? assets.stripUrl : null}
          stampIcon={d.stamp.icon} stampImageUrl={d.stamp.style === "icon" ? null : assets.stampUrl} glow={d.glow} />
        <p className="text-xs text-fg-subtle">{t("previewNote")}</p>
      </div>
    </ActionForm>
  );
}

/** The test notification on the merchant's own card: sent by itself while the concierge is on; by hand here otherwise, or again after a failure. */
export function TestPushButton({ runId, again }: { runId: string; again: boolean }) {
  const t = useTranslations("admin.igSales.setup");
  const [state, setState] = useState<{ ok?: boolean; error?: string; message?: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-2" data-testid="setup-test-push">
      <FormAlert>{state?.error ? `${err(t, state.error)}${state.message ? ` (${state.message})` : ""}` : null}</FormAlert>
      <FormAlert tone="success">{state?.ok ? t("pushSentNow") : null}</FormAlert>
      <div className="flex justify-end">
        <Button type="button" variant="secondary" size="sm" disabled={pending} onClick={() => { if (confirm(t("confirmPush"))) start(async () => setState(await testPush(runId))); }}>
          <Send />{again ? t("pushAgain") : t("pushNow")}
        </Button>
      </div>
    </div>
  );
}
