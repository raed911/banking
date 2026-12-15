import { describe, expect, it } from "vitest";
import { buildGiftOfferClass, buildGiftOfferObject, buildGiftPassJson, giftHeadline, giftOfferIds, resolveGiftDesign, type GiftPassContext, type GiftPassData } from "./gift-pass";

const ctx: GiftPassContext = {
  appUrl: "https://vayrocard.company", passTypeIdentifier: "pass.company.vayro", teamIdentifier: "TEAM123456",
  merchant: { name: "Atelier de Beauté", locale: "fr", maps_url: null },
  design: { background_color: "#5A2D2A", foreground_color: "#FFFFFF", label_color: "#F6C9B2", logo_text: null }, locations: [],
};
const g: GiftPassData = {
  serial: "GABCDEFGHJK2", public_token: "tok_abcdefghijklmnopqrstuvwx", status: "claimed", expires_at: "2027-06-15T22:59:00.000Z", authenticationToken: "auth",
  title: "Soin visage + brushing", amount_millimes: 90000, message: "Joyeux anniversaire ma belle ❤️", sender_name: "Sarra", holder_name: "Leila Ben Salah", holder_phone: "+21624000111",
};

describe("gift card Wallet pass", () => {
  it("is a voucher with the amount, the gift, the holder and a VYG QR", () => {
    const p = buildGiftPassJson(ctx, g);
    expect(p.serialNumber).toBe("GABCDEFGHJK2");
    expect(p.barcodes[0]).toMatchObject({ message: "VYG.GABCDEFGHJK2", altText: "GABC DEFG HJK2" });
    expect(p.coupon.headerFields[0]).toMatchObject({ label: "Carte cadeau", value: "90 TND" });
    expect(p.coupon.secondaryFields[0]!.value).toBe("Soin visage + brushing");
    expect(p.coupon.auxiliaryFields.find((f) => f.key === "holder")?.value).toBe("Leila");
    const back = Object.fromEntries(p.coupon.backFields.map((f) => [f.key, f.value]));
    expect(back.message).toBe("Joyeux anniversaire ma belle ❤️");
    expect(back.phone).toBe("+216 •• ••• •11"); // never the full number
    expect(back.online).toBe("https://vayrocard.company/g/tok_abcdefghijklmnopqrstuvwx");
    expect(p).not.toHaveProperty("voided");
    expect(p.sharingProhibited).toBe(true);
  });

  it("turns void and says so once used", () => {
    const p = buildGiftPassJson(ctx, { ...g, status: "used" });
    expect(p.voided).toBe(true);
    expect(p.coupon.auxiliaryFields[0]).toMatchObject({ value: "Utilisée ✓ Merci !", changeMessage: "%@" });
  });

  it("uses CADEAU when no amount is set", () => {
    expect(giftHeadline(null, "fr")).toBe("CADEAU");
    expect(buildGiftPassJson(ctx, { ...g, amount_millimes: null }).coupon.headerFields[0]!.value).toBe("🎁");
  });

  it("builds Google offer resources (one class per gift card)", () => {
    const ids = giftOfferIds("3388", "GABCDEFGHJK2");
    expect(ids).toEqual({ classId: "3388.vayro_gift_GABCDEFGHJK2", objectId: "3388.vayro_giftcard_GABCDEFGHJK2" });
    const c = buildGiftOfferClass(ids.classId, { merchantName: "Atelier de Beauté", locale: "fr", background: "#5A2D2A", heroUrl: "https://x/h.png", logoUrl: "https://x/l.png" }, g);
    expect(c.title).toBe("🎁 90 TND · Soin visage + brushing");
    expect(c.details).toBe("Sarra : Joyeux anniversaire ma belle ❤️");
    const o = buildGiftOfferObject(ids.objectId, ids.classId, g, "https://vayrocard.company", "fr");
    expect(o.state).toBe("ACTIVE");
    expect(o.barcode.value).toBe("VYG.GABCDEFGHJK2");
    expect(buildGiftOfferObject(ids.objectId, ids.classId, { ...g, status: "used" }, "https://x", "fr").state).toBe("COMPLETED");
  });

  it("follows the loyalty card design, else the brand colour", () => {
    expect(resolveGiftDesign({ background_color: "#111111", logo_text: "Atelier" }, { name: "Atelier de Beauté", logo_path: "m/logo.png" })).toMatchObject({ background_color: "#111111", logo_text: "Atelier", logo_path: "m/logo.png" });
    expect(resolveGiftDesign(null, { name: "X", logo_path: null, brand_color: "#F5F5F5" })).toMatchObject({ background_color: "#F5F5F5", foreground_color: "#111827" });
    expect(resolveGiftDesign(null, { name: "X", logo_path: null })).toMatchObject({ background_color: "#7C2D4B", foreground_color: "#FFFFFF" });
  });
});
