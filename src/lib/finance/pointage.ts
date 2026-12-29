/** Pay by attendance. Hourly rate = monthly salary ÷ days of the month ÷ hours per day; the weekly rest day is paid as one full day. */
export type Shift = { work_date: string; clock_in: string; clock_out: string | null };
export type PointageInput = {
  salaryMillimes: number; dailyHours: number; restWeekday: number | null;
  /** YYYY-MM */ month: string; startDate: string; endDate: string | null;
  /** last day counted (today for the running month) */ upTo: string; shifts: Shift[];
};
export type PointageResult = { hourlyMillimes: number; dailyMillimes: number; minutes: number; daysPresent: number; restDays: number; workMillimes: number; restMillimes: number; earnedMillimes: number };

const iso = (d: Date) => d.toISOString().slice(0, 10);
export function monthDays(month: string) { const [y, m] = month.split("-").map(Number) as [number, number]; return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
export const shiftMinutes = (s: Shift) => (s.clock_out ? Math.max(0, Math.round((Date.parse(s.clock_out) - Date.parse(s.clock_in)) / 60000)) : 0);

export function pointage(i: PointageInput): PointageResult {
  const days = monthDays(i.month);
  const daily = i.salaryMillimes / days;
  const hourly = daily / i.dailyHours;
  const first = `${i.month}-01`, last = `${i.month}-${String(days).padStart(2, "0")}`;
  const from = i.startDate > first ? i.startDate : first;
  let to = i.endDate && i.endDate < last ? i.endDate : last;
  if (i.upTo < to) to = i.upTo;
  let restDays = 0;
  if (i.restWeekday != null) for (let d = new Date(`${from}T12:00:00Z`); iso(d) <= to; d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() === i.restWeekday) restDays++;
  const mine = i.shifts.filter((s) => s.clock_out && s.work_date >= from && s.work_date <= to);
  const minutes = mine.reduce((n, s) => n + shiftMinutes(s), 0);
  const workMillimes = Math.round((minutes / 60) * hourly), restMillimes = Math.round(restDays * daily);
  return { hourlyMillimes: Math.round(hourly), dailyMillimes: Math.round(daily), minutes, daysPresent: new Set(mine.map((s) => s.work_date)).size, restDays, workMillimes, restMillimes, earnedMillimes: workMillimes + restMillimes };
}
