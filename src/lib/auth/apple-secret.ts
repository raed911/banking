// Builds the "client secret" Apple asks for in Sign in with Apple: a JWT signed with the .p8 key.
// Uses WebCrypto only, so it runs in the browser: the key never has to leave the device.
export const APPLE_SECRET_MAX_DAYS = 180; // Apple refuses secrets valid for more than 6 months

const b64url = (bytes: Uint8Array | string) => {
  const b = typeof bytes === "string" ? new TextEncoder().encode(bytes) : bytes;
  let s = "";
  for (const c of b) s += String.fromCharCode(c);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export function parseP8(pem: string): Uint8Array<ArrayBuffer> {
  const m = pem.match(/-----BEGIN PRIVATE KEY-----([\s\S]+?)-----END PRIVATE KEY-----/);
  if (!m) throw new Error("bad_key");
  const raw = atob((m[1] ?? "").replace(/\s+/g, ""));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const find = (der: Uint8Array, pat: number[]) => { outer: for (let i = 0; i + pat.length <= der.length; i++) { for (let j = 0; j < pat.length; j++) if (der[i + j] !== pat[j]) continue outer; return i + pat.length; } return -1; };

// Safari refuses Apple's PKCS#8 layout (the curve is repeated inside the key), so read the numbers out of the
// file ourselves and import them as a JWK, which every browser accepts. PKCS#8 import stays as the fallback.
async function importKey(der: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const alg = { name: "ECDSA", namedCurve: "P-256" };
  const d = find(der, [0x02, 0x01, 0x01, 0x04, 0x20]); // ECPrivateKey: version 1, then the 32-byte private value
  const q = find(der, [0x03, 0x42, 0x00, 0x04]); // public point, uncompressed: x then y
  if (d >= 0 && q >= 0 && d + 32 <= der.length && q + 64 <= der.length) {
    try { return await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", d: b64url(der.subarray(d, d + 32)), x: b64url(der.subarray(q, q + 32)), y: b64url(der.subarray(q + 32, q + 64)), ext: false }, alg, false, ["sign"]); } catch { /* fall through */ }
  }
  return crypto.subtle.importKey("pkcs8", der, alg, false, ["sign"]);
}

export async function appleClientSecret(input: { p8: string; teamId: string; keyId: string; servicesId: string; now?: Date; days?: number }): Promise<{ secret: string; expiresAt: Date }> {
  const teamId = input.teamId.trim(), keyId = input.keyId.trim(), servicesId = input.servicesId.trim();
  if (!/^[A-Z0-9]{10}$/.test(teamId) || !/^[A-Z0-9]{10}$/.test(keyId) || !/^[A-Za-z0-9.-]+$/.test(servicesId)) throw new Error("bad_ids");
  const der = parseP8(input.p8);
  let key: CryptoKey;
  try { key = await importKey(der); } catch { throw new Error("bad_key"); }
  const iat = Math.floor((input.now ?? new Date()).getTime() / 1000);
  const exp = iat + Math.min(input.days ?? APPLE_SECRET_MAX_DAYS, APPLE_SECRET_MAX_DAYS) * 86400;
  const head = b64url(JSON.stringify({ alg: "ES256", kid: keyId, typ: "JWT" }));
  const body = b64url(JSON.stringify({ iss: teamId, iat, exp, aud: "https://appleid.apple.com", sub: servicesId }));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(`${head}.${body}`));
  return { secret: `${head}.${body}.${b64url(new Uint8Array(sig))}`, expiresAt: new Date(exp * 1000) };
}
