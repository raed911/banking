import { describe, expect, it } from "vitest";
import { escapeHtml, renderBrandedEmail, renderCampaignEmail } from "./template";

describe("campaign email", () => {
  const base = { locale: "fr", merchantName: "Atelier <Leila>", logoUrl: null, color: "#7C2D4B", subject: "Promo", body: "Bonjour Sami,\n\n-20% cette semaine <script>alert(1)</script>", unsubscribeUrl: "https://vayrocard.company/u/abc" };
  it("escapes the merchant's text and name", () => {
    const { html } = renderCampaignEmail(base);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("Atelier &lt;Leila&gt;");
    expect(escapeHtml(`"a"&'b'`)).toBe("&quot;a&quot;&amp;&#39;b&#39;");
  });
  it("has the unsubscribe link, the coupon and the card button; plain text too", () => {
    const { html, text } = renderCampaignEmail({ ...base, couponCode: "CAFE20", cardUrl: "https://vayrocard.company/c/tok" });
    expect(html).toContain('href="https://vayrocard.company/u/abc"');
    expect(html).toContain("CAFE20");
    expect(html).toContain('href="https://vayrocard.company/c/tok"');
    expect(text).toContain("Se désinscrire : https://vayrocard.company/u/abc");
  });
  it("Arabic emails are right-to-left", () => {
    const { html } = renderCampaignEmail({ ...base, locale: "ar" });
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("إلغاء الاشتراك");
  });
  it("automatic emails: title, button, optional unsubscribe", () => {
    const { html, text } = renderBrandedEmail({ locale: "fr", headerName: "Café <B>", logoUrl: null, color: "#101828", title: "Bienvenue Sami", paragraphs: ["Votre carte est prête."], cta: { label: "Ouvrir ma carte", url: "https://x/c/t" }, footer: "Pied" });
    expect(html).toContain("Café &lt;B&gt;");
    expect(html).toContain('href="https://x/c/t"');
    expect(html).not.toContain("Se désinscrire");
    expect(text).toContain("Ouvrir ma carte : https://x/c/t");
  });
});
