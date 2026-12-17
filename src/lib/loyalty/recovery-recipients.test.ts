import { describe, expect, it } from "vitest";
import { recoveryRecipients } from "./recovery-recipients";

const P = "prog-1";

describe("recoveryRecipients", () => {
  it("returns the stored email and the card of this program", () => {
    expect(recoveryRecipients([{ id: "c1", email: "amel@mail.tn", cards: [{ id: "k0", program_id: "other", status: "active" }, { id: "k1", program_id: P, status: "active" }] }], P))
      .toEqual([{ customerId: "c1", cardId: "k1", email: "amel@mail.tn" }]);
  });
  it("skips customers without email, without a card of this program, deleted, or with an archived card", () => {
    expect(recoveryRecipients([
      { id: "a", email: null, cards: [{ id: "k", program_id: P, status: "active" }] },
      { id: "b", email: "b@mail.tn", cards: [{ id: "k", program_id: "other", status: "active" }] },
      { id: "c", email: "c@mail.tn", deleted_at: "2026-01-01", cards: [{ id: "k", program_id: P, status: "active" }] },
      { id: "d", email: "d@mail.tn", cards: [{ id: "k", program_id: P, status: "archived" }] },
      { id: "e", email: "e@mail.tn", cards: null },
    ], P)).toEqual([]);
  });
  it("sends once per customer and per address (phone and email can match the same person)", () => {
    const c = { id: "c1", email: "Amel@mail.tn", cards: [{ id: "k1", program_id: P, status: "blocked" }] };
    const twin = { id: "c2", email: "amel@MAIL.tn", cards: [{ id: "k2", program_id: P, status: "active" }] };
    expect(recoveryRecipients([c, c, twin], P)).toEqual([{ customerId: "c1", cardId: "k1", email: "Amel@mail.tn" }]);
  });
});
