import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/wallet/google", () => ({ addObjectMessage: vi.fn() }));
vi.mock("@/lib/wallet/google-sync", () => ({ googleCredsFor: vi.fn() }));
vi.mock("@/lib/wallet/apple-sync", () => ({ notifyApplePasses: vi.fn() }));
const { appointmentLine } = await import("./notify");

describe("appointment wallet lines", () => {
  const a = { starts_at: "2026-12-06T09:00:00.000Z", merchant_note: "Prévoyez 2h" };
  it("formats in the merchant's time zone and language", () => {
    expect(appointmentLine("confirmed", a, "Africa/Tunis", "fr")).toMatch(/^✅ Rendez-vous confirmé : .*10:00 — Prévoyez 2h$/);
    expect(appointmentLine("reminder_hour", a, "Africa/Tunis", "en")).toBe("⏰ Reminder: today at 10:00");
    expect(appointmentLine("reminder_day", a, "Africa/Tunis", "ar")).toContain("غدًا");
  });
  it("only appends the merchant message to confirmations and refusals", () => {
    expect(appointmentLine("reminder_day", a, "Africa/Tunis", "fr")).not.toContain("Prévoyez");
    expect(appointmentLine("declined", a, "Africa/Tunis", "fr")).toContain("Prévoyez 2h");
  });
});
