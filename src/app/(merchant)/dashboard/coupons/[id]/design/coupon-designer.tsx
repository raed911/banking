"use client";
import { useActionState, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, ImagePlus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ActionForm } from "@/components/forms/action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormAlert } from "@/components/forms/form-alert";
import { CouponTicket } from "@/components/loyalty/coupon-ticket";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { saveCouponDesign } from "@/features/coupons/actions";
import { contrastRatio } from "@/features/programs/schemas";
import { presetsFor } from "@/lib/design-presets";
import { partnerThemeVars } from "@/lib/brand/palette";
import { useBrand } from "@/components/brand/brand-context";
import { createClient } from "@/lib/supabase/client";
import { BRAND_BUCKET, publicAssetUrl } from "@/lib/storage";
import type { CouponDesign } from "@/lib/wallet/coupon-pass";
import { cn } from "@/lib/utils";

const COLOR_FIELDS = [["background_color", "background"], ["foreground_color", "foreground"], ["label_color", "label"], ["accent_color", "accent"]] as const;

export function CouponDesigner({ couponId, merchantId, code, name, headline, own, inherited, canEdit }: {
  couponId: string; merchantId: string; code: string; name: string; headline: string; own: CouponDesign | null; inherited: CouponDesign; canEdit: boolean;
}) {
  const t = useTranslations("coupons");
  const td = useTranslations("programs.design");
  const brand = useBrand();
  const [state, action] = useActionState(saveCouponDesign.bind(null, couponId, false), null);
  const [resetState, resetAction] = useActionState(saveCouponDesign.bind(null, couponId, true), null);
  const [d, setD] = useState<CouponDesign>(own ?? inherited);
  const [resetting, startReset] = useTransition();
  const [uploading, setUploading] = useState<"logo" | "strip" | null>(null);
  const logoRef = useRef<HTMLInputElement>(null);
  const stripRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof CouponDesign>(k: K, v: CouponDesign[K]) => setD((p) => ({ ...p, [k]: v }));
  const lowContrast = contrastRatio(d.background_color, d.foreground_color) < 4.5;

  async function upload(kind: "logo" | "strip", file: File | undefined) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024 || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) return toast.error(td("uploadError"));
    setUploading(kind);
    const path = `${merchantId}/coupons/${couponId}/${kind}-${crypto.randomUUID()}.${file.type.split("/")[1]}`;
    const { error } = await createClient().storage.from(BRAND_BUCKET).upload(path, file, { cacheControl: "31536000", upsert: false, contentType: file.type });
    setUploading(null);
    if (error) return toast.error(td("uploadError"));
    set(kind === "logo" ? "logo_path" : "strip_path", path);
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
      <ActionForm action={action} className="space-y-6">
        {Object.entries(d).map(([k, v]) => <input key={k} type="hidden" name={k} value={v ?? ""} />)}
        <FormAlert>{state?.error || resetState?.error ? t("errors.generic") : null}</FormAlert>
        <FormAlert tone="success">{state?.ok || resetState?.ok ? t("saved") : null}</FormAlert>
        {!own && <p className="rounded-2xl bg-surface-sunken p-4 text-sm text-fg-muted">{t("inherits")}</p>}
        <Card>
          <CardHeader><div><CardTitle>{td("presets")}</CardTitle><CardDescription>{t("designDesc")}</CardDescription></div></CardHeader>
          <CardContent className="space-y-6">
            <div className="flex flex-wrap gap-2">
              {presetsFor(brand, partnerThemeVars).map((p) => (
                <button type="button" key={p.name} disabled={!canEdit} onClick={() => setD((s) => ({ ...s, background_color: p.c[0], foreground_color: p.c[1], label_color: p.c[2], accent_color: p.c[3] }))}
                  className="flex items-center gap-2 rounded-full border border-border-strong py-1 pe-3 ps-1 text-sm font-medium transition hover:border-ink-400">
                  <span className="relative size-6 overflow-hidden rounded-full ring-1 ring-black/10" style={{ background: p.c[0] }}><span className="absolute bottom-0 end-0 size-3 rounded-tl-full" style={{ background: p.c[3] }} /></span>
                  {p.name}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {COLOR_FIELDS.map(([key, label]) => (
                <label key={key} className="flex items-center gap-3 rounded-xl border border-border-strong p-2.5 transition focus-within:ring-4 focus-within:ring-[var(--ring)]">
                  <span className="relative size-8 shrink-0 overflow-hidden rounded-lg ring-1 ring-black/10" style={{ background: d[key] }}>
                    <input type="color" disabled={!canEdit} value={d[key]} onChange={(e) => set(key, e.target.value.toUpperCase())} className="absolute inset-0 size-full cursor-pointer opacity-0" aria-label={td(label)} />
                  </span>
                  <span className="min-w-0"><span className="block text-xs text-fg-muted">{td(label)}</span><span className="font-mono text-xs uppercase">{d[key]}</span></span>
                </label>
              ))}
            </div>
            {lowContrast && <p className="flex items-center gap-2 text-sm text-warning-700"><AlertTriangle className="size-4" />{td("contrastWarn")}</p>}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-6">
            <Field label={t("nameLabel")} htmlFor="coupon_logo_text"><Input id="coupon_logo_text" maxLength={40} disabled={!canEdit} value={d.logo_text} onChange={(e) => set("logo_text", e.target.value)} /></Field>
            {([["logo", "logo_path", logoRef, td("logo"), td("logoHint")], ["strip", "strip_path", stripRef, t("photo"), t("photoHint")]] as const).map(([kind, key, ref, title, hint]) => (
              <div key={kind} className="flex flex-wrap items-center gap-4">
                <div className={cn("grid shrink-0 place-items-center overflow-hidden rounded-xl border border-dashed border-border-strong bg-surface-muted", kind === "logo" ? "size-16" : "h-16 w-40")}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- public storage preview */}
                  {d[key] ? <img src={publicAssetUrl(d[key])!} alt="" className="size-full object-cover" /> : <ImagePlus className="size-5 text-fg-subtle" />}
                </div>
                <div className="min-w-0 flex-1"><div className="text-sm font-medium">{title}</div><div className="text-xs text-fg-muted">{hint}</div></div>
                {canEdit && (
                  <div className="flex gap-2">
                    <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label={title} onChange={(e) => upload(kind, e.target.files?.[0])} />
                    <button type="button" onClick={() => ref.current?.click()} disabled={!!uploading} className="h-9 rounded-lg border border-border-strong px-3 text-sm font-medium transition hover:bg-surface-muted disabled:opacity-50">
                      {uploading === kind ? td("uploading") : d[key] ? td("replace") : td("upload")}
                    </button>
                    {d[key] && <button type="button" onClick={() => set(key, null)} className="grid size-9 place-items-center rounded-lg text-fg-muted transition hover:bg-danger-50 hover:text-danger-500" aria-label={td("remove")}><Trash2 className="size-4" /></button>}
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
        {canEdit && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            {own ? <Button type="button" variant="ghost" title={t("resetHint")} disabled={resetting} onClick={() => startReset(() => resetAction(new FormData()))}><RotateCcw />{t("reset")}</Button> : <span />}
            <SubmitButton size="lg">{t("save")}</SubmitButton>
          </div>
        )}
      </ActionForm>

      <div className="lg:sticky lg:top-8">
        <div className="text-xs font-medium uppercase tracking-[0.14em] text-fg-subtle">{td("preview")}</div>
        <div className="bg-grid-ink mt-3 rounded-3xl border border-border bg-gradient-to-b from-surface-muted to-surface p-6 sm:p-8">
          <CouponTicket merchantName={d.logo_text} logoUrl={publicAssetUrl(d.logo_path)} code={code} codeLabel="Coupon" headline={headline} subtitle={t("sampleSubtitle")} badge={t("sampleNew")}
            offerLabel={t("name")} offer={name} clientLabel="Client" client={t("sampleClient")} validLabel={t("endsAt")} valid="31/12"
            background={d.background_color} foreground={d.foreground_color} label={d.label_color} accent={d.accent_color} stripUrl={publicAssetUrl(d.strip_path)}
            bottom={<div className="mx-auto grid size-36 place-items-center rounded-2xl bg-white"><div className="size-24 bg-[repeating-conic-gradient(#101828_0_25%,#fff_0_50%)] bg-[length:12px_12px]" /></div>} />
        </div>
      </div>
    </div>
  );
}
