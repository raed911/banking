/** Date periods shared by the overview and accounting: day, week (Monday → Sunday), month, or a custom range. */
export type Period = "day" | "week" | "month" | "custom";
export type ResolvedPeriod = { period: Period; anchor: string; from: string; to: string; prev: string; next: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const utc = (d: string) => { const [y, m, dd] = d.split("-").map(Number) as [number, number, number]; return Date.UTC(y, m - 1, dd); };
export const addDaysIso = (d: string, n: number) => iso(utc(d) + n * 86400000);
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / 86400000);
export const MAX_RANGE_DAYS = 366;

export function periodRange(period: Exclude<Period, "custom">, anchor: string) {
  if (period === "day") return { from: anchor, to: anchor };
  const t = utc(anchor);
  if (period === "week") { const monday = t - ((new Date(t).getUTCDay() + 6) % 7) * 86400000; return { from: iso(monday), to: iso(monday + 6 * 86400000) }; }
  const [y, m] = anchor.split("-").map(Number) as [number, number];
  return { from: iso(Date.UTC(y, m - 1, 1)), to: iso(Date.UTC(y, m, 0)) };
}

/** Reads ?p=&d=&from=&to= (and the legacy ?m=YYYY-MM / ?days=N) into a concrete range plus prev/next query strings. */
export function resolvePeriod(sp: { p?: string; d?: string; from?: string; to?: string; m?: string; days?: string }, today: string, fallback: Exclude<Period, "custom"> = "month"): ResolvedPeriod {
  if (sp.p === "custom" && DAY.test(sp.from ?? "") && DAY.test(sp.to ?? "")) {
    let from = sp.from!, to = sp.to!;
    if (from > to) [from, to] = [to, from];
    if (daysBetween(from, to) >= MAX_RANGE_DAYS) from = addDaysIso(to, -(MAX_RANGE_DAYS - 1));
    const len = daysBetween(from, to) + 1;
    return { period: "custom", anchor: to, from, to,
      prev: `p=custom&from=${addDaysIso(from, -len)}&to=${addDaysIso(to, -len)}`, next: `p=custom&from=${addDaysIso(from, len)}&to=${addDaysIso(to, len)}` };
  }
  if (!sp.p && sp.days && ["7", "30", "90"].includes(sp.days)) {
    const from = addDaysIso(today, -(Number(sp.days) - 1));
    return resolvePeriod({ p: "custom", from, to: today }, today);
  }
  const period: Exclude<Period, "custom"> = sp.p === "day" || sp.p === "week" || sp.p === "month" ? sp.p : sp.m ? "month" : fallback;
  const anchor = DAY.test(sp.d ?? "") ? sp.d! : /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.m ?? "") ? `${sp.m}-01` : today;
  const { from, to } = periodRange(period, anchor);
  const shift = (n: number) => period === "day" ? addDaysIso(anchor, n) : period === "week" ? addDaysIso(anchor, 7 * n)
    : (() => { const [y, m] = anchor.split("-").map(Number) as [number, number]; return iso(Date.UTC(y, m - 1 + n, 1)); })();
  return { period, anchor, from, to, prev: `p=${period}&d=${shift(-1)}`, next: `p=${period}&d=${shift(1)}` };
}
