// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildCouponPassJson, buildOfferObject, couponHeadline, couponsBackField, resolveCouponDesign, validityValue } from "./coupon-pass";
import { renderCouponStrip } from "./coupon-image";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- pass.json is loosely typed on purpose
type Json = Record<string, any>;

const ctx = { appUrl: "https://vayrocard.company", passTypeIdentifier: "pass.app.vayro.loyalty", teamIdentifier: "ATP9UG29MN", merchant: { name: "Atelier de beauté", locale: "fr" }, design: null, locations: [] };
const data = {
  serial: "CABCDEFGH2", public_token: "t".repeat(32), status: "active" as const, expires_at: "2026-12-16T10:00:00.000Z", reminded_at: null,
  authenticationToken: "x".repeat(20), customerName: "Sami",
  coupon: { name: "Bienvenue", code: "BIENVENUE", kind: "percent" as const, value: "20.000", description: null, terms: "Hors promotions", min_purchase_millimes: 30000 },
};

describe("wallet coupons", () => {
  it("headline per kind", () => {
    expect(couponHeadline("percent", "20.000", "fr")).toBe("-20%");
    expect(couponHeadline("fixed", 5, "fr")).toBe("-5 TND");
    expect(couponHeadline("free_item", null, "fr")).toBe("OFFERT");
    expect(couponHeadline("custom", null, "en")).toBe("GIFT");
  });

  it("Apple pass uses the coupon style (perforated edge), its own QR, expiry and back details", () => {
    const p = buildCouponPassJson(ctx, data) as Json;
    expect(p.coupon).toBeDefined();
    expect(p.storeCard).toBeUndefined();
    expect(p.barcodes[0].message).toBe("VYC.CABCDEFGH2");
    expect(p.expirationDate).toBe(data.expires_at);
    expect(p.voided).toBeUndefined();
    expect(p.coupon.primaryFields).toEqual([]);
    expect(p.coupon.auxiliaryFields[0]).toMatchObject({ key: "validity", dateStyle: "PKDateStyleMedium", changeMessage: "%@" });
    expect(p.coupon.backFields.map((f: { key: string }) => f.key)).toEqual(expect.arrayContaining(["how", "min", "online", "terms"]));
  });

  it("used / reminded states change the validity line and void the pass", () => {
    const used = buildCouponPassJson(ctx, { ...data, status: "used" }) as Json;
    expect(used.voided).toBe(true);
    expect(used.coupon.auxiliaryFields[0].value).toMatch(/Utilisé/);
    expect(validityValue({ status: "active", expires_at: data.expires_at, reminded_at: "2026-12-15T10:00:00Z" }, "fr").value).toMatch(/Expire bientôt/);
  });

  it("Google offer object state follows the coupon", () => {
    expect(buildOfferObject("o", "c", { ...data, status: "used" }, ctx.appUrl, "fr").state).toBe("COMPLETED");
    expect(buildOfferObject("o", "c", data, ctx.appUrl, "fr").barcode.value).toBe("VYC.CABCDEFGH2");
  });

  it("loyalty card back lists coupons with a link", () => {
    const f = couponsBackField([{ headline: "-20%", name: "Bienvenue", url: "https://x/k/abc" }], "fr")!;
    expect(f.value).toBe("-20% · Bienvenue");
    expect(f.attributedValue).toContain('href="https://x/k/abc"');
    expect(couponsBackField([], "fr")).toBeNull();
  });

  it("a coupon's own design wins over the card design, which wins over defaults", () => {
    const m = { name: "Salon", logo_path: "m/logo.png" };
    expect(resolveCouponDesign({}, null, m)).toMatchObject({ background_color: "#7C2D4B", logo_text: "Salon", logo_path: "m/logo.png" });
    expect(resolveCouponDesign({}, { background_color: "#101828", logo_text: "Carte" }, m)).toMatchObject({ background_color: "#101828", logo_text: "Carte" });
    expect(resolveCouponDesign({ background_color: "#0B3B5C", logo_text: "Fête", strip_path: "m/bg.png" }, { background_color: "#101828" }, m)).toMatchObject({ background_color: "#0B3B5C", logo_text: "Fête", strip_path: "m/bg.png" });
  });

  it("renders the strip as a PNG with bundled fonts", async () => {
    const png = await renderCouponStrip({ headline: "-20%", subtitle: "sur votre prochaine visite", badge: "NOUVEAU", background: "#7C2D4B" });
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect(png.length).toBeGreaterThan(5000);
  });
});
