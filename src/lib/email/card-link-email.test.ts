import { describe, expect, it } from "vitest";
import { renderCardLinkEmail } from "./card-link-email";

const base = { locale: "fr", merchantName: "Salon <Amel>", programName: "Fidélité", firstName: "Amel", logoUrl: null, color: "#5A2D2A", url: "https://vayrocard.company/c/tok" };

describe("card link e-mail", () => {
  it("gives the card link and how to add it to the Wallet", () => {
    const e = renderCardLinkEmail(base);
    expect(e.subject).toBe("Votre carte de fidélité Salon <Amel>");
    expect(e.text).toContain("Voici votre carte, Amel !");
    expect(e.text).toContain("Ajouter à Apple Wallet");
    expect(e.text).toContain("https://vayrocard.company/c/tok");
    expect(e.html).toContain("Salon &lt;Amel&gt;"); // escaped
    expect(e.html).not.toContain("Salon <Amel>");
  });
  it("works without a first name and in Arabic / English", () => {
    expect(renderCardLinkEmail({ ...base, firstName: null }).text).toContain("Voici votre carte !");
    expect(renderCardLinkEmail({ ...base, locale: "ar" }).text).toContain("هذه بطاقتك يا Amel!");
    expect(renderCardLinkEmail({ ...base, locale: "en" }).subject).toBe("Your Salon <Amel> loyalty card");
  });
});
