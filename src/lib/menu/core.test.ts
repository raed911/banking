import { describe, expect, it } from "vitest";
import {
  canMoveTo, defaultSelection, dishKey, formatTnd, makeId, nextStatus, openTables, orderTotal, parseOptions, parseTnd, pickText,
  resolveSelection, tableBill, tableUrl, unitPrice, type MenuGroup,
} from "./core";
import { DEMO_DISHES, isMenuAssetUrl, libraryAsset, MENU_LIBRARY } from "./library";

const pizza: MenuGroup[] = [
  { id: "size", title: { fr: "Taille" }, min: 1, max: 1, choices: [
    { id: "m", name: { fr: "Moyenne" }, price: 0, default: true }, { id: "l", name: { fr: "Grande" }, price: 9000 },
  ] },
  { id: "extras", title: { fr: "Suppléments" }, min: 0, max: 2, choices: [
    { id: "burrata", name: { fr: "Burrata" }, price: 8000 }, { id: "mush", name: { fr: "Champignons" }, price: 2000 }, { id: "olives", name: { fr: "Olives" }, price: 1500 },
  ] },
];

describe("menu pricing (mirror of menu_place_order)", () => {
  it("starts required groups on their default choice", () => {
    expect(defaultSelection(pizza)).toEqual(["size:m"]);
    const noDefault: MenuGroup = { id: "cook", title: { fr: "Cuisson" }, min: 1, max: 1, choices: [{ id: "a", name: { fr: "A" }, price: 0 }, { id: "b", name: { fr: "B" }, price: 0 }] };
    expect(defaultSelection([noDefault])).toEqual(["cook:a"]);
  });
  it("adds option prices to the dish price", () => {
    expect(unitPrice(30000, pizza, ["size:l", "extras:burrata"])).toBe(47000);
    expect(unitPrice(30000, pizza, [])).toBe(30000);
  });
  it("fills a required group left short and ignores unknown choices", () => {
    const r = resolveSelection(pizza, ["size:xxl", "nope:x"]);
    expect(r.ok && r.picked.map((p) => p.choice.id)).toEqual(["m"]);
  });
  it("refuses more choices than a group allows", () => {
    expect(resolveSelection(pizza, ["extras:burrata", "extras:mush", "extras:olives"])).toEqual({ ok: false, error: "too_many_choices", group: "extras" });
    expect(unitPrice(30000, pizza, ["size:m", "size:l"])).toBeNull();
  });
  it("never prices below zero", () => {
    const discount: MenuGroup[] = [{ id: "d", title: { fr: "Remise" }, min: 0, max: 1, choices: [{ id: "x", name: { fr: "-50" }, price: -50000 }] }];
    expect(unitPrice(10000, discount, ["d:x"])).toBe(0);
  });
  it("totals an order like the database (quantities capped at 20)", () => {
    const dishes = [{ key: "pizza", price: 30000, options: pizza }, { key: "tea", price: 4500, options: [] }];
    expect(orderTotal(dishes, [{ key: "pizza", qty: 2, opts: ["size:l", "extras:burrata"] }, { key: "tea", qty: 1 }])).toBe(98500);
    expect(orderTotal(dishes, [{ key: "tea", qty: 500 }])).toBe(90000);
    expect(orderTotal(dishes, [{ key: "gone", qty: 1 }])).toBeNull();
  });
});

describe("option validation", () => {
  it("accepts well-formed groups and drops false defaults", () => {
    const parsed = parseOptions(JSON.stringify([{ ...pizza[0], choices: [{ id: "m", name: { fr: "M", ar: "" }, price: 0, default: false }] }]));
    expect(parsed).toEqual([{ id: "size", title: { fr: "Taille" }, min: 1, max: 1, choices: [{ id: "m", name: { fr: "M" }, price: 0 }] }]);
  });
  it("refuses bad shapes", () => {
    expect(parseOptions("not json")).toBeNull();
    expect(parseOptions(JSON.stringify([{ ...pizza[0], min: 2 }]))).toBeNull(); // min > max
    expect(parseOptions(JSON.stringify([pizza[0], pizza[0]]))).toBeNull(); // same group twice
    expect(parseOptions(JSON.stringify([{ ...pizza[0], choices: [{ id: "m", name: { fr: "M" }, price: 1.5 }] }]))).toBeNull(); // fractions of millimes
    expect(parseOptions(JSON.stringify([{ ...pizza[0], title: {} }]))).toBeNull(); // no title
    expect(parseOptions(JSON.stringify([{ ...pizza[0], id: "Size!" }]))).toBeNull();
    expect(parseOptions("[]")).toEqual([]);
  });
  it("the example dishes are valid", () => {
    for (const d of DEMO_DISHES) expect(parseOptions(JSON.stringify(d.options)), d.key).not.toBeNull();
    for (const d of DEMO_DISHES) expect(MENU_LIBRARY.some((l) => l.key === d.key), d.key).toBe(true);
  });
});

describe("helpers", () => {
  it("parses and formats dinars in millimes", () => {
    expect(parseTnd("12,5")).toBe(12500);
    expect(parseTnd(" 4.500 ")).toBe(4500);
    expect(parseTnd("")).toBeNull();
    expect(parseTnd("12.3456")).toBeNaN();
    expect(parseTnd("abc")).toBeNaN();
    expect(formatTnd(12500)).toBe("12.5");
    expect(formatTnd(4000)).toBe("4");
  });
  it("makes unique keys and ids", () => {
    expect(dishKey({ fr: "Crêpe Nutella" }, [])).toBe("crepe-nutella");
    expect(dishKey({ fr: "Crêpe Nutella" }, ["crepe-nutella"])).toBe("crepe-nutella-2");
    expect(dishKey({ ar: "كسكسي" }, [])).toBe("plat");
    expect(makeId("Grande taille", ["grande-taille"])).toBe("grande-taille-2");
    expect(makeId("حجم", [])).toBe("x");
  });
  it("picks a text in the guest's language with fallbacks", () => {
    expect(pickText({ fr: "Thé", ar: "تاي" }, "ar")).toBe("تاي");
    expect(pickText({ ar: "تاي" }, "en")).toBe("تاي");
    expect(pickText(null)).toBe("");
  });
  it("moves orders forward only", () => {
    expect(nextStatus("new")).toBe("confirmed");
    expect(nextStatus("served")).toBe("paid");
    expect(nextStatus("paid")).toBeNull();
    expect(canMoveTo("new", "preparing")).toBe(true);
    expect(canMoveTo("preparing", "confirmed")).toBe(false);
    expect(canMoveTo("served", "cancelled")).toBe(false);
    expect(canMoveTo("paid", "served")).toBe(false);
  });
  it("builds a table's bill from its open orders", () => {
    const item = (opts: string[], price: number, qty = 1) => ({ dish_key: "pizza", name: { fr: "Pizza" }, qty, unit_price_millimes: price, options: opts.map((o) => ({ name: { fr: o } })) });
    const orders = [
      { table_no: 4, status: "served" as const, total_millimes: 77000, items: [item(["Grande"], 39000), item(["Moyenne"], 30000), { dish_key: "tea", name: { fr: "Thé" }, qty: 2, unit_price_millimes: 4000, options: [] }] },
      { table_no: 4, status: "new" as const, total_millimes: 39000, items: [item(["Grande"], 39000)] },
      { table_no: 4, status: "paid" as const, total_millimes: 10000, items: [item([], 10000)] },
      { table_no: 2, status: "cancelled" as const, total_millimes: 5000, items: [] },
    ];
    const b = tableBill(orders, 4);
    expect(b.orders).toBe(2);
    expect(b.total).toBe(116000);
    expect(b.lines).toEqual([
      { name: "Pizza", opts: "Grande", qty: 2, total: 78000 },
      { name: "Pizza", opts: "Moyenne", qty: 1, total: 30000 },
      { name: "Thé", opts: "", qty: 2, total: 8000 },
    ]);
    expect(openTables(orders)).toEqual([4]);
  });
  it("links tables and library assets", () => {
    expect(tableUrl("https://vayrocard.company/", "chez-a", 5)).toBe("https://vayrocard.company/m/chez-a?t=5");
    const a = libraryAsset("https://x.supabase.co", "pizza");
    expect(a.model_url).toBe("https://x.supabase.co/storage/v1/object/public/menu-assets/library/models/pizza.glb");
    expect(isMenuAssetUrl("https://x.supabase.co", a.image_url)).toBe(true);
    expect(isMenuAssetUrl("https://x.supabase.co", "https://evil.example/x.glb")).toBe(false);
  });
});
