import { describe, expect, it } from "vitest";
import { addDays, localDay, localTime, localToUtc, validHours } from "./time";

describe("appointment time helpers", () => {
  it("converts Tunis local time to UTC and back", () => {
    const d = localToUtc("2026-12-05", "10:30", "Africa/Tunis");
    expect(d.toISOString()).toBe("2026-12-05T09:30:00.000Z");
    expect(localDay(d, "Africa/Tunis")).toBe("2026-12-05");
    expect(localTime(d, "Africa/Tunis")).toBe("10:30");
  });
  it("handles DST zones", () => {
    expect(localToUtc("2026-07-01", "10:00", "Europe/Paris").toISOString()).toBe("2026-07-01T08:00:00.000Z");
    expect(localToUtc("2026-01-15", "10:00", "Europe/Paris").toISOString()).toBe("2026-01-15T09:00:00.000Z");
  });
  it("adds days across months", () => { expect(addDays("2026-11-30", 2)).toBe("2026-12-02"); });
  it("validates opening hours", () => {
    const ok = { 0: [], 1: [["09:00", "13:00"], ["14:00", "19:00"]], 2: [], 3: [], 4: [], 5: [], 6: [["10:00", "24:00"]] };
    expect(validHours(ok)).toBe(true);
    expect(validHours({ ...ok, 1: [["14:00", "19:00"], ["09:00", "13:00"]] })).toBe(false); // unordered
    expect(validHours({ ...ok, 2: [["19:00", "09:00"]] })).toBe(false);
    expect(validHours({ ...ok, 2: [["9:00", "12:00"]] })).toBe(false);
    expect(validHours({ ...ok, 7: [] })).toBe(false);
  });
});
