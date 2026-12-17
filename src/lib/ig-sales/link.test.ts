import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "../../../tests/stubs/fake-db";

let db: ReturnType<typeof fakeDb>;
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db.client }));

beforeEach(() => {
  db = fakeDb({
    ig_sales_threads: [
      { id: "t1", signup_code: "abcd2345ef", merchant_id: null, merchant_linked_at: null },
      { id: "t2", signup_code: "zzzz9999", merchant_id: "m-old", merchant_linked_at: "2026-12-01T00:00:00Z" },
    ],
    audit_logs: [],
  });
});

describe("linking a new business to its conversation", () => {
  it("only by the conversation's own sign-up code", async () => {
    const { linkThreadToMerchant } = await import("./link");
    expect(await linkThreadToMerchant(" ABCD2345EF ", "m1")).toBe(true);
    expect(db.tables.ig_sales_threads![0]).toMatchObject({ merchant_id: "m1" });
    expect(db.tables.ig_sales_threads![0]!.merchant_linked_at).toBeTruthy();
    expect(db.tables.audit_logs).toEqual([expect.objectContaining({ action: "ig_sales.merchant_linked", entity_id: "t1", merchant_id: "m1" })]);
  });

  it("the first business keeps the conversation", async () => {
    const { linkThreadToMerchant } = await import("./link");
    expect(await linkThreadToMerchant("zzzz9999", "m2")).toBe(false);
    expect(db.tables.ig_sales_threads![1]).toMatchObject({ merchant_id: "m-old" });
    expect(await linkThreadToMerchant("abcd2345ef", "m1")).toBe(true);
    expect(await linkThreadToMerchant("abcd2345ef", "m3")).toBe(false);
    expect(db.tables.ig_sales_threads![0]).toMatchObject({ merchant_id: "m1" });
    expect(db.tables.audit_logs).toHaveLength(1);
  });

  it("does nothing without a valid code (never by a name or a guess)", async () => {
    const { linkThreadToMerchant } = await import("./link");
    for (const code of [undefined, null, "", "bad code!", "x", 12345678]) expect(await linkThreadToMerchant(code, "m1")).toBe(false);
    // not even a query for a value that cannot be a code
    expect(db.log).toEqual([]);
    expect(await linkThreadToMerchant("unknown12", "m1")).toBe(false);
    expect(db.tables.ig_sales_threads!.every((t) => t.merchant_id !== "m1")).toBe(true);
    expect(db.tables.audit_logs).toEqual([]);
  });
});
