import { describe, expect, it } from "vitest";
import { followUpRows, whatsappNumber, type FollowUpDelivery } from "./automation-followup";

const cust = (id: string, last_visit_at: string | null, phone: string | null = "22 333 444") => ({ id, first_name: id.toUpperCase(), last_name: null, phone, last_visit_at });
const d = (c: FollowUpDelivery["customer"], type: string, sent: string, status = "sent"): FollowUpDelivery => ({ status, sent_at: status === "sent" ? sent : null, created_at: sent, customer: c, campaign: { segment: { type } } });

describe("followUpRows", () => {
  it("marks a customer as back only when the visit is after the message", () => {
    const rows = followUpRows([
      d(cust("a", "2026-12-20T10:00:00Z"), "birthday", "2026-12-22T09:00:00Z"),
      d(cust("b", "2026-12-23T10:00:00Z"), "birthday", "2026-12-22T09:00:00Z"),
      d(cust("c", null), "winback", "2026-12-21T09:00:00Z"),
    ]);
    expect(rows.map((r) => [r.customerId, r.cameBackAt])).toEqual([["a", null], ["c", null], ["b", "2026-12-23T10:00:00Z"]]);
  });
  it("keeps the latest message per customer and kind, and ignores other campaigns", () => {
    const a = cust("a", null);
    const rows = followUpRows([d(a, "winback", "2026-11-01T09:00:00Z"), d(a, "winback", "2026-12-01T09:00:00Z"), d(a, "birthday", "2026-12-05T09:00:00Z"), d(a, "review", "2026-12-06T09:00:00Z"), d(null, "birthday", "2026-12-06T09:00:00Z")]);
    expect(rows.map((r) => [r.kind, r.sentAt])).toEqual([["birthday", "2026-12-05T09:00:00Z"], ["winback", "2026-12-01T09:00:00Z"]]);
  });
  it("says when the message did not go out", () => {
    const [r] = followUpRows([d(cust("a", null), "birthday", "2026-12-05T09:00:00Z", "failed")]);
    expect(r?.delivered).toBe(false);
    expect(r?.sentAt).toBe("2026-12-05T09:00:00Z");
  });
});

describe("whatsappNumber", () => {
  it("normalises Tunisian and international numbers", () => {
    expect(whatsappNumber("22 333 444")).toBe("21622333444");
    expect(whatsappNumber("+216 22 333 444")).toBe("21622333444");
    expect(whatsappNumber("0033 6 12 34 56 78")).toBe("33612345678");
    expect(whatsappNumber("123")).toBeNull();
    expect(whatsappNumber(null)).toBeNull();
  });
});
