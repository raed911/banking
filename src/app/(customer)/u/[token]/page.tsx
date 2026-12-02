import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { MailX } from "lucide-react";
import { peekUnsubscribe, unsubscribeByToken } from "@/lib/email/unsubscribe-action";

export const metadata = { robots: { index: false } };

export default async function UnsubscribePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ done?: string }> }) {
  const { token } = await params;
  const t = await getTranslations("public.unsubscribe");
  const state = await peekUnsubscribe(token);
  if (!state) notFound();
  async function confirm() {
    "use server";
    await unsubscribeByToken(token);
    const { redirect } = await import("next/navigation");
    redirect(`/u/${token}?done=1`);
  }
  const done = state.done || (await searchParams).done === "1";
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-items-center px-4">
      <div className="w-full rounded-3xl border border-border bg-surface p-8 text-center shadow-sm">
        <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-surface-sunken"><MailX className="size-6" /></span>
        <h1 className="mt-4 text-xl font-semibold">{done ? t("doneTitle") : t("title")}</h1>
        <p className="mt-2 text-sm text-fg-muted">{done ? t("doneBody", { name: state.merchantName }) : t("body", { name: state.merchantName })}</p>
        {!done && (
          <form action={confirm} className="mt-6">
            <button type="submit" className="h-12 w-full rounded-2xl bg-ink-900 font-semibold text-white">{t("confirm")}</button>
          </form>
        )}
      </div>
    </main>
  );
}
