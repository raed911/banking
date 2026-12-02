import { createHmac, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { authEmailKind, renderAuthEmail, verifyHookSignature } from "./auth-email";

const key = randomBytes(32);
const secret = `v1,whsec_${key.toString("base64")}`;
const sign = (id: string, ts: string, body: string, k = key) => `v1,${createHmac("sha256", k).update(`${id}.${ts}.${body}`).digest("base64")}`;

describe("auth email hook signature", () => {
  const body = JSON.stringify({ user: { email: "a@b.tn" } });
  const ts = String(Math.floor(Date.now() / 1000));
  it("accepts Supabase's signature", async () => {
    expect(await verifyHookSignature(secret, "msg_1", ts, sign("msg_1", ts, body), body)).toBe(true);
    expect(await verifyHookSignature(secret, "msg_1", ts, `v1,AAAA ${sign("msg_1", ts, body)}`, body)).toBe(true); // several signatures
  });
  it("refuses a wrong key, a changed body, an old message, a missing header", async () => {
    expect(await verifyHookSignature(secret, "msg_1", ts, sign("msg_1", ts, body, randomBytes(32)), body)).toBe(false);
    expect(await verifyHookSignature(secret, "msg_1", ts, sign("msg_1", ts, body), body + " ")).toBe(false);
    const old = String(Math.floor(Date.now() / 1000) - 3600);
    expect(await verifyHookSignature(secret, "msg_1", old, sign("msg_1", old, body), body)).toBe(false);
    expect(await verifyHookSignature(secret, "msg_1", ts, null, body)).toBe(false);
    expect(await verifyHookSignature("", "msg_1", ts, sign("msg_1", ts, body), body)).toBe(false);
  });
});

describe("account emails", () => {
  const partner = { name: "YR Solutions", logoUrl: "https://x.supabase.co/logo.png", dark: "#17263b", accent: "#3bc4c4" };
  const vayro = { name: "VAYRO", logoUrl: null, dark: "#101828", accent: "#C6F36B" };
  it("a partner's account email never mentions VAYRO and carries the partner's colours", () => {
    const m = renderAuthEmail("signup", "fr", "123456", partner);
    expect(m.subject).toBe("Votre code : 123456");
    expect(m.html + m.text + m.subject).not.toContain("VAYRO");
    expect(m.html).toContain("YR Solutions");
    expect(m.html).toContain("#3bc4c4");
    expect(m.html).toContain("123456");
  });
  it("VAYRO accounts keep VAYRO; language and kind follow the account", () => {
    expect(renderAuthEmail("signup", "fr", "111111", vayro).html).toContain("VAYRO");
    const ar = renderAuthEmail("recovery", "ar", "222222", vayro);
    expect(ar.html).toContain('dir="rtl"');
    expect(ar.subject).toContain("222222");
    expect(renderAuthEmail("recovery", "en", "333333", vayro).subject).toBe("Reset code: 333333");
    expect(authEmailKind("magiclink")).toBe("other");
    expect(authEmailKind("recovery")).toBe("recovery");
  });
});
