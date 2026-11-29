"use client";
import Link from "next/link";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CalendarCheck2, Loader2 } from "lucide-react";
import { ActionForm } from "@/components/forms/action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormAlert } from "@/components/forms/form-alert";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { bookAppointment, getSlots } from "@/features/appointments/actions";
import { cn } from "@/lib/utils";

type Day = { day: string; open: boolean };

export function BookingFlow({ code, days, packs, merchant, cardToken, customerName }: { code: string; days: Day[]; packs: string[]; merchant: string; cardToken: string | null; customerName: string | null }) {
  const t = useTranslations("book");
  const format = useFormatter();
  const firstOpen = days.find((d) => d.open)?.day ?? days[0]!.day;
  const [day, setDay] = useState(firstOpen);
  const [slots, setSlots] = useState<string[] | null>(null);
  const [time, setTime] = useState("");
  const [note, setNote] = useState("");
  const [loading, start] = useTransition();
  const [state, action] = useActionState(bookAppointment.bind(null, code), null);

  const load = (d: string) => start(async () => setSlots(await getSlots(code, d)));
  const pickDay = (d: string) => { setDay(d); setTime(""); setSlots(null); load(d); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(firstOpen); }, []);

  const label = (d: string, opts: { weekday?: "long" | "short"; day?: "numeric"; month?: "long" | "short" }) => format.dateTime(new Date(`${d}T12:00:00Z`), { timeZone: "UTC", ...opts });

  if (state?.ok) {
    const card = state.data?.cardToken as string | null;
    return (
      <div className="py-4 text-center" role="status">
        <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-lime-300 text-ink-900"><CalendarCheck2 className="size-7" /></div>
        <h2 className="mt-4 text-lg font-semibold">{t("sentTitle")}</h2>
        <p className="mt-1 text-sm text-fg-muted">{t("sentDesc", { when: `${label(day, { weekday: "long", day: "numeric", month: "long" })} · ${time}`, merchant })}</p>
        {card && <Link href={`/c/${card}`} className="mt-5 inline-flex h-12 items-center justify-center rounded-2xl bg-ink-900 px-6 text-sm font-medium text-white">{t("openCard")}</Link>}
      </div>
    );
  }

  return (
    <ActionForm action={action} className="space-y-5">
      <FormAlert>{state?.error ? (t.has(`errors.${state.error}`) ? t(`errors.${state.error}` as "errors.generic") : t("errors.generic")) : null}</FormAlert>
      <input type="hidden" name="day" value={day} />
      <input type="hidden" name="time" value={time} />
      {cardToken && <input type="hidden" name="card" value={cardToken} />}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />

      <div>
        <div className="mb-2 text-sm font-medium">{t("day")}</div>
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1" role="radiogroup" aria-label={t("day")}>
          {days.map((d) => (
            <button key={d.day} type="button" role="radio" aria-checked={day === d.day} disabled={!d.open} onClick={() => pickDay(d.day)}
              className={cn("flex w-14 shrink-0 flex-col items-center rounded-2xl border py-2 text-xs transition disabled:opacity-35", day === d.day ? "border-ink-900 bg-ink-900 text-white" : "border-border-strong")}>
              <span className="uppercase opacity-70">{label(d.day, { weekday: "short" })}</span>
              <span className="text-lg font-semibold leading-tight">{label(d.day, { day: "numeric" })}</span>
              <span className="opacity-70">{label(d.day, { month: "short" })}</span>
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-2 text-sm font-medium">{t("time")}</div>
        {loading || slots === null ? <div className="flex h-12 items-center justify-center text-fg-muted"><Loader2 className="size-5 animate-spin" /></div>
          : slots.length === 0 ? <p className="rounded-2xl bg-surface-muted p-4 text-center text-sm text-fg-muted">{t("noSlots")}</p>
          : (
            <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={t("time")}>
              {slots.map((s) => (
                <button key={s} type="button" role="radio" aria-checked={time === s} onClick={() => setTime(s)} dir="ltr"
                  className={cn("h-11 rounded-xl border text-sm font-medium tabular transition", time === s ? "border-lime-500 bg-lime-300 text-ink-900" : "border-border-strong")}>{s}</button>
              ))}
            </div>
          )}
      </div>

      <div>
        {packs.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {packs.map((p) => <button key={p} type="button" onClick={() => setNote((n) => (n ? `${n}, ${p}` : p))} className="rounded-full bg-lime-100 px-3 py-1.5 text-xs font-medium text-lime-900">+ {p}</button>)}
          </div>
        )}
        <Field label={t("note")} htmlFor="note"><Textarea id="note" name="note" required minLength={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("notePlaceholder")} className="min-h-24 text-base" /></Field>
      </div>

      {customerName ? <p className="rounded-2xl bg-surface-muted p-3 text-sm">{t("hello", { name: customerName })}</p> : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("firstName")} htmlFor="first_name" error={state?.fieldErrors?.first_name ? t("errors.name_required") : undefined}><Input id="first_name" name="first_name" required autoComplete="given-name" maxLength={60} className="h-12 text-base" /></Field>
            <Field label={t("lastName")} htmlFor="last_name" optional={t("optional")}><Input id="last_name" name="last_name" autoComplete="family-name" maxLength={60} className="h-12 text-base" /></Field>
          </div>
          <Field label={t("phone")} htmlFor="phone" error={state?.fieldErrors?.phone ? t("errors.invalid_phone") : undefined}><Input id="phone" name="phone" type="tel" inputMode="tel" required autoComplete="tel" placeholder="20 123 456" className="h-12 text-base" dir="ltr" /></Field>
        </>
      )}

      <SubmitButton size="xl" variant="accent" className="w-full" disabled={!time || note.trim().length < 2}>{t("submit")}</SubmitButton>
      <p className="text-center text-xs text-fg-subtle">{t("confirmHint", { merchant })}</p>
    </ActionForm>
  );
}
