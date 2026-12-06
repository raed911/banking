import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parseMetaWebhook, verifyMetaSignature } from "./webhook";

describe("verifyMetaSignature", () => {
  const body = '{"object":"page"}';
  const sig = "sha256=" + createHmac("sha256", "s3cret").update(body).digest("hex");
  it("accepts the right signature", () => expect(verifyMetaSignature(body, sig, "s3cret")).toBe(true));
  it("rejects a wrong secret, a changed body or no header", () => {
    expect(verifyMetaSignature(body, sig, "other")).toBe(false);
    expect(verifyMetaSignature(body + " ", sig, "s3cret")).toBe(false);
    expect(verifyMetaSignature(body, null, "s3cret")).toBe(false);
    expect(verifyMetaSignature(body, "sha256=abc", "s3cret")).toBe(false);
  });
});

describe("parseMetaWebhook", () => {
  it("reads Messenger text messages and echoes", () => {
    const ev = parseMetaWebhook({ object: "page", entry: [{ id: "PAGE", messaging: [
      { sender: { id: "USER" }, recipient: { id: "PAGE" }, timestamp: 1, message: { mid: "m1", text: " Salam " } },
      { sender: { id: "PAGE" }, recipient: { id: "USER" }, timestamp: 2, message: { mid: "m2", text: "Ahla", is_echo: true, app_id: 123 } },
      { sender: { id: "USER" }, recipient: { id: "PAGE" }, timestamp: 3, read: { watermark: 1 } },
    ] }] });
    expect(ev).toHaveLength(2);
    expect(ev[0]).toMatchObject({ platform: "facebook", accountId: "PAGE", userId: "USER", text: "Salam", echo: false });
    expect(ev[1]).toMatchObject({ accountId: "PAGE", userId: "USER", echo: true, appId: "123" });
  });
  it("reads Instagram messages and describes attachments", () => {
    const ev = parseMetaWebhook({ object: "instagram", entry: [{ id: "IG", messaging: [
      { sender: { id: "IGSID" }, recipient: { id: "IG" }, timestamp: 1, message: { mid: "m3", attachments: [{ type: "image" }] } },
    ] }] });
    expect(ev[0]).toMatchObject({ platform: "instagram", accountId: "IG", text: "[image]" });
  });
  it("ignores other objects and malformed payloads", () => {
    expect(parseMetaWebhook({ object: "whatsapp_business_account", entry: [] })).toEqual([]);
    expect(parseMetaWebhook(null)).toEqual([]);
  });
});
