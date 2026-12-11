import { describe, expect, it } from "vitest";
import { renderMessage, reviewPageUrl, withCouponLink } from "./campaign-message";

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

describe("withCouponLink", () => {
  it("adds the personal coupon link on its own line, in the merchant's language", () => {
    const url = "https://vayrocard.company/k/tok456";
    expect(withCouponLink("🎂 Joyeux anniversaire Sami !", url, "fr")).toBe("🎂 Joyeux anniversaire Sami !\n🎟️ Votre coupon\u00a0: https://vayrocard.company/k/tok456");
    expect(withCouponLink("Happy birthday!", url, "en")).toBe("Happy birthday!\n🎟️ Your coupon: https://vayrocard.company/k/tok456");
    expect(withCouponLink("عيد ميلاد سعيد", url, "ar")).toBe("عيد ميلاد سعيد\n🎟️ كوبونك: https://vayrocard.company/k/tok456");
  });
  it("leaves the text alone when the campaign has no coupon", () => {
    expect(withCouponLink("Bonjour", null, "fr")).toBe("Bonjour");
  });
});
