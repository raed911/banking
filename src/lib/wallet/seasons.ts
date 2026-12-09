/**
 * Seasonal themes for loyalty cards: for a period chosen by the merchant, every Wallet pass of the program
 * takes the theme's colours and banner (public/seasons/<id>.png, drawn by scripts/seasons/render.mjs),
 * then goes back to the merchant's own design automatically.
 */
export const SEASON_IDS = ["newyear", "ramadan", "eid", "valentine", "summer"] as const;
export type SeasonId = (typeof SEASON_IDS)[number];

type Colors = { background_color: string; foreground_color: string; label_color: string; accent_color: string };

export const SEASONS: Record<SeasonId, Colors & { emoji: string; message: { fr: string; ar: string; en: string } }> = {
  newyear: { emoji: "🎄", background_color: "#7A1426", foreground_color: "#FFFFFF", label_color: "#F2C46D", accent_color: "#F2C46D",
    message: { fr: "🎄 Bonne année ! Toute l'équipe vous souhaite de belles fêtes.", ar: "🎄 عام سعيد! كل الفريق يتمنى لكم أعياداً سعيدة.", en: "🎄 Happy New Year from the whole team!" } },
  ramadan: { emoji: "🌙", background_color: "#0E1A3A", foreground_color: "#FFFFFF", label_color: "#E7C36A", accent_color: "#E7C36A",
    message: { fr: "🌙 Ramadan karim ! Découvrez nos horaires et nos offres du mois.", ar: "🌙 رمضان كريم! اكتشفوا مواعيدنا وعروضنا لهذا الشهر.", en: "🌙 Ramadan Kareem! Check our hours and offers this month." } },
  eid: { emoji: "🐑", background_color: "#0F4C45", foreground_color: "#FFFFFF", label_color: "#E9C77B", accent_color: "#E9C77B",
    message: { fr: "✨ Aïd mabrouk ! Toute l'équipe vous souhaite une belle fête.", ar: "✨ عيدكم مبروك! كل الفريق يتمنى لكم عيداً سعيداً.", en: "✨ Eid Mubarak from the whole team!" } },
  valentine: { emoji: "💝", background_color: "#FCE4EC", foreground_color: "#4A1426", label_color: "#B4235A", accent_color: "#B4235A",
    message: { fr: "💝 Saint-Valentin : faites-vous plaisir, ou faites plaisir !", ar: "💝 عيد الحب: دلّلوا أنفسكم أو من تحبون!", en: "💝 Valentine's Day: treat yourself, or someone you love!" } },
  summer: { emoji: "☀️", background_color: "#0B5F8A", foreground_color: "#FFFFFF", label_color: "#FFD36E", accent_color: "#FFD36E",
    message: { fr: "☀️ Bel été ! On vous attend.", ar: "☀️ صيف سعيد! في انتظاركم.", en: "☀️ Have a great summer! See you soon." } },
};

export const isSeasonId = (v: unknown): v is SeasonId => typeof v === "string" && (SEASON_IDS as readonly string[]).includes(v);

/** Banner path (served from /public): with the greeting, or plain art to draw stamps over. */
export const seasonBanner = (id: SeasonId, plain = false) => `/seasons/${id}${plain ? "-bg" : ""}.png`;

/** Today's date (YYYY-MM-DD) in Tunisia, where every period is expressed. */
export function tunisToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export type SeasonFields = { season_theme?: string | null; season_starts?: string | null; season_ends?: string | null; season_message?: string | null };

/** The theme shown today, if one is scheduled and the date is inside its period (both days included). */
export function activeSeason(d: SeasonFields | null | undefined, now = new Date()): SeasonId | null {
  if (!d || !isSeasonId(d.season_theme) || !d.season_starts || !d.season_ends) return null;
  const today = tunisToday(now);
  return d.season_starts <= today && today <= d.season_ends ? d.season_theme : null;
}

/** The merchant's design with today's seasonal colours on top (or unchanged outside a season). */
export function withSeason<T extends Partial<Colors> & SeasonFields>(d: T | null, now = new Date()): (T & { season: SeasonId | null }) | null {
  if (!d) return null;
  const s = activeSeason(d, now);
  if (!s) return { ...d, season: null };
  const { background_color, foreground_color, label_color, accent_color } = SEASONS[s];
  return { ...d, background_color, foreground_color, label_color, accent_color, season: s };
}

/** Message shown on the pass (and as the lock-screen notification on iPhone) while the season is on. */
export function seasonMessage(d: SeasonFields | null | undefined, locale: string, now = new Date()) {
  const s = activeSeason(d, now);
  if (!s) return null;
  const custom = d?.season_message?.trim();
  if (custom) return custom;
  const l = locale === "ar" || locale === "en" ? locale : "fr";
  return SEASONS[s].message[l];
}

/** Approximate Islamic dates (they depend on the moon sighting: the merchant adjusts). Gregorian [start, end]. */
const LUNAR: Record<"ramadan" | "eid", [string, string][]> = {
  ramadan: [["2027-02-07", "2027-03-09"], ["2028-01-27", "2028-02-25"], ["2029-01-15", "2029-02-13"]],
  eid: [["2027-03-08", "2027-03-14"], ["2028-02-25", "2028-03-02"], ["2029-02-13", "2029-02-19"]],
};

/** A sensible next period for a theme, as of `today` (YYYY-MM-DD). */
export function suggestedPeriod(id: SeasonId, today = tunisToday()): { starts: string; ends: string } {
  const y = Number(today.slice(0, 4));
  const pick = (f: (year: number) => [string, string]) => [f(y - 1), f(y), f(y + 1)].find((a) => a[1] >= today)!;
  const [starts, ends] =
    id === "newyear" ? pick((yr) => [`${yr}-12-20`, `${yr + 1}-01-02`])
    : id === "valentine" ? pick((yr) => [`${yr}-02-07`, `${yr}-02-14`])
    : id === "summer" ? pick((yr) => [`${yr}-07-01`, `${yr}-08-31`])
    : (LUNAR[id].find(([, e]) => e >= today) ?? LUNAR[id][LUNAR[id].length - 1]!);
  // already started: begin today
  return { starts: starts < today ? today : starts, ends };
}
