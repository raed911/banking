"use client";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Unplug } from "lucide-react";
import { FacebookIcon, InstagramIcon } from "@/components/icons/social";
import { toast } from "sonner";
import { ActionForm } from "@/components/forms/action-form";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { connectPage, disconnectChannel, markConversationRead, pickablePages, replyToConversation, saveAssistantSettings, setConversationStatus } from "@/features/assistant/actions";

const err = (t: ReturnType<typeof useTranslations>, e?: string) => (e && t.has(`errors.${e}`) ? t(`errors.${e}` as "errors.generic") : t("errors.generic"));

export function PagePicker() {
  const t = useTranslations("assistant");
  const [pages, setPages] = useState<{ id: string; name: string; instagram: string | null }[] | null | undefined>(undefined);
  const [pending, start] = useTransition();
  useEffect(() => { pickablePages().then(setPages); }, []);
  if (pages === undefined) return <p className="text-sm text-fg-muted">{t("loadingPages")}</p>;
  if (!pages?.length) return <FormAlert>{t("noPages")}</FormAlert>;
  return (
    <ul className="divide-y divide-border rounded-xl border border-border" data-testid="page-picker">
      {pages.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
          <FacebookIcon className="size-4 text-[#1877F2]" />
          <span className="min-w-0 flex-1"><span className="font-medium">{p.name}</span>{p.instagram && <span className="ms-2 text-fg-muted"><InstagramIcon className="me-1 inline size-3.5" />{p.instagram.startsWith("@") ? p.instagram : `@${p.instagram}`}</span>}</span>
          <Button size="sm" disabled={pending} onClick={() => start(async () => { const r = await connectPage(p.id); if (r.ok) { toast.success(t("connected")); window.history.replaceState(null, "", "/dashboard/assistant"); } else toast.error(err(t, r.error)); })}>{t("choose")}</Button>
        </li>
      ))}
    </ul>
  );
}

export function DisconnectButton({ id }: { id: string }) {
  const t = useTranslations("assistant");
  const [pending, start] = useTransition();
  return <Button size="sm" variant="ghost" disabled={pending} onClick={() => confirm(t("disconnectConfirm")) && start(() => disconnectChannel(id))}><Unplug className="size-4" />{t("disconnect")}</Button>;
}

export function AssistantSettingsForm({ s }: { s: { enabled: boolean; booking_enabled: boolean; business_info: string; tone: string } }) {
  const t = useTranslations("assistant");
  const [state, action] = useActionState(saveAssistantSettings, null);
  return (
    <ActionForm action={action} className="space-y-5" data-testid="assistant-settings">
      <FormAlert>{state?.error ? err(t, state.error) : null}</FormAlert>
      <FormAlert tone="success">{state?.ok ? t("saved") : null}</FormAlert>
      <label className="flex items-start justify-between gap-4 rounded-xl border border-border p-4">
        <span><span className="block font-medium">{t("enabled")}</span><span className="text-sm text-fg-muted">{t("enabledHint")}</span></span>
        <Switch name="enabled" defaultChecked={s.enabled} aria-label={t("enabled")} />
      </label>
      <Field label={t("info")} htmlFor="as-info" hint={t("infoHint")}>
        <Textarea id="as-info" name="business_info" rows={12} maxLength={8000} defaultValue={s.business_info} placeholder={t("infoPlaceholder")} />
      </Field>
      <Field label={t("tone")} htmlFor="as-tone" hint={t("toneHint")}><Input id="as-tone" name="tone" maxLength={500} defaultValue={s.tone} placeholder={t("tonePlaceholder")} /></Field>
      <label className="flex items-start justify-between gap-4 rounded-xl border border-border p-4">
        <span><span className="block font-medium">{t("booking")}</span><span className="text-sm text-fg-muted">{t("bookingHint")}</span></span>
        <Switch name="booking_enabled" defaultChecked={s.booking_enabled} aria-label={t("booking")} />
      </label>
      <div className="flex justify-end"><SubmitButton>{t("save")}</SubmitButton></div>
    </ActionForm>
  );
}

export function ConversationControls({ id, status }: { id: string; status: "bot" | "human" | "closed" }) {
  const t = useTranslations("assistant");
  const [pending, start] = useTransition();
  useEffect(() => { markConversationRead(id).catch(() => undefined); }, [id]);
  const set = (s: "bot" | "human" | "closed") => start(() => setConversationStatus(id, s));
  return (
    <div className="flex flex-wrap gap-2">
      {status !== "bot" && <Button size="sm" variant="secondary" disabled={pending} onClick={() => set("bot")}>{t("giveToBot")}</Button>}
      {status === "bot" && <Button size="sm" variant="secondary" disabled={pending} onClick={() => set("human")}>{t("takeOver")}</Button>}
      {status !== "closed" && <Button size="sm" variant="ghost" disabled={pending} onClick={() => set("closed")}>{t("close")}</Button>}
    </div>
  );
}

export function ReplyForm({ id, windowOpen }: { id: string; windowOpen: boolean }) {
  const t = useTranslations("assistant");
  const [text, setText] = useState("");
  const [state, action] = useActionState(async (p: Awaited<ReturnType<typeof replyToConversation>>, fd: FormData) => { const r = await replyToConversation(id, p, fd); if (r?.ok) setText(""); return r; }, null);
  if (!windowOpen) return <FormAlert>{t("windowClosed")}</FormAlert>;
  return (
    <ActionForm action={action} className="space-y-2">
      <FormAlert>{state?.error ? err(t, state.error) : null}</FormAlert>
      <div className="flex gap-2">
        <Textarea name="text" rows={2} maxLength={1900} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("replyPlaceholder")} className="flex-1" required />
        <SubmitButton className="self-end">{t("send")}</SubmitButton>
      </div>
      <p className="text-xs text-fg-muted">{t("replyHint")}</p>
    </ActionForm>
  );
}
