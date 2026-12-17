import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "../../../tests/stubs/fake-db";

let db: ReturnType<typeof fakeDb>;
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db.client }));

const TOKEN = "Abc_def-123456789012345678";
beforeEach(() => {
  db = fakeDb({
    account_setup_runs: [{ id: "r1", merchant_id: "m1", status: "applied", applied: { program_id: "p1" }, applied_at: "2026-12-17T10:00:00Z", owner_token: TOKEN, owner_card_id: null, owner_enrolled_at: null }],
    loyalty_cards: [
      { id: "c1", merchant_id: "m1", program_id: "p1" },
      { id: "c2", merchant_id: "m1", program_id: "p1" },
      { id: "c3", merchant_id: "m2", program_id: "p9" },
    ],
    audit_logs: [],
  });
});

describe("the owner's own card", () => {
  it("is the card enrolled through the run's owner link, and only the first one", async () => {
    const { markOwnerCard } = await import("./owner");
    expect(await markOwnerCard(TOKEN, "c1")).toBe(true);
    expect(db.tables.account_setup_runs![0]).toMatchObject({ owner_card_id: "c1" });
    expect(db.tables.account_setup_runs![0]!.owner_enrolled_at).toBeTruthy();
    expect(db.tables.audit_logs).toEqual([expect.objectContaining({ action: "account_setup.owner_card", entity_id: "r1" })]);
    // the link opened again (a second phone, a forwarded message): the owner's card stays the first one
    expect(await markOwnerCard(TOKEN, "c2")).toBe(false);
    expect(db.tables.account_setup_runs![0]).toMatchObject({ owner_card_id: "c1" });
  });

  it("ignores a wrong token, a card of another business and a run not applied yet", async () => {
    const { markOwnerCard } = await import("./owner");
    expect(await markOwnerCard("short", "c1")).toBe(false);
    expect(await markOwnerCard("Zzz_def-123456789012345678", "c1")).toBe(false);
    expect(await markOwnerCard(TOKEN, "c3")).toBe(false);
    expect(await markOwnerCard(TOKEN, "missing")).toBe(false);
    db.tables.account_setup_runs![0]!.applied_at = null;
    expect(await markOwnerCard(TOKEN, "c1")).toBe(false);
    expect(db.tables.account_setup_runs![0]).toMatchObject({ owner_card_id: null });
    expect(db.tables.audit_logs).toEqual([]);
  });
});
