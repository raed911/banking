"use client";
import { ActionForm } from "@/components/forms/action-form";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, KeyRound, Mail } from "lucide-react";
import { toast } from "sonner";
import { requestPasswordReset, resendResetCode, resetPasswordWithCode } from "@/features/auth/actions";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/forms/password-input";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormAlert } from "@/components/forms/form-alert";

export default function ForgotPasswordPage() {
  const t = useTranslations("auth");
  const [state, action] = useActionState(requestPasswordReset, null);
  const sp = useSearchParams();
  // ?step=code&email=… reopens the code step (e.g. after closing the page)
  const linked = sp.get("step") === "code" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sp.get("email") ?? "") ? sp.get("email")! : null;
  if (state?.ok || linked) return <ResetWithCode email={state?.ok ? String(state.data?.email ?? "") : linked!} />;
  return (
    <div className="animate-fade-up">
      <Link href="/login" className="mb-8 inline-flex items-center gap-1.5 text-sm font-medium text-fg-muted hover:text-fg"><ArrowLeft className="size-4 rtl:rotate-180" />{t("backToLogin")}</Link>
      <h1 className="text-3xl font-semibold tracking-[-0.03em]">{t("forgotTitle")}</h1>
      <p className="mt-2 text-fg-muted">{t("forgotSubtitle")}</p>
      <ActionForm action={action} className="mt-8 space-y-4">
        <FormAlert>{state?.error ? t(`errors.${state.error}` as "errors.generic") : null}</FormAlert>
        <Field label={t("email")} htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required leading={<Mail />} />
        </Field>
        <SubmitButton size="lg" className="w-full">{t("sendCode")}</SubmitButton>
      </ActionForm>
    </div>
  );
}

/** Step 2: the 6-digit code from the email + the new password. */
function ResetWithCode({ email }: { email: string }) {
  const t = useTranslations("auth");
  const [state, action] = useActionState(resetPasswordWithCode, null);
  const [code, setCode] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="animate-fade-up" data-testid="reset-code">
      <div className="mb-6 grid size-14 place-items-center rounded-2xl bg-ink-900 text-lime-300 shadow-lg"><KeyRound className="size-6" /></div>
      <h1 className="text-2xl font-semibold tracking-[-0.03em]">{t("resetCodeTitle")}</h1>
      <p className="mt-2 text-fg-muted">{t("resetCodeBody", { email })}</p>
      <ActionForm action={action} className="mt-6 space-y-4">
        <FormAlert>{state?.error ? t(`errors.${state.error}` as "errors.generic") : null}</FormAlert>
        <input type="hidden" name="email" value={email} />
        <Input name="code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" autoFocus required
          pattern="\d{6}" aria-label={t("codeLabel")} placeholder="••••••" dir="ltr" className="h-16 text-center font-mono text-3xl tracking-[0.5em]" />
        <Field label={t("newPassword")} htmlFor="password">
          <PasswordInput id="password" name="password" autoComplete="new-password" required minLength={8} />
        </Field>
        <SubmitButton size="lg" className="w-full" disabled={code.length !== 6}>{t("resetCodeSubmit")}</SubmitButton>
      </ActionForm>
      <p className="mt-6 text-sm text-fg-muted">{t("codeNotReceived")}{" "}
        <button type="button" disabled={pending} className="font-semibold text-fg underline-offset-4 hover:underline disabled:opacity-50"
          onClick={() => start(async () => { const r = await resendResetCode(email); if (r.ok) toast.success(t("codeResent")); else toast.error(t(`errors.${r.error}` as "errors.generic")); })}>{t("codeResend")}</button>
      </p>
    </div>
  );
}
