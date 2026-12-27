"use client";
import Link from "next/link";
import { ActionForm } from "@/components/forms/action-form";
import { useActionState, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { saveDesign } from "@/features/programs/actions";
import { contrastRatio } from "@/features/programs/schemas";
import { StampIcon, WalletCard } from "@/components/loyalty/wallet-card";
import { STAMP_ICON_GROUPS, type StampIconGroup } from "@/lib/wallet/stamp-icons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormAlert } from "@/components/forms/form-alert";
import { createClient } from "@/lib/supabase/client";
import { BRAND_BUCKET, publicAssetUrl } from "@/lib/storage";
import { cn } from "@/lib/utils";
import { presetsFor } from "@/lib/design-presets";
import { partnerThemeVars } from "@/lib/brand/palette";
import { useBrand } from "@/components/brand/brand-context";
import { Switch } from "@/components/ui/switch";

type Design = { progress_style?: string | null; progress_colors?: unknown; background_color: string; foreground_color: string; label_color: string; accent_color: string; stamp_icon: string; logo_text: string | null; logo_path: string | null; strip_path: string | null; stamp_image_path: string | null; background_glow: boolean };

const COLOR_FIELDS = [["background_color", "background"], ["foreground_color", "foreground"], ["label_color", "label"], ["accent_color", "accent"]] as const;

export function CardDesigner({ programId, merchantId, merchantName, program, design, canEdit, milestones = [] }: {
  programId: string; merchantId: string; merchantName: string; canEdit: boolean; milestones?: number[];
  program: { name: string; type: "stamps" | "points" | "visits"; stamps_required: number | null; reward_title: string | null };
  design: Design | null;
}) {
  const t = useTranslations("programs.design");
  const tf = useTranslations("programs");
  const brand = useBrand();
  const [state, action] = useActionState(saveDesign.bind(null, programId), null);
  const [d, setD] = useState<Design>(design ? { ...design, stamp_image_path: design.stamp_image_path ?? null, background_glow: !!design.background_glow } : { background_color: "#101828", foreground_color: "#FFFFFF", label_color: "#C6F36B", accent_color: "#C6F36B", stamp_icon: "coffee", logo_text: merchantName, logo_path: null, strip_path: null, stamp_image_path: null, background_glow: false });
  const [uploading, setUploading] = useState<"logo" | "strip" | "stamp" | null>(null);
  const logoRef = useRef<HTMLInputElement>(null);
  const stripRef = useRef<HTMLInputElement>(null);
  const stampRef = useRef<HTMLInputElement>(null);
  const [group, setGroup] = useState<StampIconGroup>(() => (Object.keys(STAMP_ICON_GROUPS) as StampIconGroup[]).find((g) => (STAMP_ICON_GROUPS[g] as readonly string[]).includes(design?.stamp_icon ?? "coffee")) ?? "favorites");
  const set = <K extends keyof Design>(k: K, v: Design[K]) => setD((p) => ({ ...p, [k]: v }));
  const lowContrast = contrastRatio(d.background_color, d.foreground_color) < 4.5;

  async function upload(kind: "logo" | "strip" | "stamp", file: File | undefined) {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024 || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) return toast.error(t("uploadError"));
    setUploading(kind);
    const ext = file.type.split("/")[1];
    const path = `${merchantId}/${programId}/${kind}-${crypto.randomUUID()}.${ext}`;
    const { error } = await createClient().storage.from(BRAND_BUCKET).upload(path, file, { cacheControl: "31536000", upsert: false, contentType: file.type });
    setUploading(null);
    if (error) return toast.error(t("uploadError"));
    set(kind === "logo" ? "logo_path" : kind === "stamp" ? "stamp_image_path" : "strip_path", path);
  }

  return (
    <ActionForm action={action} className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
      {Object.entries(d).map(([k, v]) => <input key={k} type="hidden" name={k} value={typeof v === "boolean" ? String(v) : typeof v === "string" || typeof v === "number" ? v : ""} />)}
      <div className="min-w-0 space-y-6">
        <FormAlert>{state?.error ? tf(`errors.${state.error}` as "errors.generic") : null}</FormAlert>
        <FormAlert tone="success">{state?.ok ? tf("form.saved") : null}</FormAlert>
        <Card>
          <CardHeader><div><CardTitle>{t("presets")}</CardTitle><CardDescription>{t("desc")}</CardDescription></div></CardHeader>
          <CardContent className="space-y-6">
            <div className="flex flex-wrap gap-2">
              {presetsFor(brand, partnerThemeVars).map((p) => (
                <button type="button" key={p.name} disabled={!canEdit} onClick={() => setD((s) => ({ ...s, background_color: p.c[0], foreground_color: p.c[1], label_color: p.c[2], accent_color: p.c[3] }))}
                  className="group flex items-center gap-2 rounded-full border border-border-strong py-1 pe-3 ps-1 text-sm font-medium transition hover:border-ink-400">
                  <span className="relative size-6 overflow-hidden rounded-full ring-1 ring-black/10" style={{ background: p.c[0] }}><span className="absolute bottom-0 end-0 size-3 rounded-tl-full" style={{ background: p.c[3] }} /></span>
                  {p.name}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {COLOR_FIELDS.map(([key, label]) => (
                <label key={key} className="flex items-center gap-3 rounded-xl border border-border-strong p-2.5 transition focus-within:ring-4 focus-within:ring-[var(--ring)]">
                  <span className="relative size-8 shrink-0 overflow-hidden rounded-lg ring-1 ring-black/10" style={{ background: d[key] }}>
                    <input type="color" disabled={!canEdit} value={d[key]} onChange={(e) => set(key, e.target.value.toUpperCase())} className="absolute inset-0 size-full cursor-pointer opacity-0" aria-label={t(label)} />
                  </span>
                  <span className="min-w-0"><span className="block text-xs text-fg-muted">{t(label)}</span><span className="font-mono text-xs uppercase">{d[key]}</span></span>
                </label>
              ))}
            </div>
            {program.type !== "points" && (
              <label className="flex items-center justify-between gap-4 rounded-xl border border-border-strong p-3">
                <span className="min-w-0"><span className="block text-sm font-medium">{t("glow")}</span><span className="block text-xs text-fg-muted">{t("glowHint")}</span></span>
                <Switch checked={d.background_glow} disabled={!canEdit} onCheckedChange={(v) => set("background_glow", v)} data-testid="glow-switch" />
              </label>
            )}
            {lowContrast && <p className="flex items-center gap-2 text-sm text-warning-700"><AlertTriangle className="size-4" />{t("contrastWarn")}</p>}
          </CardContent>
        </Card>

        {program.type !== "points" && (
          <Card>
            <CardHeader><CardTitle>{t("icon")}</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border-strong p-3">
                <div className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-full border border-dashed border-border-strong bg-white">
                  {d.stamp_image_path ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={publicAssetUrl(d.stamp_image_path)!} alt="" className="size-[80%] object-contain" />
                  ) : <ImagePlus className="size-5 text-fg-subtle" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">{t("stampImage")}</div>
                  <div className="text-xs text-fg-muted">{t("stampImageHint")}</div>
                </div>
                {canEdit && (
                  <div className="flex gap-2">
                    <input ref={stampRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" data-testid="stamp-image-input" onChange={(e) => upload("stamp", e.target.files?.[0])} />
                    <button type="button" onClick={() => stampRef.current?.click()} disabled={!!uploading} className="h-9 rounded-lg border border-border-strong px-3 text-sm font-medium transition hover:bg-surface-muted disabled:opacity-50">
                      {uploading === "stamp" ? t("uploading") : d.stamp_image_path ? t("replace") : t("stampImageUse")}
                    </button>
                    {d.stamp_image_path && <button type="button" onClick={() => set("stamp_image_path", null)} className="grid size-9 place-items-center rounded-lg text-fg-muted transition hover:bg-danger-50 hover:text-danger-500" aria-label={t("remove")}><Trash2 className="size-4" /></button>}
                  </div>
                )}
              </div>
              <div className={cn("space-y-4", d.stamp_image_path && "pointer-events-none opacity-40")} aria-disabled={!!d.stamp_image_path}>
              <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist" aria-label={t("icon")}>
                {(Object.keys(STAMP_ICON_GROUPS) as StampIconGroup[]).map((g) => (
                  <button type="button" key={g} role="tab" aria-selected={group === g} onClick={() => setGroup(g)}
                    className={cn("shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium transition", group === g ? "border-ink-900 bg-ink-900 text-white" : "border-border-strong text-fg-muted hover:border-ink-400")}>
                    {t(`iconGroups.${g}`)}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-5 gap-2 sm:grid-cols-8 lg:grid-cols-10">
                {STAMP_ICON_GROUPS[group].map((key) => (
                  <button type="button" key={key} disabled={!canEdit} onClick={() => set("stamp_icon", key)} aria-pressed={d.stamp_icon === key} aria-label={key}
                    className={cn("grid aspect-square place-items-center rounded-xl border transition", d.stamp_icon === key ? "border-ink-900 bg-ink-900 text-lime-300" : "border-border-strong hover:border-ink-300")}>
                    <StampIcon name={key} className="size-5" />
                  </button>
                ))}
              </div>
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardContent className="space-y-6">
            <Field label={t("headerLabel")} htmlFor="logo_text_input">
              <Input id="logo_text_input" maxLength={40} disabled={!canEdit} value={d.logo_text ?? ""} onChange={(e) => set("logo_text", e.target.value)} />
            </Field>
            {([["logo", "logo_path", logoRef, "logoHint"], ["strip", "strip_path", stripRef, "stripHint"]] as const).map(([kind, key, ref, hint]) => (
              <div key={kind} className="flex flex-wrap items-center gap-4">
                <div className={cn("grid shrink-0 place-items-center overflow-hidden rounded-xl border border-dashed border-border-strong bg-surface-muted", kind === "logo" ? "size-16" : "h-16 w-40")}>
                  {d[key] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={publicAssetUrl(d[key])!} alt="" className="size-full object-cover" />
                  ) : <ImagePlus className="size-5 text-fg-subtle" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">{t(kind === "logo" ? "logo" : "strip")}</div>
                  <div className="text-xs text-fg-muted">{t(hint)}</div>
                </div>
                {canEdit && (
                  <div className="flex gap-2">
                    <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => upload(kind, e.target.files?.[0])} />
                    <button type="button" onClick={() => ref.current?.click()} disabled={!!uploading} className="h-9 rounded-lg border border-border-strong px-3 text-sm font-medium transition hover:bg-surface-muted disabled:opacity-50">
                      {uploading === kind ? t("uploading") : d[key] ? t("replace") : t("upload")}
                    </button>
                    {d[key] && <button type="button" onClick={() => set(key, null)} className="grid size-9 place-items-center rounded-lg text-fg-muted transition hover:bg-danger-50 hover:text-danger-500" aria-label={t("remove")}><Trash2 className="size-4" /></button>}
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
        {canEdit && <div className="flex justify-end"><SubmitButton size="lg">{tf("form.save")}</SubmitButton></div>}
      </div>

      <div className="lg:sticky lg:top-8">
        <div className="flex items-center justify-between gap-3"><div className="text-xs font-medium uppercase tracking-[0.14em] text-fg-subtle">{t("preview")}</div>{canEdit && program.type !== "points" && <Link href={`/dashboard/programs/${programId}/templates`} className="rounded-full bg-ink-900 px-3 py-1.5 text-xs font-semibold text-white">{t("templates")}</Link>}</div>
        <div className="bg-grid-ink mt-3 flex justify-center rounded-3xl border border-border bg-gradient-to-b from-surface-muted to-surface p-6 sm:p-10">
          <WalletCard progress={design?.progress_style ? { style: design.progress_style, colors: design.progress_colors } : null} merchantName={d.logo_text || merchantName} programName={program.name} type={program.type} stampsRequired={program.stamps_required}
            balance={program.type === "points" ? 340 : Math.ceil((program.stamps_required ?? 10) * 0.6)} customerName="Leila B." rewardTitle={program.reward_title}
            backgroundColor={d.background_color} foregroundColor={d.foreground_color} labelColor={d.label_color} accentColor={d.accent_color}
            stampIcon={d.stamp_icon} stampImageUrl={publicAssetUrl(d.stamp_image_path)} glow={d.background_glow} milestones={milestones} logoUrl={publicAssetUrl(d.logo_path)} stripUrl={publicAssetUrl(d.strip_path)} serial="VY7K-29QM" />
        </div>
      </div>
    </ActionForm>
  );
}
