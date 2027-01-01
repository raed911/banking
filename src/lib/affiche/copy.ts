/** Texts printed on the counter poster. French and English layouts; one optional line in Arabic for bilingual counters. */
export type AfficheLang = "fr" | "en";
export type ProgramType = "stamps" | "points" | "visits";

export interface AfficheCopy {
  kicker: string;
  /** headline of the "clair" model: line 1, then the start of line 2 and its highlighted end */
  h1: [string, string, string];
  /** headline of the "carte" model, two lines */
  h2: [string, string];
  scan: string;
  gift: string;
  /** shown when the programme has no reward title */
  giftGeneric: string;
  steps: Record<ProgramType, [string, string][]>;
  short: Record<ProgramType, [string, string, string]>;
  unit: Record<ProgramType, (n: number) => string>;
  noApp: string;
  by: string;
  member: string;
  reward: string;
  yourName: string;
  pointsAvailable: string;
}

const SCAN_FR: [string, string] = ["Scannez le QR code", "avec l’appareil photo"];
const ADD_FR: [string, string] = ["Ajoutez la carte", "à votre téléphone"];
const SCAN_EN: [string, string] = ["Scan the QR code", "with your camera"];
const ADD_EN: [string, string] = ["Add the card", "to your phone"];

export const AFFICHE_COPY: Record<AfficheLang, AfficheCopy> = {
  fr: {
    kicker: "Carte de fidélité",
    h1: ["Ici, votre fidélité", "est ", "récompensée."],
    h2: ["Votre carte de fidélité", "dans votre téléphone"],
    scan: "Scannez-moi !",
    gift: "VOTRE CADEAU",
    giftGeneric: "Un cadeau vous attend",
    steps: {
      stamps: [SCAN_FR, ADD_FR, ["Gagnez un tampon", "à chaque visite"]],
      points: [SCAN_FR, ADD_FR, ["Cumulez des points", "à chaque achat"]],
      visits: [SCAN_FR, ADD_FR, ["Chaque visite", "vous rapproche du cadeau"]],
    },
    short: { stamps: ["Scannez", "Ajoutez la carte", "Cumulez vos tampons"], points: ["Scannez", "Ajoutez la carte", "Cumulez vos points"], visits: ["Scannez", "Ajoutez la carte", "Revenez nous voir"] },
    unit: { stamps: (n) => (n > 1 ? "tampons" : "tampon"), points: (n) => (n > 1 ? "points" : "point"), visits: (n) => (n > 1 ? "visites" : "visite") },
    noApp: "Sans application à télécharger",
    by: "Propulsé par",
    member: "MEMBRE",
    reward: "RÉCOMPENSE",
    yourName: "Votre nom",
    pointsAvailable: "points disponibles",
  },
  en: {
    kicker: "Loyalty card",
    h1: ["Here, your loyalty", "is ", "rewarded."],
    h2: ["Your loyalty card", "in your phone"],
    scan: "Scan me!",
    gift: "YOUR GIFT",
    giftGeneric: "A gift is waiting for you",
    steps: {
      stamps: [SCAN_EN, ADD_EN, ["Earn a stamp", "on every visit"]],
      points: [SCAN_EN, ADD_EN, ["Collect points", "on every purchase"]],
      visits: [SCAN_EN, ADD_EN, ["Every visit", "brings you closer to the gift"]],
    },
    short: { stamps: ["Scan", "Add the card", "Collect your stamps"], points: ["Scan", "Add the card", "Collect your points"], visits: ["Scan", "Add the card", "Come back and see us"] },
    unit: { stamps: (n) => (n > 1 ? "stamps" : "stamp"), points: (n) => (n > 1 ? "points" : "point"), visits: (n) => (n > 1 ? "visits" : "visit") },
    noApp: "No app to download",
    by: "Powered by",
    member: "MEMBER",
    reward: "REWARD",
    yourName: "Your name",
    pointsAvailable: "points available",
  },
};

/** The optional Arabic line (formal Arabic, read by everyone): "scan the code and get your card" and "loyalty card". */
export const AFFICHE_ARABIC = { scan: "امسح الرمز واحصل على بطاقتك", card: "بطاقة الوفاء" } as const;

/** Countries where the Arabic line is printed by default (the merchant can switch it off). */
export const ARABIC_COUNTRIES = new Set(["TN", "DZ", "MA", "LY", "MR", "EG", "SD", "SA", "AE", "QA", "KW", "BH", "OM", "YE", "JO", "LB", "SY", "IQ", "PS"]);

export interface AfficheOffer {
  /** how many stamps / visits / points the gift costs; null when unknown (points programme without a priced reward) */
  count: number | null;
  /** the gift; null when the programme names none */
  title: string | null;
}

/** What the poster promises, from the programme's own settings (never from free text). */
export function afficheOffer(p: { type: ProgramType; stampsRequired: number | null | undefined; rewardTitle: string | null | undefined; rewards?: { name: string; cost: number; is_active: boolean }[] }): AfficheOffer {
  const active = (p.rewards ?? []).filter((r) => r.is_active && r.cost > 0).sort((a, b) => a.cost - b.cost);
  const clean = (s: string | null | undefined) => { const t = (s ?? "").replace(/\s+/g, " ").trim(); return t || null; };
  if (p.type === "points") {
    const first = active[0];
    return first ? { count: first.cost, title: clean(first.name) } : { count: null, title: clean(p.rewardTitle) };
  }
  const count = Math.max(1, Math.min(Math.round(p.stampsRequired ?? 10) || 10, 99));
  const last = active.find((r) => r.cost === count) ?? active[active.length - 1];
  return { count, title: clean(p.rewardTitle) ?? clean(last?.name) };
}
