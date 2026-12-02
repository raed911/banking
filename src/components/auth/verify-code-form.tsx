"use client";
import { useActionState, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { MailCheck } from "lucide-react";
import { toast } from "sonner";
import { ActionForm } from "@/components/forms/action-form";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Input } from "@/components/ui/input";
import { resendSignupCode, verifySignupCode } from "@/features/auth/actions";

/** Enter the 6-digit code received by email (valid 10 minutes), or ask for a new one. */
export function VerifyCodeForm({ email, next }: { email: string; next?: string }) {
  const t = useTranslations("auth");
  const [state, action] = useActionState(verifySignupCode, null);
  const [code, setCode] = useState("");
  const [pending, start] = useTransition();
  return (
    <div className="animate-fade-up text-center" data-testid="verify-code">
      <div className="mx-auto mb-6 grid size-16 place-items-center rounded-2xl bg-ink-900 text-lime-300 shadow-lg"><MailCheck className="size-7" /></div>
      <h1 className="text-2xl font-semibold tracking-[-0.03em]">{t("codeTitle")}</h1>
      <p className="mt-3 text-fg-muted">{t("codeBody", { email })}</p>
      <ActionForm action={action} className="mt-6 space-y-4 text-start">
        <FormAlert>{state?.error ? t(`errors.${state.error}` as "errors.generic") : null}</FormAlert>
        <input type="hidden" name="email" value={email} />
        <input type="hidden" name="next" value={next ?? ""} />
        <Input name="code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" autoFocus required
          pattern="\d{6}" aria-label={t("codeLabel")} placeholder="••••••" dir="ltr" className="h-16 text-center font-mono text-3xl tracking-[0.5em]" />
        <SubmitButton size="lg" className="w-full" disabled={code.length !== 6}>{t("codeSubmit")}</SubmitButton>
      </ActionForm>
      <p className="mt-6 text-sm text-fg-muted">{t("codeNotReceived")}{" "}
        <button type="button" disabled={pending} className="font-semibold text-fg underline-offset-4 hover:underline disabled:opacity-50"
          onClick={() => start(async () => { const r = await resendSignupCode(email); if (r.ok) toast.success(t("codeResent")); else toast.error(t(`errors.${r.error}` as "errors.generic")); })}>{t("codeResend")}</button>
      </p>
    </div>
  );
}
