/** Fills {prenom}, {commerce} and {avis} (the customer's personal review page link) in a campaign message. */
export const renderMessage = (tpl: string, vars: { prenom: string; commerce: string; avis?: string | null }) =>
  tpl.replaceAll("{prenom}", vars.prenom).replaceAll("{commerce}", vars.commerce).replaceAll("{avis}", vars.avis ?? "");

export const reviewPageUrl = (base: string, cardToken: string) => `${base}/c/${cardToken}/avis`;

/** Days a campaign's coupon stays valid for each recipient (never past the coupon's own end date). */
export const CAMPAIGN_COUPON_DAYS = 7;

/** The campaign text, then the link that adds the recipient's own coupon to their Wallet. */
export function withCouponLink(body: string, url: string | null, locale: string) {
  if (!url) return body;
  const label = locale === "ar" ? "🎟️ كوبونك:" : locale === "en" ? "🎟️ Your coupon:" : "🎟️ Votre coupon :";
  return `${body}\n${label} ${url}`;
}
