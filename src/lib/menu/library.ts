import type { I18nText, MenuCategory, MenuGroup } from "./core";

/**
 * VAYRO's ready-made 3D dishes, in the public `menu-assets` bucket under library/ (models/<key>.glb + .usdz, img/<key>.webp).
 * The scanned ones are photogrammetry scans published on Sketchfab under CC BY 4.0: their credits must stay visible
 * (the public menu links to /m/credits). The Tunisian ones were drawn in code (no attribution needed).
 */
export type LibraryItem = { key: string; name: I18nText; credit?: { title: string; author: string; url: string } };

export const MENU_LIBRARY: LibraryItem[] = [
  { key: "sushi", name: { fr: "Plateau de sushis", ar: "تشكيلة سوشي", en: "Sushi platter" }, credit: { title: "F010 Sushis", author: "bimage", url: "https://sketchfab.com/3d-models/f010-sushis-c632c81b15fc4b188e437c2fc5bc9b7c" } },
  { key: "burger", name: { fr: "Burger & frites", ar: "برغر مع بطاطا", en: "Burger & fries" }, credit: { title: "Burger", author: "Keith Ito", url: "https://sketchfab.com/3d-models/burger-0d339a3a91304192b4fc8d61ebd48bb1" } },
  { key: "ramen", name: { fr: "Ramen", ar: "رامن", en: "Ramen" }, credit: { title: "Spicy Ramen Noodle", author: "JChing", url: "https://sketchfab.com/3d-models/spicy-ramen-noodle-101c08b5c8534944b43959b142a140b1" } },
  { key: "pizza", name: { fr: "Pizza", ar: "بيتزا", en: "Pizza" }, credit: { title: "Pizza", author: "Rigsters", url: "https://sketchfab.com/3d-models/pizza-40d50989fec1460f8838b608d999ccd0" } },
  { key: "steak", name: { fr: "Steak", ar: "ستيك", en: "Steak" }, credit: { title: "Florence Steak - Fiorentina bistecca", author: "Shahriar Shahrabi", url: "https://sketchfab.com/3d-models/florence-steak-fiorentina-bistecca-969285ae788c41cd914387cecf088708" } },
  { key: "momo", name: { fr: "Raviolis vapeur", ar: "مومو", en: "Momo dumplings" }, credit: { title: "Momo (food)", author: "seirogan", url: "https://sketchfab.com/3d-models/momo-food-c7fca235524a4a62b652da0571ebc824" } },
  { key: "curry", name: { fr: "Curry & riz", ar: "كاري مع رز", en: "Curry & rice" }, credit: { title: "Wagamama chicken raisukaree", author: "alban", url: "https://sketchfab.com/3d-models/wagamama-chicken-raisukaree-26768946304e4d5091c1b78e78b57545" } },
  { key: "cake", name: { fr: "Part de gâteau", ar: "قطعة كيك", en: "Cake slice" }, credit: { title: "Fruit Cake Slice", author: "matousekfoto", url: "https://sketchfab.com/3d-models/fruit-cake-slice-7b9a33386eab4dd986aa0980054ead3c" } },
  { key: "couscous", name: { fr: "Couscous", ar: "كسكسي", en: "Couscous" } },
  { key: "brik", name: { fr: "Brick à l'œuf", ar: "بريك", en: "Brik" } },
  { key: "lablabi", name: { fr: "Lablabi", ar: "لبلابي", en: "Lablabi" } },
  { key: "ojja", name: { fr: "Ojja", ar: "عجة", en: "Ojja" } },
  { key: "makroudh", name: { fr: "Makroudh", ar: "مقروض", en: "Makroudh" } },
  { key: "tea", name: { fr: "Thé à la menthe", ar: "تاي بالنعناع", en: "Mint tea" } },
];

export const MENU_BUCKET = "menu-assets";

export function menuAssetUrl(supabaseUrl: string, path: string) {
  return `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/${MENU_BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** The three links of a library dish (Android/web model, iPhone model, photo). */
export function libraryAsset(supabaseUrl: string, key: string) {
  return {
    model_url: menuAssetUrl(supabaseUrl, `library/models/${key}.glb`),
    ios_model_url: menuAssetUrl(supabaseUrl, `library/models/${key}.usdz`),
    image_url: menuAssetUrl(supabaseUrl, `library/img/${key}.webp`),
  };
}

/** Only links to this project's menu bucket are accepted for photos and models (the site's security policy loads nothing else). */
export function isMenuAssetUrl(supabaseUrl: string, url: string) {
  return url.startsWith(`${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/${MENU_BUCKET}/`) && !url.includes("..");
}

export type DemoDish = {
  key: string; category: MenuCategory; name: I18nText; description: I18nText; price: number; kcal: number; spicy: number; prep: number;
  allergens: string[]; popular: boolean; options: MenuGroup[];
};

const t = (fr: string, ar: string, en: string): I18nText => ({ fr, ar, en });

/** Example dishes a business can add in one click (with their 3D model), to see the menu working before adding its own. */
export const DEMO_DISHES: DemoDish[] = [
  {
    key: "pizza", category: "mains", name: t("Pizza bresaola & roquette", "بيتزا بريزاولا وجرجير", "Bresaola & rocket pizza"),
    description: t("Pâte au feu de bois, tomate, mozzarella, bresaola, roquette.", "عجينة على الحطب، طماطم، موزاريلا، بريزاولا وجرجير.", "Wood-fired base, tomato, mozzarella, bresaola, rocket."),
    price: 30000, kcal: 1100, spicy: 0, prep: 15, allergens: ["gluten", "milk"], popular: true,
    options: [
      { id: "size", title: t("Taille", "الحجم", "Size"), min: 1, max: 1, choices: [
        { id: "m", name: t("Moyenne · 30 cm", "متوسطة · 30 سم", "Medium · 30 cm"), price: 0, default: true },
        { id: "l", name: t("Grande · 40 cm", "كبيرة · 40 سم", "Large · 40 cm"), price: 9000 },
        { id: "xl", name: t("Familiale · 50 cm", "عائلية · 50 سم", "Family · 50 cm"), price: 18000 },
      ] },
      { id: "extras", title: t("Suppléments", "إضافات", "Extras"), min: 0, max: 4, choices: [
        { id: "burrata", name: t("Burrata", "بوراتا", "Burrata"), price: 8000 },
        { id: "mozza", name: t("Supplément mozzarella", "موزاريلا إضافية", "Extra mozzarella"), price: 3000 },
        { id: "mush", name: t("Champignons", "فطر", "Mushrooms"), price: 2000 },
        { id: "olives", name: t("Olives noires", "زيتون أسود", "Black olives"), price: 1500 },
      ] },
    ],
  },
  {
    key: "burger", category: "mains", name: t("Burger bœuf & frites", "برغر لحم مع بطاطا", "Beef burger & fries"),
    description: t("Bœuf grillé, salade, oignon, sauce maison, frites.", "لحم بقري مشوي، سلطة، بصل وصلصة البيت، مع بطاطا مقلية.", "Grilled beef, lettuce, onion, house sauce, with fries."),
    price: 28000, kcal: 950, spicy: 0, prep: 15, allergens: ["gluten", "egg"], popular: true,
    options: [
      { id: "cook", title: t("Cuisson", "درجة الطهي", "Doneness"), min: 1, max: 1, choices: [
        { id: "medium", name: t("À point", "متوسط", "Medium"), price: 0, default: true },
        { id: "well", name: t("Bien cuit", "مطهو جيدًا", "Well done"), price: 0 },
      ] },
      { id: "extras", title: t("Suppléments", "إضافات", "Extras"), min: 0, max: 3, choices: [
        { id: "double", name: t("Double steak", "لحم مضاعف", "Double patty"), price: 9000 },
        { id: "cheddar", name: t("Cheddar", "جبن شيدر", "Cheddar"), price: 2000 },
        { id: "egg", name: t("Œuf", "بيضة", "Egg"), price: 2000 },
      ] },
    ],
  },
  {
    key: "cake", category: "desserts", name: t("Gâteau aux fruits", "كيكة الفواكه", "Fruit cake"),
    description: t("Part de gâteau moelleux aux myrtilles et abricots.", "قطعة كيك طرية بالتوت والمشمش.", "Soft cake slice with blueberries and apricot."),
    price: 12000, kcal: 390, spicy: 0, prep: 3, allergens: ["gluten", "egg"], popular: false,
    options: [
      { id: "extras", title: t("Suppléments", "إضافات", "Extras"), min: 0, max: 2, choices: [
        { id: "icecream", name: t("Boule de glace vanille", "كرة مثلجات فانيليا", "Scoop of vanilla ice cream"), price: 4000 },
        { id: "cream", name: t("Chantilly", "كريمة مخفوقة", "Whipped cream"), price: 2000 },
      ] },
    ],
  },
  {
    key: "sushi", category: "mains", name: t("Plateau de sushis", "تشكيلة سوشي", "Sushi platter"),
    description: t("Nigiri saumon, maki et california rolls, gingembre et wasabi.", "نيغيري سلمون، ماكي وكاليفورنيا رول مع زنجبيل ووسابي.", "Salmon nigiri, maki and california rolls with ginger and wasabi."),
    price: 45000, kcal: 620, spicy: 0, prep: 15, allergens: ["fish", "sesame"], popular: false,
    options: [
      { id: "pieces", title: t("Nombre de pièces", "عدد القطع", "Pieces"), min: 1, max: 1, choices: [
        { id: "16", name: t("16 pièces", "16 قطعة", "16 pieces"), price: 0, default: true },
        { id: "24", name: t("24 pièces", "24 قطعة", "24 pieces"), price: 20000 },
      ] },
    ],
  },
  {
    key: "tea", category: "drinks", name: t("Thé aux pignons", "تاي بالبوفريوة", "Mint tea with pine nuts"),
    description: t("Thé rouge à la menthe, garni de pignons.", "تاي أحمر بالنعناع مع البوفريوة.", "Red mint tea topped with pine nuts."),
    price: 4500, kcal: 120, spicy: 0, prep: 5, allergens: ["nuts"], popular: false, options: [],
  },
];
