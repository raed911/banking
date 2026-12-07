/** Fills {prenom}, {commerce} and {avis} (the customer's personal review page link) in a campaign message. */
export const renderMessage = (tpl: string, vars: { prenom: string; commerce: string; avis?: string | null }) =>
  tpl.replaceAll("{prenom}", vars.prenom).replaceAll("{commerce}", vars.commerce).replaceAll("{avis}", vars.avis ?? "");

export const reviewPageUrl = (base: string, cardToken: string) => `${base}/c/${cardToken}/avis`;
