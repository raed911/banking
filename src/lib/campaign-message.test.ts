import { describe, expect, it } from "vitest";
import { renderMessage, reviewPageUrl } from "./campaign-message";

describe("renderMessage", () => {
  it("fills first name, business and the review link", () => {
    const avis = reviewPageUrl("https://vayrocard.company", "tok123");
    expect(avis).toBe("https://vayrocard.company/c/tok123/avis");
    expect(renderMessage("Merci {prenom} ! Avis pour {commerce} : {avis}", { prenom: "Amel", commerce: "Café Zen", avis }))
      .toBe("Merci Amel ! Avis pour Café Zen : https://vayrocard.company/c/tok123/avis");
  });
  it("leaves no placeholder when there is no card link", () => {
    expect(renderMessage("Bonjour {prenom} {avis}", { prenom: "Sami", commerce: "X" })).toBe("Bonjour Sami ");
  });
});
