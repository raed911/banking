import { describe, expect, it } from "vitest";
import { conversationListRequest, ourAccountIds, parseAccountSubscribedApps, pollableChannel, subscriptionTarget, tokenSourceOf, usesSystemToken } from "./token-source";

const IG = "17841464922346341";
const PAGE = "1706601755872549";
const STUDIO = "1143984845149867";
const ig = (token_source?: string | null) => ({ platform: "instagram", external_id: IG, page_id: PAGE, token_source });
const fb = (token_source?: string | null) => ({ platform: "facebook", external_id: PAGE, page_id: PAGE, token_source });

describe("which token a channel goes through", () => {
  it("VAYRO's system token only for an Instagram channel set to vayro_system; the page token otherwise", () => {
    expect(tokenSourceOf(ig("vayro_system"))).toBe("vayro_system");
    expect(usesSystemToken(ig("vayro_system"))).toBe(true);
    for (const v of ["page", null, undefined, "VAYRO_SYSTEM", "system"]) expect(tokenSourceOf(ig(v))).toBe("page");
    // never for a Facebook channel (the database refuses it too)
    expect(tokenSourceOf(fb("vayro_system"))).toBe("page");
    expect(usesSystemToken(fb("vayro_system"))).toBe(false);
  });

  it("the poller reads a channel on the system token without a page token, a page channel only with one", () => {
    expect(pollableChannel({ ...ig("vayro_system"), token_ciphertext: null })).toBe(true);
    expect(pollableChannel({ ...ig("page"), token_ciphertext: null })).toBe(false);
    expect(pollableChannel({ ...ig("page"), token_ciphertext: "CIPHER" })).toBe(true);
    expect(pollableChannel({ ...fb("vayro_system"), token_ciphertext: null })).toBe(false);
  });

  it("lists the conversations on the Instagram account itself with the system token, through the page otherwise", () => {
    expect(conversationListRequest(ig("vayro_system"), null)).toEqual({ path: `${IG}/conversations`, params: { platform: "instagram", fields: "updated_time,participants", limit: "25" } });
    expect(conversationListRequest(ig("vayro_system"), "CURSOR").params).toMatchObject({ after: "CURSOR", platform: "instagram" });
    expect(conversationListRequest(ig("page"), null)).toEqual({ path: `${PAGE}/conversations`, params: { platform: "instagram", fields: "id,updated_time,participants", limit: "25" } });
    expect(conversationListRequest(fb("page"), null)).toMatchObject({ path: `${PAGE}/conversations`, params: { platform: "messenger" } });
  });

  it("our own ids, and where the subscription to the app is checked and made", () => {
    expect(ourAccountIds(ig("vayro_system"))).toEqual([IG]);
    expect(ourAccountIds(ig("page"))).toEqual([IG, PAGE]);
    expect(subscriptionTarget(ig("vayro_system"))).toEqual({ path: `${IG}/subscribed_apps`, key: `ig:${IG}`, fields: "messages" });
    expect(subscriptionTarget(ig("page"))).toEqual({ path: `${PAGE}/subscribed_apps`, key: PAGE, fields: "messages,messaging_postbacks,message_echoes" });
    expect(subscriptionTarget(fb("page")).key).toBe(subscriptionTarget(ig("page")).key); // one page, one subscription per run
  });

  it("reads the Instagram account's subscription, with or without the app's id in the answer", () => {
    expect(parseAccountSubscribedApps({ data: [{ id: STUDIO, name: "Vayro studio", subscribed_fields: ["messages"] }] }, STUDIO)).toMatchObject({ ours: true, messages: true });
    expect(parseAccountSubscribedApps({ data: [{ subscribed_fields: ["comments", "messages"] }] }, STUDIO)).toMatchObject({ ours: true, messages: true, fields: ["comments", "messages"] });
    expect(parseAccountSubscribedApps({ data: [{ subscribed_fields: ["comments"] }] }, null)).toMatchObject({ ours: true, messages: false });
    expect(parseAccountSubscribedApps({ data: [{ id: "OTHER", subscribed_fields: ["messages"] }] }, STUDIO)).toMatchObject({ ours: false, messages: false });
    expect(parseAccountSubscribedApps({ data: [] }, STUDIO)).toMatchObject({ ours: false, messages: false });
  });
});
