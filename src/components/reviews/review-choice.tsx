"use client";
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, MessageCircle, Star } from "lucide-react";
import { ActionForm } from "@/components/forms/action-form";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { submitFeedback } from "@/features/reviews/public";
import { cn } from "@/lib/utils";

/**
 * The customer chooses freely between a public Google review and a private message to the business.
 * Both options are always shown with the same weight (no filtering by satisfaction, no reward).
 */
export function ReviewChoice({ name, googleHref, token, merchant, askContact }: { name: string; googleHref: string | null; token?: string; merchant?: string; askContact: boolean }) {
  const t = useTranslations("public.review");
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [state, action] = useActionState(submitFeedback, null);
  const option = "flex min-h-28 flex-col items-center justify-center gap-2 rounded-2xl border border-border bg-surface p-4 text-center transition hover:border-border-strong";

  if (state?.ok) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-6 text-center" data-testid="feedback-sent">
        <CheckCircle2 className="mx-auto size-10 text-success-600" />
        <p className="mt-3 font-semibold">{t("sent", { name })}</p>
        {googleHref && <a href={googleHref} className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-fg-muted underline" data-testid="review-google-after"><Star className="size-4" />{t("alsoGoogle")}</a>}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className={cn("grid gap-3", googleHref && "sm:grid-cols-2")}>
        {googleHref && (
          <a href={googleHref} className={option} data-testid="review-google">
            <Star className="size-7 fill-amber-400 text-amber-400" />
            <span className="font-semibold">{t("google")}</span>
            <span className="text-xs text-fg-muted">{t("googleHint")}</span>
          </a>
        )}
        <button type="button" onClick={() => setOpen(true)} aria-expanded={open} className={cn(option, open && "border-fg")} data-testid="review-private">
          <MessageCircle className="size-7 text-fg" />
          <span className="font-semibold">{t("private", { name })}</span>
          <span className="text-xs text-fg-muted">{t("privateHint")}</span>
        </button>
      </div>

      {open && (
        <ActionForm action={action} className="space-y-4 rounded-2xl border border-border bg-surface p-4" data-testid="feedback-form">
          {token && <input type="hidden" name="token" value={token} />}
          {merchant && <input type="hidden" name="merchant" value={merchant} />}
          {rating > 0 && <input type="hidden" name="rating" value={rating} />}
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">{t("rating")}</legend>
            <div className="flex gap-1" dir="ltr">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" onClick={() => setRating(rating === n ? 0 : n)} aria-label={t("stars", { count: n })} aria-pressed={rating >= n} className="p-1">
                  <Star className={cn("size-7", rating >= n ? "fill-amber-400 text-amber-400" : "text-ink-300")} />
                </button>
              ))}
            </div>
          </fieldset>
          <Field label={t("message")} htmlFor="fb-message">
            <Textarea id="fb-message" name="message" required maxLength={1000} rows={4} placeholder={t("messagePlaceholder")} />
          </Field>
          {askContact && (
            <Field label={t("contact")} htmlFor="fb-contact" hint={t("contactHint")}>
              <Input id="fb-contact" name="contact" maxLength={120} autoComplete="tel" />
            </Field>
          )}
          {state?.error && <FormAlert>{t.has(`errors.${state.error}`) ? t(`errors.${state.error}` as "errors.generic") : t("errors.generic")}</FormAlert>}
          <SubmitButton className="w-full">{t("send")}</SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}
