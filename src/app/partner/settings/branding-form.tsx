"use client";
import { useActionState, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ImagePlus } from "lucide-react";
import { toast } from "sonner";
import { ActionForm } from "@/components/forms/action-form";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { partnerLogoUploadUrl, savePartnerBranding } from "@/features/partners/actions";
import { createClient } from "@/lib/supabase/client";
import { publicAssetUrl } from "@/lib/storage";

type P = { name: string; logo_path: string | null; primary_color: string; accent_color: string; support_email: string | null; support_phone: string | null };

export function BrandingForm({ partner }: { partner: P }) {
  const t = useTranslations("partner");
  const [state, action] = useActionState(savePartnerBranding, null);
  const [logo, setLogo] = useState(partner.logo_path ?? "");
  const [primary, setPrimary] = useState(partner.primary_color);
  const [accent, setAccent] = useState(partner.accent_color);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  async function upload(file?: File) {
    if (!file) return;
    const ext = ({ "image/png": "png", "image/jpeg": "jpeg", "image/webp": "webp" } as const)[file.type as "image/png"];
    if (!ext || file.size > 2 * 1024 * 1024) return toast.error(t("errors.upload"));
    setBusy(true);
    const u = await partnerLogoUploadUrl(ext);
    const res = u.ok ? await createClient().storage.from("brand-assets").uploadToSignedUrl(u.path, u.token, file, { contentType: file.type }) : null;
    setBusy(false);
    if (!u.ok || res?.error) return toast.error(t("errors.upload"));
    setLogo(u.path);
  }
  return (
    <ActionForm action={action} className="space-y-5">
      <FormAlert>{state?.error ? t(`errors.${state.error}` as "errors.generic") : null}</FormAlert>
      <FormAlert tone="success">{state?.ok ? t("saved") : null}</FormAlert>
      <input type="hidden" name="logo_path" value={logo} />
      <div className="flex items-center gap-4">
        <div className="grid size-16 place-items-center overflow-hidden rounded-xl border border-dashed border-border-strong bg-surface-muted">
          {/* eslint-disable-next-line @next/next/no-img-element -- public storage preview */}
          {logo ? <img src={publicAssetUrl(logo)!} alt="" className="size-full object-contain" /> : <ImagePlus className="size-5 text-fg-subtle" />}
        </div>
        <div className="flex-1 text-sm font-medium">{t("logo")}</div>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" aria-label={t("logo")} onChange={(e) => upload(e.target.files?.[0])} />
        <button type="button" disabled={busy} onClick={() => fileRef.current?.click()} className="h-9 rounded-lg border border-border-strong px-3 text-sm font-medium disabled:opacity-50">{t("upload")}</button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {([["primary_color", t("primary"), primary, setPrimary], ["accent_color", t("accent"), accent, setAccent]] as const).map(([name, label, v, set]) => (
          <label key={name} className="flex items-center gap-3 rounded-xl border border-border-strong p-2.5">
            <span className="relative size-8 overflow-hidden rounded-lg ring-1 ring-black/10" style={{ background: v }}><input type="color" name={name} value={v} onChange={(e) => set(e.target.value.toUpperCase())} className="absolute inset-0 size-full cursor-pointer opacity-0" aria-label={label} /></span>
            <span><span className="block text-xs text-fg-muted">{label}</span><span className="font-mono text-xs">{v}</span></span>
          </label>
        ))}
      </div>
      <Field label={t("supportEmail")} htmlFor="pb-email"><Input id="pb-email" name="support_email" type="email" defaultValue={partner.support_email ?? ""} dir="ltr" /></Field>
      <Field label={t("supportPhone")} htmlFor="pb-phone"><Input id="pb-phone" name="support_phone" defaultValue={partner.support_phone ?? ""} dir="ltr" /></Field>
      <div className="flex justify-end"><SubmitButton>{t("save")}</SubmitButton></div>
    </ActionForm>
  );
}
