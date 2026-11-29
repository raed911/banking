"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CalendarPlus, X } from "lucide-react";
import { cancelMyAppointment } from "@/features/appointments/actions";
import { cn } from "@/lib/utils";

type Appt = { id: string; status: "pending" | "confirmed"; starts_at: string; note: string | null; merchant_note: string | null; cancellable: boolean };

/** Upcoming appointments on the customer card page, with cancel and "book" buttons. */
export function MyAppointments({ token, tz, items, bookUrl }: { token: string; tz: string; items: Appt[]; bookUrl: string | null }) {
  const t = useTranslations("book.mine");
  const format = useFormatter();
  const [list, setList] = useState(items);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!list.length && !bookUrl) return null;
  return (
    <section className="mt-6 rounded-3xl border border-border bg-surface p-5" data-testid="my-appointments">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">{t("title")}</h2>
        {bookUrl && <Link href={bookUrl} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-ink-900 px-3 text-xs font-medium text-white"><CalendarPlus className="size-4" />{t("book")}</Link>}
      </div>
      {error && <p className="mt-3 rounded-xl bg-danger-50 p-3 text-sm text-danger-700">{error}</p>}
      {list.length === 0 ? <p className="mt-2 text-sm text-fg-muted">{t("none")}</p> : (
        <ul className="mt-3 space-y-2">
          {list.map((a) => (
            <li key={a.id} className="flex items-start gap-3 rounded-2xl bg-surface-muted p-3">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{format.dateTime(new Date(a.starts_at), { timeZone: tz, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</div>
                <div className={cn("mt-0.5 text-xs font-medium", a.status === "confirmed" ? "text-success-700" : "text-warning-700")}>{t(`status.${a.status}`)}</div>
                {a.note && <div className="mt-1 truncate text-xs text-fg-muted">{a.note}</div>}
                {a.merchant_note && <div className="mt-1 text-xs text-fg">💬 {a.merchant_note}</div>}
              </div>
              {a.cancellable && (
                <button type="button" disabled={pending} aria-label={t("cancel")} title={t("cancel")} className="grid size-9 shrink-0 place-items-center rounded-xl border border-border-strong text-fg-muted"
                  onClick={() => { if (!confirm(t("cancelConfirm"))) return; start(async () => {
                    const r = await cancelMyAppointment(token, a.id);
                    if (r.ok) { setList((l) => l.filter((x) => x.id !== a.id)); setError(null); } else setError(t.has(`errors.${r.error}`) ? t(`errors.${r.error}` as "errors.generic") : t("errors.generic"));
                  }); }}>
                  <X className="size-4" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
