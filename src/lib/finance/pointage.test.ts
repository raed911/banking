import { describe, expect, it } from "vitest";
import { pointage, type Shift } from "./pointage";

const day = (d: string, h: number): Shift => ({ work_date: d, clock_in: `${d}T08:00:00Z`, clock_out: new Date(Date.parse(`${d}T08:00:00Z`) + h * 3600000).toISOString() });
const base = { salaryMillimes: 900_000, dailyHours: 8, restWeekday: 0, month: "2026-11", startDate: "2026-01-01", endDate: null, upTo: "2026-11-30" };

describe("pointage", () => {
  it("gives the hourly rate from the monthly salary", () => {
    const r = pointage({ ...base, shifts: [] });
    expect(r.dailyMillimes).toBe(30_000); // 900 TND over 30 days
    expect(r.hourlyMillimes).toBe(3_750);
  });
  it("pays the full salary when every working day is worked in full, rest days included", () => {
    const shifts: Shift[] = [];
    for (let d = 1; d <= 30; d++) { const s = `2026-11-${String(d).padStart(2, "0")}`; if (new Date(`${s}T12:00:00Z`).getUTCDay() !== 0) shifts.push(day(s, 8)); }
    const r = pointage({ ...base, shifts });
    expect(r.restDays).toBe(5); // five Sundays in November 2026
    expect(r.earnedMillimes).toBe(900_000);
  });
  it("pays worked hours only, plus the rest days", () => {
    const r = pointage({ ...base, shifts: [day("2026-11-02", 8), day("2026-11-03", 4)] });
    expect(r.minutes).toBe(720);
    expect(r.workMillimes).toBe(45_000);
    expect(r.restMillimes).toBe(150_000);
  });
  it("counts only up to today, ignores open shifts and days outside the contract", () => {
    const open: Shift = { work_date: "2026-11-04", clock_in: "2026-11-04T08:00:00Z", clock_out: null };
    const r = pointage({ ...base, startDate: "2026-11-02", upTo: "2026-11-08", shifts: [day("2026-11-01", 8), day("2026-11-03", 8), open, day("2026-11-20", 8)] });
    expect(r.restDays).toBe(1); // Sunday 8 only: Sunday 1 is before the start
    expect(r.minutes).toBe(480);
    expect(r.daysPresent).toBe(1);
  });
  it("has no rest pay without a rest day", () => {
    expect(pointage({ ...base, restWeekday: null, shifts: [] }).earnedMillimes).toBe(0);
  });
});
