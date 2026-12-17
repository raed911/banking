import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "../../../tests/stubs/fake-db";

// ---- fakes: database, credentials, the page token and Meta (no network: nothing is sent) ----
let db: ReturnType<typeof fakeDb>;
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => db.client }));
vi.mock("@/lib/integrations", () => ({
  loadCredentials: async (p: string) => (p === "instagram_vayro" ? { config: { igUserId: "17841413759076643" }, secrets: { accessToken: "SYSTEM-TOKEN-SECRET-456" } } : null),
}));
vi.mock("@/lib/crypto/vault", () => ({ decryptSecret: (ct: string) => { if (ct !== "CIPHER") throw new Error("bad"); return "PAGE-TOKEN-SECRET-123"; } }));

const IG = "17841464922346341";
const PAGE = "1706601755872549";
const META = { appId: "APP1", appSecret: "app-secret-xyz-123", version: "v26.0", verifyToken: "verify" };
const calls: { method: string; url: URL; auth: string | null; body: unknown }[] = [];
let replies: Record<string, { status?: number; body: unknown }> = {};

beforeEach(() => {
  db = fakeDb({ social_channels: [
    { id: "ch-ig", platform: "instagram", external_id: IG, page_id: PAGE, token_source: "vayro_system", token_ciphertext: null },
    { id: "ch-ig-page", platform: "instagram", external_id: IG, page_id: PAGE, token_source: "page", token_ciphertext: "CIPHER" },
    { id: "ch-ig-none", platform: "instagram", external_id: IG, page_id: PAGE, token_source: "page", token_ciphertext: null },
    { id: "ch-fb", platform: "facebook", external_id: PAGE, page_id: PAGE, token_source: "vayro_system", token_ciphertext: "CIPHER" },
  ] });
  calls.length = 0;
  replies = {};
  vi.stubGlobal("fetch", vi.fn(async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    calls.push({ method, url, auth: new Headers(init?.headers).get("authorization"), body: init?.body ? JSON.parse(String(init.body)) : null });
    const r = replies[`${method} ${url.pathname}`] ?? { body: { message_id: "mid.1" } };
    return Response.json(r.body, { status: r.status ?? 200 });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("the token a channel's messages go through", () => {
  it("an Instagram channel on the system token sends through the Instagram account itself, without a page token", async () => {
    const { channelAccess, sendChannelText } = await import("./channel-access");
    const access = await channelAccess("ch-ig");
    expect(access).toEqual({ source: "vayro_system", creds: { igUserId: IG, token: "SYSTEM-TOKEN-SECRET-456", appId: "1143984845149867" } });
    replies[`POST /v21.0/${IG}/messages`] = { body: { recipient_id: "IGSID1", message_id: "aWdfZAG1f_reply" } };
    expect(await sendChannelText(access!, null, "IGSID1", "Ahla bik!")).toBe("aWdfZAG1f_reply");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ method: "POST", auth: "Bearer SYSTEM-TOKEN-SECRET-456", body: { recipient: { id: "IGSID1" }, message: { text: "Ahla bik!" } } });
    expect(calls[0]!.url.pathname).toBe(`/v21.0/${IG}/messages`);
    expect(calls[0]!.url.searchParams.has("access_token")).toBe(false);
  });

  it("every other channel keeps its page token (me/messages through VAYRO's Meta app)", async () => {
    const { channelAccess, sendChannelText } = await import("./channel-access");
    expect(await channelAccess("ch-ig-none")).toBeNull();
    // vayro_system is for Instagram channels only
    const fb = await channelAccess("ch-fb");
    expect(fb).toEqual({ source: "page", token: "PAGE-TOKEN-SECRET-123" });
    const page = (await channelAccess("ch-ig-page"))!;
    expect(page).toEqual({ source: "page", token: "PAGE-TOKEN-SECRET-123" });
    await sendChannelText(page, META, "IGSID1", "Salam");
    expect(calls[0]!.url.pathname).toBe("/v26.0/me/messages");
    expect(calls[0]!.url.searchParams.get("access_token")).toBe("PAGE-TOKEN-SECRET-123");
    expect(calls[0]!.body).toMatchObject({ recipient: { id: "IGSID1" }, messaging_type: "RESPONSE", message: { text: "Salam" } });
    await expect(sendChannelText(page, null, "IGSID1", "Salam")).rejects.toThrow("meta_not_configured");
  });

  it("the person's name through the system token is best effort", async () => {
    const { channelAccess, channelContactName } = await import("./channel-access");
    const access = (await channelAccess("ch-ig"))!;
    replies["GET /v21.0/IGSID1"] = { body: { username: "amira.tn" } };
    expect(await channelContactName(access, null, "instagram", "IGSID1")).toBe("@amira.tn");
    replies["GET /v21.0/IGSID2"] = { status: 400, body: { error: { message: "no", code: 100 } } };
    expect(await channelContactName(access, null, "instagram", "IGSID2")).toBeNull();
  });

  it("an echo of a reply sent through «Vayro studio» is one of our own", async () => {
    const { isVayroStudioEcho } = await import("./channel-access");
    expect(await isVayroStudioEcho("1143984845149867")).toBe(true);
    expect(await isVayroStudioEcho("263902037430900")).toBe(false);
    expect(await isVayroStudioEcho(undefined)).toBe(false);
  });
});
