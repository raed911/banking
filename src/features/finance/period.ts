export type Period = "day" | "week" | "month";

/** Inclusive date range ("YYYY-MM-DD") of the day / week (Monday → Sunday) / month containing `anchor`. */
export function periodRange(period: Period, anchor: string) {
  const [y, m, d] = anchor.split("-").map(Number) as [number, number, number];
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  if (period === "day") return { from: anchor, to: anchor };
  if (period === "week") {
    const t = Date.UTC(y, m - 1, d);
    const monday = t - ((new Date(t).getUTCDay() + 6) % 7) * 86400000;
    return { from: iso(monday), to: iso(monday + 6 * 86400000) };
  }
  return { from: iso(Date.UTC(y, m - 1, 1)), to: iso(Date.UTC(y, m, 0)) };
}
