"use client";
import { SocialButtons } from "@/components/auth/social-buttons";
import type { SocialProvider } from "@/lib/auth/providers";
import { ActionForm } from "@/components/forms/action-form";
import Link from "next/link";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Mail } from "lucide-react";
import { signIn } from "@/features/auth/actions";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/forms/password-input";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormAlert } from "@/components/forms/form-alert";
import { VerifyCodeForm } from "@/components/auth/verify-code-form";

export function LoginForm({ next, initialError, providers = [] }: { next?: string; initialError?: string; providers?: SocialProvider[] }) {
  const t = useTranslations("auth");
  const [state, action] = useActionState(signIn, null);
  const error = state?.error ?? initialError;
  // account not confirmed yet: a fresh code was just sent → confirm here, then continue
  if (state?.data?.verify) return <VerifyCodeForm email={String(state.data.email)} next={next} />;
  return (
    <div className="animate-fade-up">
      <h1 className="text-3xl font-semibold tracking-[-0.03em]">{t("loginTitle")}</h1>
      <p className="mt-2 text-fg-muted">{t("loginSubtitle")}</p>
      <SocialButtons providers={providers} next={next} />
      <ActionForm action={action} className={providers.length ? "mt-5 space-y-4" : "mt-8 space-y-4"}>
        <input type="hidden" name="next" value={next ?? ""} />
        <FormAlert>{error ? t(`errors.${error}` as "errors.generic") : null}</FormAlert>
        <Field label={t("email")} htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required leading={<Mail />} placeholder="vous@commerce.tn" />
        </Field>
        <Field label={t("password")} htmlFor="password">
          <PasswordInput id="password" name="password" autoComplete="current-password" required />
        </Field>
        <div className="flex justify-end">
          <Link href="/forgot-password" className="text-sm font-medium text-fg-muted transition hover:text-fg">{t("forgot")}</Link>
        </div>
        <SubmitButton size="lg" className="w-full">{t("signIn")}</SubmitButton>
      </ActionForm>
      <p className="mt-8 text-center text-sm text-fg-muted">
        {t("noAccount")} <Link href="/register" className="font-semibold text-fg underline-offset-4 hover:underline">{t("createOne")}</Link>
      </p>
    </div>
  );
}
