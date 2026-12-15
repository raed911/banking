import { describe, expect, it } from "vitest";
import { renderGiftEmail } from "./gift-email";

const base = {
  locale: "fr", timezone: "Africa/Tunis", merchantName: "Atelier de Beauté", logoUrl: null, color: "#5A2D2A", cardColor: "#5A2D2A", cardText: "#FFFFFF",
  title: "Soin visage", amount_millimes: 90000, message: "Joyeux anniversaire <3", sender_name: "Sarra", recipient_name: "Leila",
  expires_at: "2027-06-15T22:59:00.000Z", url: "https://vayrocard.company/g/tok",
};

describe("gift card e-mail", () => {
  it("says who offers what, how to activate it and the rules", () => {
    const e = renderGiftEmail(base);
    expect(e.subject).toBe("🎁 Sarra vous offre une carte cadeau Atelier de Beauté");
    expect(e.text).toContain("Une carte cadeau pour vous, Leila !");
    expect(e.text).toContain("Sarra vous offre une carte cadeau chez Atelier de Beauté : Soin visage (90 TND).");
    expect(e.text).toContain("Valable jusqu'au 15 juin 2027.");
    expect(e.text).toContain("Utilisable une seule fois");
    expect(e.text).toContain("Recevoir ma carte cadeau : https://vayrocard.company/g/tok");
    expect(e.html).toContain("Joyeux anniversaire &lt;3"); // the message is escaped
    expect(e.html).not.toContain("<3");
  });

  it("works without sender, amount, message or date", () => {
    const e = renderGiftEmail({ ...base, sender_name: null, amount_millimes: null, message: null, expires_at: null, recipient_name: null });
    expect(e.subject).toBe("🎁 Vous avez reçu une carte cadeau Atelier de Beauté");
    expect(e.text).toContain("Vous avez reçu une carte cadeau chez Atelier de Beauté : Soin visage.");
    expect(e.text).not.toContain("Valable jusqu'au");
  });

  it("is written in Arabic for an Arabic business", () => {
    const e = renderGiftEmail({ ...base, locale: "ar" });
    expect(e.html).toContain('dir="rtl"');
    expect(e.subject).toContain("أهداك بطاقة هدية");
  });
});
