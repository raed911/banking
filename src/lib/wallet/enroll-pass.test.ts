import { describe, expect, it } from "vitest";
import { buildEnrollObject, buildEnrollPassJson, enrollFront, enrollImageVersion, enrollObjectId, enrollSerial, enrollStripCopy, type EnrollPassContext } from "./enroll-pass";

const link = { code: "bhd3d4cp", name: "Comptoir", joinUrl: "https://vayrocard.company/join/bhd3d4cp" };
const ctx: EnrollPassContext = {
  passTypeIdentifier: "pass.app.vayro.test", teamIdentifier: "TEAM123456",
  merchant: { name: "Café des Amis", locale: "fr" },
  program: { type: "stamps" },
  design: { background_color: "#F5EFE3", foreground_color: "#1F1B16", label_color: "#8A6D3B", accent_color: "#8A6D3B", logo_text: "Café des Amis", strip_path: null },
  offer: { count: 10, title: "Un café offert" },
};

describe("the merchant's own enrolment pass", () => {
  it("says what the customer gets, in the merchant's language", () => {
    expect(enrollFront("fr", "stamps", { count: 10, title: "Un café offert" })).toEqual({ signup: "Inscription", offer: { label: "Offre", value: "10 tampons = Un café offert" }, scan: "Scannez pour recevoir votre carte" });
    expect(enrollFront("en", "visits", { count: 1, title: "A free wash" }).offer.value).toBe("1 visit = A free wash");
    expect(enrollFront("fr", "points", { count: 1000, title: "Cadeau offert" }).offer.value).toBe("1000 points = Cadeau offert");
    // no priced reward, or no named gift: never a made-up number
    expect(enrollFront("fr", "points", { count: null, title: "Cadeau offert" }).offer.value).toBe("Cadeau offert");
    expect(enrollFront("fr", "stamps", { count: 10, title: null }).offer.value).toBe("Un cadeau vous attend");
    // Arabic: the gift alone (a counted noun changes form with the number)
    expect(enrollFront("ar", "stamps", { count: 10, title: "قهوة مجانية" })).toEqual({ signup: "التسجيل", offer: { label: "المكافأة", value: "قهوة مجانية" }, scan: "امسح الرمز واحصل على بطاقتك" });
    expect(enrollFront("fr", "stamps", { count: 10, title: "x".repeat(80) }).offer.value).toHaveLength(48);
  });

  it("draws the strip in Latin letters only", () => {
    expect(enrollStripCopy("fr").headline).toBe("SCANNEZ-MOI");
    expect(enrollStripCopy("en").headline).toBe("SCAN ME");
    expect(enrollStripCopy("ar")).toEqual(enrollStripCopy("fr"));
    for (const l of ["fr", "en", "ar"]) for (const s of Object.values(enrollStripCopy(l))) expect(s).toMatch(/^[\x20-\x7EÀ-ÿ]+$/);
  });

  it("is the programme's card without stamps, and its QR is the enrolment link", () => {
    const pass = buildEnrollPassJson(ctx, link);
    expect(pass).toMatchObject({
      formatVersion: 1, passTypeIdentifier: "pass.app.vayro.test", teamIdentifier: "TEAM123456", serialNumber: "join-bhd3d4cp",
      organizationName: "Café des Amis", logoText: "Café des Amis",
      backgroundColor: "rgb(245,239,227)", foregroundColor: "rgb(31,27,22)", labelColor: "rgb(138,109,59)",
    });
    expect(pass.barcodes).toEqual([{ format: "PKBarcodeFormatQR", message: "https://vayrocard.company/join/bhd3d4cp", messageEncoding: "iso-8859-1", altText: "Scannez pour recevoir votre carte" }]);
    expect(pass.storeCard.headerFields).toEqual([{ key: "kind", label: "Inscription", value: "Comptoir" }]);
    expect(pass.storeCard.primaryFields).toEqual([]);
    expect(pass.storeCard.secondaryFields).toEqual([{ key: "offer", label: "Offre", value: "10 tampons = Un café offert" }]);
    // no balance, no member, nothing that counts stamps
    expect(JSON.stringify(pass.storeCard)).not.toMatch(/balance|member|\d+ \/ \d+/i);
    // static pass: it never registers with the web service, so it is never counted with the customers' cards
    expect(pass).not.toHaveProperty("webServiceURL");
    expect(pass).not.toHaveProperty("authenticationToken");
    // the merchant may pass it on to staff
    expect(pass).not.toHaveProperty("sharingProhibited");
    expect(pass.storeCard.backFields.map((f) => f.key)).toEqual(["how", "link", "yours"]);
    expect(pass.storeCard.backFields[1]).toMatchObject({ value: link.joinUrl, attributedValue: `<a href="${link.joinUrl}">Ouvrir</a>` });
  });

  it("falls back to VAYRO's colours and to the business name without a design, and keeps long names in bounds", () => {
    const pass = buildEnrollPassJson({ ...ctx, design: null, merchant: { name: "M".repeat(90), locale: "en" } }, { ...link, name: "Terrasse du premier étage" });
    expect(pass.backgroundColor).toBe("rgb(16,24,40)");
    expect(pass.organizationName).toHaveLength(64);
    expect(pass.logoText).toHaveLength(40);
    expect(pass.storeCard.headerFields[0]).toEqual({ key: "kind", label: "Sign-up", value: "Terrasse du prem" });
    expect(buildEnrollPassJson(ctx, { ...link, name: "" }).storeCard.headerFields[0]!.value).toBe("QR");
  });

  it("keeps its serial apart from cards, coupons and gift cards", () => {
    expect(enrollSerial("bhd3d4cp")).toBe("join-bhd3d4cp");
    expect(enrollObjectId("3388000000012345678", "bhd3d4cp")).toBe("3388000000012345678.vayro_enroll_bhd3d4cp");
  });

  it("builds the Google Wallet object in the programme's class", () => {
    const o = buildEnrollObject("i.vayro_enroll_bhd3d4cp", "i.vayro_cafe_abc", { appUrl: "https://vayrocard.company", locale: "fr", type: "stamps", offer: ctx.offer, imageVersion: "abc123" }, link);
    expect(o).toMatchObject({
      id: "i.vayro_enroll_bhd3d4cp", classId: "i.vayro_cafe_abc", state: "ACTIVE", accountId: "BHD3D4CP", accountName: "Inscription · Comptoir",
      loyaltyPoints: { label: "Offre", balance: { string: "10 tampons = Un café offert" } },
      barcode: { type: "QR_CODE", value: link.joinUrl, alternateText: "Scannez pour recevoir votre carte" },
      heroImage: { sourceUri: { uri: "https://vayrocard.company/api/wallet/enroll-image/bhd3d4cp?v=abc123" } },
    });
    expect(o.linksModuleData.uris[0]).toMatchObject({ uri: link.joinUrl });
  });

  it("gives the strip a new address when what it shows changes", () => {
    const v = enrollImageVersion(ctx.design, "fr");
    expect(v).toMatch(/^[0-9a-f]{10}$/);
    expect(enrollImageVersion(ctx.design, "fr")).toBe(v);
    expect(enrollImageVersion(ctx.design, "ar")).toBe(v); // same drawing: Arabic accounts get the French strip
    expect(enrollImageVersion(ctx.design, "en")).not.toBe(v);
    expect(enrollImageVersion({ ...ctx.design!, background_color: "#000000" }, "fr")).not.toBe(v);
    expect(enrollImageVersion({ ...ctx.design!, strip_path: "m/strip.jpg" }, "fr")).not.toBe(v);
    expect(enrollImageVersion(null, "fr")).toMatch(/^[0-9a-f]{10}$/);
  });
});
