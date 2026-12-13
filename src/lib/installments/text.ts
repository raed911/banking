type L = "fr" | "ar" | "en";
const lang = (l: string | null | undefined): L => (l === "ar" || l === "en" ? l : "fr");
const LOCALE: Record<L, string> = { fr: "fr-FR", ar: "ar-TN", en: "en-GB" };

export type InstallmentInfo = { seq: number; count: number; title: string; amount_millimes: number; due_date: string };

export function amountText(millimes: number) {
  const v = millimes / 1000;
  return `${v.toLocaleString("fr-FR", { minimumFractionDigits: millimes % 1000 ? 3 : 0, maximumFractionDigits: 3 })} TND`;
}

export function dueDateText(date: string, locale: string | null | undefined) {
  return new Intl.DateTimeFormat(LOCALE[lang(locale)], { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${date}T12:00:00Z`));
}

const T = {
  upcoming: { fr: "Prochaine tranche ({n}) : {amount} · {date}", ar: "القسط القادم ({n}): {amount} · {date}", en: "Next instalment ({n}): {amount} · {date}" },
  days: { fr: "⏰ Rappel {title} : tranche {n} de {amount} à payer dans {d} jours ({date})", ar: "⏰ تذكير {title}: القسط {n} بقيمة {amount} بعد {d} أيام ({date})", en: "⏰ Reminder {title}: instalment {n} of {amount} due in {d} days ({date})" },
  tomorrow: { fr: "⏰ Rappel {title} : tranche {n} de {amount} à payer demain ({date})", ar: "⏰ تذكير {title}: القسط {n} بقيمة {amount} غدًا ({date})", en: "⏰ Reminder {title}: instalment {n} of {amount} due tomorrow ({date})" },
  today: { fr: "💳 {title} : tranche {n} de {amount} à payer aujourd'hui", ar: "💳 {title}: القسط {n} بقيمة {amount} مستحق اليوم", en: "💳 {title}: instalment {n} of {amount} due today" },
  late: { fr: "⚠️ {title} : tranche {n} de {amount} en retard (échéance {date})", ar: "⚠️ {title}: القسط {n} بقيمة {amount} متأخر (موعده {date})", en: "⚠️ {title}: instalment {n} of {amount} overdue (due {date})" },
} satisfies Record<string, Record<L, string>>;

/** days: days left when the reminder was sent (null = no reminder yet), negative = overdue. */
export function installmentLine(i: InstallmentInfo, days: number | null, locale: string | null | undefined) {
  const l = lang(locale);
  const key = days == null ? "upcoming" : days < 0 ? "late" : days === 0 ? "today" : days === 1 ? "tomorrow" : "days";
  return T[key][l].replace("{title}", i.title).replace("{n}", `${i.seq}/${i.count}`).replace("{amount}", amountText(i.amount_millimes))
    .replace("{date}", dueDateText(i.due_date, l)).replace("{d}", String(days));
}

/** Splits a total into n monthly instalments (the remainder goes on the first one); dates keep the day of month, clamped to month end. */
export function splitPlan(totalMillimes: number, count: number, firstDue: string) {
  const base = Math.floor(totalMillimes / count / 1000) * 1000;
  const first = totalMillimes - base * (count - 1);
  const [y, m, d] = firstDue.split("-").map(Number) as [number, number, number];
  return Array.from({ length: count }, (_, k) => {
    const last = new Date(Date.UTC(y, m - 1 + k + 1, 0)).getUTCDate();
    const dt = new Date(Date.UTC(y, m - 1 + k, Math.min(d, last)));
    return { seq: k + 1, due_date: dt.toISOString().slice(0, 10), amount_millimes: k === 0 ? first : base };
  });
}
