import { describe, expect, it } from "vitest";
import { AFFICHE_ARABIC, AFFICHE_COPY, afficheOffer } from "./copy";

describe("poster copy", () => {
  it("has the same shape in every language", () => {
    const shape = (o: unknown): unknown => (Array.isArray(o) ? o.map(shape) : typeof o === "object" && o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, shape(v)])) : typeof o);
    expect(shape(AFFICHE_COPY.en)).toEqual(shape(AFFICHE_COPY.fr));
  });
  it("counts in the singular and the plural", () => {
    expect(AFFICHE_COPY.fr.unit.stamps(1)).toBe("tampon");
    expect(AFFICHE_COPY.fr.unit.stamps(10)).toBe("tampons");
    expect(AFFICHE_COPY.en.unit.visits(1)).toBe("visit");
    expect(AFFICHE_COPY.en.unit.points(150)).toBe("points");
  });
  it("never uses the words the merchants' clients are not called by", () => {
    const all = JSON.stringify(AFFICHE_COPY) + JSON.stringify(AFFICHE_ARABIC);
    for (const banned of ["حريف", "حرفاء", "كارطة"]) expect(all).not.toContain(banned);
  });
});

describe("afficheOffer", () => {
  const rewards = [
    { name: "Un café offert", cost: 10, is_active: true },
    { name: "Un cookie", cost: 5, is_active: true },
    { name: "Ancien cadeau", cost: 3, is_active: false },
  ];
  it("takes the stamp count and the reward title of the programme", () => {
    expect(afficheOffer({ type: "stamps", stampsRequired: 10, rewardTitle: "  Un café   offert " })).toEqual({ count: 10, title: "Un café offert" });
  });
  it("falls back on the reward given at the last stamp when the programme has no title", () => {
    expect(afficheOffer({ type: "stamps", stampsRequired: 10, rewardTitle: null, rewards })).toEqual({ count: 10, title: "Un café offert" });
    expect(afficheOffer({ type: "visits", stampsRequired: 8, rewardTitle: "", rewards })).toEqual({ count: 8, title: "Un café offert" });
  });
  it("promises nothing precise when nothing is configured", () => {
    expect(afficheOffer({ type: "stamps", stampsRequired: null, rewardTitle: null })).toEqual({ count: 10, title: null });
    expect(afficheOffer({ type: "points", stampsRequired: null, rewardTitle: null, rewards: [] })).toEqual({ count: null, title: null });
  });
  it("shows the cheapest active reward of a points programme with its price", () => {
    expect(afficheOffer({ type: "points", stampsRequired: null, rewardTitle: "Club", rewards })).toEqual({ count: 5, title: "Un cookie" });
    expect(afficheOffer({ type: "points", stampsRequired: null, rewardTitle: "Un dessert offert", rewards: [] })).toEqual({ count: null, title: "Un dessert offert" });
  });
});
