import { describe, expect, it } from "vitest";
import { commentSystemPrompt, salesFacts, salesSystemPrompt, transcript } from "./prompt";

const facts = salesFacts({
  prices: [
    { period: "monthly", interval_months: 1, amount_millimes: 99000, label: "Simple", badge: null },
    { period: "annual", interval_months: 12, amount_millimes: 999000, label: "Annuel", badge: "2 mois offerts" },
  ],
  trialDays: 14,
  assistantPrices: [{ months: 1, amount_millimes: 89000 }],
  siteUrl: "https://vayrocard.company",
});
const prompt = salesSystemPrompt(facts);

const COMPETITORS = ["stampme", "stamp me", "fidme", "loopy", "boomerang", "passkit", "pass2u", "loyverse", "square", "fivestars", "belly", "yotpo", "smile.io", "stamped", "zakeke", "kangaroo", "loyalzoo", "pointy"];

describe("facts", () => {
  it("never contain forbidden words", () => {
    expect(facts).not.toMatch(/حريف|حرفاء|كارطة/);
    // NFC only on the counter plaque line: la carte itself has none
    for (const line of facts.split("\n").filter((l) => /nfc/i.test(l))) expect(line).toMatch(/plaque/i);
    for (const c of COMPETITORS) expect(facts.toLowerCase()).not.toContain(c);
  });
  it("quote only the real prices and trial", () => {
    expect(facts).toContain("99 DT per month");
    expect(facts).toContain("999 DT per year (2 mois offerts)");
    expect(facts).toContain("14 days");
    expect(facts).toContain("https://vayrocard.company/register");
    expect(facts).toContain("89 DT for 1 month");
  });
  it("offer the plaque from 3 months only, and shops of any country", () => {
    expect(facts).toMatch(/plaque offered free with the 3-month, 6-month and yearly subscriptions \(not with the monthly one\)/);
    expect(facts).toMatch(/any country/);
  });
  it("say there is no price when none is loaded", () => {
    expect(salesFacts({ prices: [], trialDays: 14, assistantPrices: [], siteUrl: "https://x" })).toMatch(/do not quote any price/);
  });
});

describe("system prompt", () => {
  it("names no competitor and keeps the facts", () => {
    for (const c of COMPETITORS) expect(prompt.toLowerCase()).not.toContain(c);
    expect(prompt).toContain(facts);
  });
  it("only mentions the forbidden words to forbid them", () => {
    for (const line of prompt.split("\n").filter((l) => /حريف|كارطة/.test(l))) expect(line).toMatch(/never/i);
    for (const line of prompt.split("\n").filter((l) => /nfc/i.test(l))) expect(line).toMatch(/no NFC|plaque/i);
  });
  it("asks for the JSON output with handoff", () => {
    expect(prompt).toContain('"handoff"');
    expect(prompt).toMatch(/Never ask for passwords/);
    expect(prompt).toMatch(/Never claim to be Raed/);
  });
});

describe("transcript", () => {
  it("labels customer vs us, oldest first", () => {
    const s = transcript([
      { id: "1", text: "salam", fromId: "5", fromUs: false, at: "2026-12-17T10:00:00.000Z" },
      { id: "2", text: "Ahla", fromId: "9", fromUs: true, at: "2026-12-17T10:01:00.000Z" },
    ]);
    expect(s.indexOf("CUSTOMER: salam")).toBeLessThan(s.indexOf("VAYRO (us): Ahla"));
  });
});

describe("comment prompt", () => {
  it("treats both reel keywords as interest", () => {
    const p = commentSystemPrompt("FACTS");
    expect(p).toContain('"Vayro"');
    expect(p).toContain('"tampon"');
  });
});
