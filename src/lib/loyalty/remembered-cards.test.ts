import { describe, expect, it } from "vitest";
import { addRememberedCard, parseRememberedCards, REMEMBERED_CARDS_MAX, sameCustomer, serializeRememberedCards } from "./remembered-cards";

const tok = (i: number) => `tok${String(i).padStart(2, "0")}_abcdefghijklmnopqrstuvw`.slice(0, 32);

describe("remembered cards cookie", () => {
  it("parses only well-formed tokens, without duplicates", () => {
    expect(parseRememberedCards(undefined)).toEqual([]);
    expect(parseRememberedCards("")).toEqual([]);
    expect(parseRememberedCards(`${tok(1)}.bad token.${tok(2)}.${tok(1)}.x`)).toEqual([tok(1), tok(2)]);
    expect(parseRememberedCards("a'b;c.<script>")).toEqual([]);
  });
  it("caps what it reads", () => {
    const many = Array.from({ length: 30 }, (_, i) => tok(i)).join(".");
    expect(parseRememberedCards(many)).toHaveLength(REMEMBERED_CARDS_MAX);
  });
  it("adds the newest first, moves an existing one to the front and caps the list", () => {
    expect(addRememberedCard([], tok(1))).toEqual([tok(1)]);
    expect(addRememberedCard([tok(1), tok(2)], tok(2))).toEqual([tok(2), tok(1)]);
    const full = Array.from({ length: REMEMBERED_CARDS_MAX }, (_, i) => tok(i));
    const next = addRememberedCard(full, tok(99));
    expect(next).toHaveLength(REMEMBERED_CARDS_MAX);
    expect(next[0]).toBe(tok(99));
    expect(next).not.toContain(tok(REMEMBERED_CARDS_MAX - 1));
  });
  it("ignores a malformed token", () => {
    expect(addRememberedCard([tok(1)], "no good")).toEqual([tok(1)]);
  });
  it("round-trips through the cookie value", () => {
    const list = [tok(3), tok(4)];
    expect(parseRememberedCards(serializeRememberedCards(list))).toEqual(list);
  });
});

describe("sameCustomer", () => {
  const c = { phone: "+21620123456", email: "Amel@Mail.tn" };
  it("matches on phone or email (case-insensitive email)", () => {
    expect(sameCustomer(c, "+21620123456", null)).toBe(true);
    expect(sameCustomer(c, null, "amel@mail.tn")).toBe(true);
    expect(sameCustomer(c, "+21699999999", "amel@mail.tn")).toBe(true);
  });
  it("never matches on empty or different values", () => {
    expect(sameCustomer(c, null, null)).toBe(false);
    expect(sameCustomer(c, "+21699999999", "other@mail.tn")).toBe(false);
    expect(sameCustomer({ phone: null, email: null }, "+21620123456", "amel@mail.tn")).toBe(false);
  });
});
