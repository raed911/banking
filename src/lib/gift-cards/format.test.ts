import { describe, expect, it } from "vitest";
import { firstName, formatGiftAmount, formatGiftSerial, giftEffectiveStatus, giftExpiry, maskPhone, parseAmountToMillimes, parseGiftCode } from "./format";

describe("gift card helpers", () => {
  it("reads a scanned QR or a typed code, never a loyalty card code", () => {
    expect(parseGiftCode("VYG.GABCDEFGHJK2")).toBe("GABCDEFGHJK2");
    expect(parseGiftCode(" gabc defg hjk2 ")).toBe("GABCDEFGHJK2");
    expect(parseGiftCode("GABC-DEFG-HJK2")).toBe("GABCDEFGHJK2");
    expect(parseGiftCode("GABCDEFGHJ")).toBeNull(); // 10 characters: a loyalty card code
    expect(parseGiftCode("GABCDEFGHJK0")).toBeNull(); // 0 is not in the alphabet
    expect(parseGiftCode("CABCDEFGHJK2")).toBeNull();
    expect(formatGiftSerial("GABCDEFGHJK2")).toBe("GABC DEFG HJK2");
  });

  it("formats and parses amounts in TND (millimes)", () => {
    expect(formatGiftAmount(90000)).toBe("90 TND");
    expect(formatGiftAmount(12500)).toBe("12,5 TND");
    expect(formatGiftAmount(12500, "en")).toBe("12.5 TND");
    expect(formatGiftAmount(null)).toBeNull();
    expect(parseAmountToMillimes("90")).toBe(90000);
    expect(parseAmountToMillimes("12,250")).toBe(12250);
    expect(parseAmountToMillimes("")).toBeNull();
    expect(parseAmountToMillimes("abc")).toBeNaN();
    expect(parseAmountToMillimes("0")).toBeNaN();
  });

  it("masks the phone, keeps only its end", () => {
    expect(maskPhone("+21624000111")).toBe("+216 •• ••• •11");
    expect(maskPhone("+33612345678")).toBe("+336 ••• 78");
    expect(maskPhone(null)).toBe("");
  });

  it("treats a card past its date as expired", () => {
    const now = Date.parse("2027-01-10T10:00:00Z");
    expect(giftEffectiveStatus({ status: "claimed", expires_at: "2027-01-09T22:59:00Z" }, now)).toBe("expired");
    expect(giftEffectiveStatus({ status: "sent", expires_at: "2027-02-09T22:59:00Z" }, now)).toBe("sent");
    expect(giftEffectiveStatus({ status: "used", expires_at: "2027-01-09T22:59:00Z" }, now)).toBe("used");
  });

  it("ends validity at 23:59 Tunisia time on the same day of the month", () => {
    expect(giftExpiry(6, new Date("2026-12-15T14:00:00Z")).toISOString()).toBe("2027-06-15T22:59:00.000Z");
    expect(firstName("  Leila  Ben Salah ")).toBe("Leila");
  });
});
