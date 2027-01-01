import { describe, expect, it } from "vitest";
import { buildEnrollClass, buildLoyaltyClass, buildLoyaltyObject, type PassContext } from "./google-pass";

const ctx: PassContext = {
  appUrl: "https://vayro-app.vercel.app",
  merchant: { id: "11111111-1111-1111-1111-111111111111", name: "Café Lumière", locale: "fr" },
  program: { id: "p", name: "Carte café", type: "stamps", stamps_required: 10, reward_title: "Café offert", terms: null },
  design: { background_color: "#101828", strip_path: null, logo_text: null },
  locations: [{ id: "l", name: "Tunis", latitude: 36.8, longitude: 10.18, geo_enabled: true, geo_radius_m: 100, geo_message: null, is_active: true }],
  campaign: null,
};

describe("google loyalty resources", () => {
  it("class has the required fields and merchant locations", () => {
    const c = buildLoyaltyClass("338.vayro_x", ctx);
    expect(c).toMatchObject({ id: "338.vayro_x", issuerName: "Café Lumière", programName: "Carte café", reviewStatus: "UNDER_REVIEW", hexBackgroundColor: "#101828", countryCode: "TN" });
    expect(c.programLogo.sourceUri.uri).toBe("https://vayro-app.vercel.app/api/brand/logo/11111111-1111-1111-1111-111111111111");
    expect(c.merchantLocations).toEqual([{ latitude: 36.8, longitude: 10.18 }]);
  });
  it("an uploaded logo is referenced by its own storage URL, so a new logo reaches Google", () => {
    const c = buildLoyaltyClass("338.vayro_x", { ...ctx, merchant: { ...ctx.merchant, logo_path: "m1/logo-abc.png" } });
    expect(c.programLogo.sourceUri.uri).toBe(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/brand-assets/m1/logo-abc.png`);
  });
  it("the card's own logo wins over the merchant logo, as on the iPhone pass", () => {
    const withBoth = { ...ctx, merchant: { ...ctx.merchant, logo_path: "m1/logo-abc.png" }, design: { ...ctx.design!, logo_path: "m1/p/logo-card.png" } };
    expect(buildLoyaltyClass("338.vayro_x", withBoth).programLogo.sourceUri.uri).toBe(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/brand-assets/m1/p/logo-card.png`);
    const cardOnly = { ...ctx, design: { ...ctx.design!, logo_path: "m1/p/logo-card.png" } };
    expect(buildLoyaltyClass("338.vayro_x", cardOnly).programLogo.sourceUri.uri).toBe(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/brand-assets/m1/p/logo-card.png`);
  });
  it("the merchant's own enrolment pass gets a class several people may hold, with the card's look and nothing for customers", () => {
    const full: PassContext = { ...ctx, merchant: { ...ctx.merchant, logo_path: "m1/logo-abc.png" }, program: { ...ctx.program, terms: "Une carte par personne." },
      design: { background_color: "#F5EFE3", strip_path: "m1/p/strip-1.jpg", logo_text: "Atelier", hero_url: "https://x/season.png" },
      campaign: { id: "c1", message: "Bonjour", location_ids: ["l"], program_ids: null, starts_at: "2027-01-01T00:00:00Z", ends_at: "2027-02-01T00:00:00Z" } };
    // the customers' class keeps one holder per card, its banner, its places and its terms
    const customers = buildLoyaltyClass("338.vayro_x", full);
    expect(customers.multipleDevicesAndHoldersAllowedStatus).toBe("ONE_USER_ALL_DEVICES");
    expect(customers.heroImage).toBeDefined();
    const c = buildEnrollClass("338.vayro_x_enroll", full);
    expect(c).toMatchObject({ id: "338.vayro_x_enroll", issuerName: "Atelier", programName: "Carte café", hexBackgroundColor: "#F5EFE3", reviewStatus: "UNDER_REVIEW", multipleDevicesAndHoldersAllowedStatus: "MULTIPLE_HOLDERS" });
    expect(c.programLogo.sourceUri.uri).toBe(customers.programLogo.sourceUri.uri);
    for (const k of ["heroImage", "merchantLocations", "messages", "textModulesData"]) expect(c).not.toHaveProperty(k);
  });
  it("object shows progress, a static staff-only barcode and the card link", () => {
    const o = buildLoyaltyObject("338.vayro_card_ABCDEFGH23", "338.vayro_x", ctx, { serial: "ABCDEFGH23", balance: 7, public_token: "tok", status: "active", customerName: "Leila" });
    expect(o.loyaltyPoints).toEqual({ label: "Tampons", balance: { string: "7 / 10" } });
    expect(o.barcode).toEqual({ type: "QR_CODE", value: "VYS.ABCDEFGH23", alternateText: "ABCDEFGH23" });
    expect(o.state).toBe("ACTIVE");
    expect(o.linksModuleData.uris[0]!.uri).toBe("https://vayro-app.vercel.app/c/tok");
  });
});

describe("progress drawing on the Google card", () => {
  it("puts a per-balance banner on the object when the design has a drawing", async () => {
    const { buildLoyaltyObject } = await import("./google-pass");
    const base = { appUrl: "https://app.test", merchant: { id: "m1", name: "Café", locale: "fr" }, slug: "cafe", locations: [], campaign: null,
      program: { id: "p1", name: "Carte", type: "stamps" as const, stamps_required: 8, reward_title: "Un café offert", terms: null } };
    const card = { serial: "VY1", balance: 12, public_token: "tok", status: "active", customerName: "Leila" };
    const withArt = buildLoyaltyObject("o1", "c1", { ...base, design: { background_color: "#101828", strip_path: null, logo_text: null, progress: true } } as never, card) as { heroImage?: { sourceUri: { uri: string } } };
    expect(withArt.heroImage?.sourceUri.uri).toBe("https://app.test/api/card-art/p1/8"); // never past the last step
    const plain = buildLoyaltyObject("o1", "c1", { ...base, design: { background_color: "#101828", strip_path: null, logo_text: null } } as never, card) as { heroImage?: unknown };
    expect(plain.heroImage).toBeUndefined();
  });
});
