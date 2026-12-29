import { generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { appleClientSecret } from "./apple-secret";

const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const p8 = privateKey.export({ type: "pkcs8", format: "pem" }) as string;
const ids = { teamId: "ABCDE12345", keyId: "KEY1234567", servicesId: "com.example.web" };
const part = (s: string) => JSON.parse(Buffer.from(s, "base64url").toString());

describe("appleClientSecret", () => {
  it("signs a JWT Apple accepts: ES256, right claims, 180 days", async () => {
    const now = new Date("2026-12-29T00:00:00Z");
    const { secret, expiresAt } = await appleClientSecret({ p8, ...ids, now });
    const [h = "", b = "", s = ""] = secret.split(".");
    expect(part(h)).toEqual({ alg: "ES256", kid: ids.keyId, typ: "JWT" });
    expect(part(b)).toEqual({ iss: ids.teamId, iat: now.getTime() / 1000, exp: now.getTime() / 1000 + 180 * 86400, aud: "https://appleid.apple.com", sub: ids.servicesId });
    expect(expiresAt.toISOString()).toBe("2027-06-27T00:00:00.000Z");
    expect(verify("sha256", Buffer.from(`${h}.${b}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"))).toBe(true);
  });
  it("reads a key in Apple's own layout (curve repeated inside), which Safari cannot import as PKCS#8", async () => {
    const jwk = privateKey.export({ format: "jwk" }) as { d: string; x: string; y: string };
    const oid = "2a8648ce3d030107";
    const hex = `308193020100301306072a8648ce3d020106082a8648ce3d030107047930770201010420${Buffer.from(jwk.d, "base64url").toString("hex")}a00a0608${oid}a14403420004${Buffer.from(jwk.x, "base64url").toString("hex")}${Buffer.from(jwk.y, "base64url").toString("hex")}`;
    const apple = `-----BEGIN PRIVATE KEY-----\n${Buffer.from(hex, "hex").toString("base64").replace(/(.{64})/g, "$1\n")}\n-----END PRIVATE KEY-----`;
    const { secret } = await appleClientSecret({ p8: apple, ...ids });
    const [h = "", b = "", s = ""] = secret.split(".");
    expect(verify("sha256", Buffer.from(`${h}.${b}`), { key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"))).toBe(true);
  });
  it("never lets the secret live longer than Apple allows", async () => {
    const { secret } = await appleClientSecret({ p8, ...ids, days: 400 });
    const b = part(secret.split(".")[1] ?? "");
    expect(b.exp - b.iat).toBe(180 * 86400);
  });
  it("rejects a file that is not a .p8 key, and malformed ids", async () => {
    await expect(appleClientSecret({ p8: "hello", ...ids })).rejects.toThrow("bad_key");
    await expect(appleClientSecret({ p8, ...ids, teamId: "short" })).rejects.toThrow("bad_ids");
  });
});
