/**
 * Ready-made card templates: 20 per business field. A template = a colour theme × a progress style (see styles.ts),
 * with the number of steps and the reward that suit the field. A new merchant picks one and gets a finished card.
 */
import { mix } from "./styles-draw";
import type { Pal } from "./styles";

type Theme = { fr: string; ar: string; bg: string; fg: string; accent: string; label: string; glow?: string };
type StyleInfo = { fr: string; ar: string; n: number; cols?: string[] | "theme" };
type Extra = Pick<Pal, "cols" | "liquid" | "foam" | "bean">;
type Field = { fr: string; ar: string; reward: string; unit: string; pool: string[]; themes: string[]; over: Record<string, { reward?: string; unit?: string; x?: Extra }> };
export type CardTemplate = {
  id: string; field: string; style: string; theme: string; name: { fr: string; ar: string }; steps: number; reward: string; unit: string;
  colors: { bg: string; fg: string; accent: string; label: string };
  /** stored with the design (card_designs.progress_colors): glow + the style's own colours */
  extra: Extra & { glow?: string };
};
const T = (fr: string, ar: string, bg: string, fg: string, accent: string, label: string, glow?: string): Theme => ({ fr, ar, bg, fg, accent, label, glow });
export const THEMES: Record<string, Theme> = {
  noiror: T('Noir & Or', 'أسود وذهبي', '#111012', '#F7EFDF', '#D8B56E', '#D8B56E', '#2A2416'),
  minuit: T('Minuit', 'منتصف الليل', '#14213D', '#FBF6EA', '#E9C87C', '#9FB4E8', '#22386A'),
  espresso: T('Espresso', 'إسبريسو', '#2A1B14', '#F7EBDD', '#C98A4B', '#E2B98A', '#45291B'),
  foret: T('Forêt', 'الغابة', '#1F3B2A', '#FBF3E2', '#F6C453', '#F2B872', '#2C5A3E'),
  emeraude: T('Émeraude', 'زمرّد', '#0E4B3B', '#FBF3DF', '#E3BE6B', '#E3BE6B', '#17695A'),
  ocean: T('Océan', 'المحيط', '#0F3D5E', '#FFFFFF', '#D7F03C', '#7FD3F7', '#16567F'),
  royal: T('Bleu Royal', 'أزرق ملكي', '#1E4FA0', '#FFFFFF', '#F7941D', '#FFD9A8', '#2B66C4'),
  carbone: T('Carbone', 'كربون', '#15171C', '#FFFFFF', '#C6F36B', '#C6F36B', '#23272F'),
  bordeaux: T('Bordeaux', 'عنّابي', '#4A1220', '#FBEDE6', '#F2B880', '#F2B880', '#6A1B2E'),
  prune: T('Prune', 'بنفسجي غامق', '#2E1A47', '#F6EEFF', '#E0B3FF', '#C9A6F2', '#46286B'),
  marine: T('Marine', 'كحلي', '#12233F', '#FFFFFF', '#E5483B', '#F4B8B0', '#1D3760'),
  braise: T('Braise', 'جمر', '#1C1C1E', '#FFFFFF', '#FF6B2C', '#FFB38F', '#2E2A28'),
  nuitrose: T('Nuit Rose', 'ليل وردي', '#0C0B0D', '#FBEFF1', '#F2B8C6', '#F2B8C6', '#2A1A20'),
  brique: T('Brique', 'قرميدي', '#8A2F1E', '#FFF1E3', '#FFD08A', '#FFD9B0', '#A63D28'),
  creme: T('Crème', 'كريمي', '#FBF1E6', '#3B2414', '#D9482B', '#A5673F'),
  sable: T('Sable', 'رملي', '#EAD9B9', '#3F2616', '#6B3F1F', '#7A4A25'),
  rose: T('Rose Poudré', 'وردي', '#FBE7EE', '#4A1730', '#E0447C', '#B0486A'),
  lilas: T('Lilas', 'ليلكي', '#F1E8F6', '#3D2456', '#B07CD8', '#8A5FB5'),
  menthe: T('Menthe', 'نعناع', '#DFF0E2', '#27432F', '#4E8A5E', '#4E8A5E'),
  ciel: T('Ciel', 'سماوي', '#DDF0FB', '#17344D', '#F25C8A', '#2D7FB8'),
  soleil: T('Soleil', 'شمس', '#FFD23F', '#2B1A0E', '#D9482B', '#8A3A12'),
  sidibou: T('Bleu & Blanc', 'أزرق وأبيض', '#F6FAFD', '#12305A', '#1E5AA8', '#1E5AA8'),
  peche: T('Pêche', 'خوخي', '#FFE3D3', '#4B2416', '#E8602E', '#B8532F'),
  nude: T('Nude', 'نود', '#F3E4DA', '#4A2F27', '#B9735A', '#9A6A58'),
  violette: T('Violette', 'بنفسجي', '#EDE3FB', '#33205E', '#8A63DD', '#7C57C8'),
  citron: T('Citron Vert', 'ليموني', '#F1F8D4', '#2F3B12', '#7FA61A', '#6E8F1C'),
  bonbon: T('Bonbon', 'بونبون', '#FF9DBB', '#4A1730', '#5A2A1A', '#7A1F45'),
  mono: T('Noir & Blanc', 'أبيض وأسود', '#FFFFFF', '#111111', '#111111', '#6B7280'),
  lagon: T('Lagon', 'تركوازي', '#D8F3F0', '#0F3F3C', '#0FA39A', '#0F7F78'),
  corail: T('Corail', 'مرجاني', '#FF6F59', '#FFFFFF', '#FFE08A', '#FFE3DC', '#FF8A76'),
};
// label, default number of steps, colour set (null = from the theme)
const S = (fr: string, ar: string, n: number, cols?: string[] | "theme"): StyleInfo => ({ fr, ar, n, cols });
export const STYLE_INFO: Record<string, StyleInfo> = {
  fill: S('Le verre', 'الكأس يتعبّى', 8), slices: S('La pizza', 'البيتزا تكمل', 8), stack: S('Le burger', 'البرغر ينبني', 6), nails: S('Les ongles', 'الأظافر تنصبغ', 10, 'theme'),
  plates: S('La barre', 'البار والأوزان', 10, ['#C6F36B', '#FF5A1F', '#3BA7FF', '#FFD23F', '#F1F3F5']), tube: S('Les balles', 'علبة الكرات', 8), petals: S('Le lotus', 'اللوتس تفتح', 9), pole: S('L’enseigne', 'عمود الحلاق', 10),
  tiers: S('Le gâteau', 'الكيكة تعلى', 5, ['#8A63DD', '#F06595', '#F6A8C6', '#FBD27A', '#8ED3C7']), road: S('La route', 'الطريق للهدية', 8), lashes: S('Les cils', 'الرموش', 9), moons: S('La lune', 'القمر يكمل', 8),
  bottle: S('Le flacon', 'قنينة العطر', 8), jar: S('Le bocal', 'المرطبان يتعبّى', 8), tea: S('Le thé', 'كاس التاي', 8), shaker: S('Le shaker', 'الشيكر', 8), polish: S('Le vernis', 'قنينة المناكير', 8),
  scoops: S('Les boules', 'كرات الآيس كريم', 10, ['#F7A8C0', '#FBE7A1', '#B5DDA4', '#8C5A3C', '#C9A6F2', '#F6B26B']), skewer: S('La brochette', 'سيخ المشاوي', 8, ['#9A4A2A', '#5FA84F', '#D9482B', '#8A4FA8']),
  sushi: S('Le plateau', 'طبق السوشي', 8, ['#F2734A', '#F6B13C', '#5FA84F', '#E5483B', '#F7A8C0']), table: S('La table', 'الطاولة', 8, ['#D9482B', '#F6B13C', '#5FA84F', '#E8602E', '#C98A4B']),
  bouquet: S('Le bouquet', 'باقة الورد', 8, ['#F06595', '#F7941D', '#E5483B', '#B07CD8', '#F6B13C']), blister: S('La plaquette', 'علبة الحبوب', 10, ['#1FA37A', '#3BA7FF', '#F06595', '#F6B13C', '#8A63DD']),
  hangers: S('Le portant', 'الملابس على الشمّاعة', 8, 'theme'), books: S('L’étagère', 'رفّ الكتب', 8, ['#D9482B', '#F6B13C', '#3E8A6B', '#3B6FB8', '#8A63DD', '#C9623D']), paws: S('Les pattes', 'آثار الأقدام', 8),
  stones: S('Les galets', 'الحجارة المتوازنة', 8, 'theme'), stairs: S('Les marches', 'الدرج للكأس', 8), garland: S('La guirlande', 'حبل الأنوار', 8, ['#F7941D', '#E5483B', '#3BA7FF', '#C6F36B', '#F06595']),
  battery: S('La batterie', 'البطارية تتشحن', 10), gauge: S('Le compteur', 'العدّاد', 8), constellation: S('Les étoiles', 'النجوم تتوصل', 8), honeycomb: S('Les alvéoles', 'خلايا العسل', 8), comb: S('Le peigne', 'المشط', 10), ring: S('L’anneau', 'الحلقة تسكّر', 10), court: S('Le terrain', 'الملعب', 8),
};
// field: label, default reward, unit, style pool (most typical first), themes, per-style overrides {reward, unit, x}
const F = (fr: string, ar: string, reward: string, unit: string, pool: string[], themes: string[], over: Field["over"] = {}): Field => ({ fr, ar, reward, unit, pool, themes, over });
export const FIELDS: Record<string, Field> = {
  restaurant: F('Restaurant', 'مطاعم', 'Un plat offert', 'REPAS', ['table', 'skewer', 'garland', 'tea', 'ring', 'sushi', 'road'], ['foret', 'creme', 'bordeaux', 'noiror', 'sidibou', 'brique', 'sable', 'minuit', 'peche', 'emeraude', 'mono'], { tea: { reward: 'Un thé offert', x: { liquid: '#B5651D', foam: '#E7C48F' } }, skewer: { reward: 'Une grillade offerte' }, sushi: { reward: 'Un plateau offert' } }),
  fastfood: F('Pizza · Burger · Sandwich', 'بيتزا وبرغر وساندويتش', 'Un menu offert', 'MENUS', ['slices', 'stack', 'skewer', 'fill', 'battery', 'ring', 'road'], ['soleil', 'foret', 'braise', 'creme', 'brique', 'marine', 'corail', 'carbone', 'peche', 'royal', 'mono'], { slices: { reward: 'Une pizza offerte', unit: 'PARTS' }, stack: { reward: 'Un burger offert' }, fill: { reward: 'Une boisson offerte', x: { liquid: '#C2410C' } }, skewer: { reward: 'Un sandwich offert' } }),
  cafe: F('Café · Salon de thé', 'مقاهي وصالونات شاي', 'Un café offert', 'CAFÉS', ['fill', 'jar', 'tea', 'garland', 'ring', 'constellation', 'road'], ['espresso', 'creme', 'sable', 'foret', 'minuit', 'peche', 'noiror', 'nude', 'emeraude', 'brique', 'mono'], { fill: { x: { liquid: '#7A4A26', foam: '#F1DEC3' } }, jar: { x: { liquid: '#8A5A30', bean: '#4A2A14' } }, tea: { reward: 'Un thé offert', x: { liquid: '#B5651D', foam: '#E7C48F' } } }),
  glacier: F('Glacier · Jus · Crêpes', 'آيس كريم وعصائر وكريب', 'Une glace offerte', 'VISITES', ['scoops', 'fill', 'garland', 'honeycomb', 'ring', 'tiers', 'road'], ['ciel', 'rose', 'bonbon', 'citron', 'violette', 'peche', 'lagon', 'corail', 'soleil', 'menthe', 'creme'], { fill: { reward: 'Un jus offert', x: { liquid: '#F7941D', foam: '#FFE0A8' } }, honeycomb: { reward: 'Une gaufre offerte' }, tiers: { reward: 'Une crêpe offerte' } }),
  bakery: F('Boulangerie · Pâtisserie', 'مخابز وحلويات', 'Une pâtisserie offerte', 'VISITES', ['tiers', 'honeycomb', 'jar', 'garland', 'fill', 'ring', 'road'], ['sable', 'rose', 'creme', 'espresso', 'violette', 'sidibou', 'noiror', 'peche', 'emeraude', 'menthe', 'bordeaux'], { tiers: { reward: 'Un gâteau offert', unit: 'ÉTAGES' }, honeycomb: { reward: 'Une boîte de douceurs offerte', x: { cols: ['#F2B134'] } }, jar: { reward: 'Un sachet de biscuits offert', x: { liquid: '#E0A458', bean: '#8A5A30' } }, fill: { reward: 'Un café + croissant offerts', x: { liquid: '#7A4A26', foam: '#F1DEC3' } } }),
  barber: F('Barbier · Coiffeur hommes', 'حلاقة رجال', 'Coupe offerte', 'COUPES', ['pole', 'comb', 'ring', 'stairs', 'road', 'battery', 'constellation'], ['marine', 'noiror', 'carbone', 'sable', 'emeraude', 'braise', 'mono', 'bordeaux', 'minuit', 'creme', 'brique']),
  beauty: F('Coiffure · Ongles · Cils · Beauté', 'تجميل وأظافر ورموش', 'Un soin offert', 'VISITES', ['nails', 'polish', 'lashes', 'petals', 'bottle', 'bouquet', 'moons', 'ring'], ['rose', 'nuitrose', 'nude', 'lilas', 'noiror', 'peche', 'prune', 'violette', 'menthe', 'bordeaux', 'mono'], { nails: { reward: 'Pose gel offerte', unit: 'ONGLES' }, polish: { reward: 'Manucure offerte' }, lashes: { reward: 'Remplissage offert' }, bottle: { reward: 'Brushing offert' } }),
  gym: F('Salle de sport · CrossFit', 'جيم وكروس فيت', 'Une séance offerte', 'SÉANCES', ['plates', 'shaker', 'battery', 'stairs', 'gauge', 'ring', 'road'], ['carbone', 'braise', 'marine', 'royal', 'mono', 'ocean', 'noiror', 'corail', 'minuit', 'citron', 'brique'], { shaker: { reward: 'Un shake offert' } }),
  pilates: F('Pilates · Yoga · Danse', 'بيلاتس ويوغا ورقص', 'Une séance offerte', 'SÉANCES', ['petals', 'stones', 'moons', 'constellation', 'ring', 'bouquet', 'road'], ['lilas', 'nude', 'menthe', 'rose', 'minuit', 'lagon', 'prune', 'peche', 'sable', 'violette', 'emeraude']),
  padel: F('Padel · Tennis · Foot', 'بادل وتنس وكرة', 'Une heure offerte', 'MATCHS', ['tube', 'court', 'stairs', 'battery', 'ring', 'gauge', 'road'], ['ocean', 'carbone', 'royal', 'foret', 'marine', 'citron', 'braise', 'lagon', 'minuit', 'mono', 'corail']),
  carwash: F('Lavage auto · Garage', 'مغسلة سيارات وكراج', 'Un lavage offert', 'LAVAGES', ['road', 'gauge', 'fill', 'battery', 'ring', 'constellation', 'stairs'], ['royal', 'carbone', 'ocean', 'marine', 'braise', 'lagon', 'mono', 'minuit', 'ciel', 'soleil', 'noiror'], { fill: { x: { liquid: '#3BA7FF', foam: '#FFFFFF' } } }),
  spa: F('Spa · Hammam · Massage', 'سبا وحمّام ومساج', 'Un soin offert', 'SOINS', ['moons', 'stones', 'petals', 'bottle', 'tea', 'constellation', 'ring'], ['minuit', 'nude', 'emeraude', 'sidibou', 'sable', 'prune', 'lagon', 'noiror', 'lilas', 'menthe', 'brique'], { tea: { reward: 'Un hammam offert', x: { liquid: '#B5651D', foam: '#E7C48F' } }, bottle: { reward: 'Un massage offert' } }),
  parfum: F('Parfumerie · Cosmétique', 'عطور ومستحضرات تجميل', 'Un cadeau offert', 'ACHATS', ['bottle', 'bouquet', 'constellation', 'ring', 'polish', 'moons', 'petals'], ['noiror', 'rose', 'prune', 'nude', 'bordeaux', 'minuit', 'lilas', 'mono', 'emeraude', 'peche', 'nuitrose'], { bottle: { reward: 'Un parfum offert' } }),
  fleuriste: F('Fleuriste · Cadeaux', 'ورد وهدايا', 'Un bouquet offert', 'ACHATS', ['bouquet', 'petals', 'garland', 'ring', 'constellation', 'road', 'honeycomb'], ['menthe', 'rose', 'creme', 'foret', 'lilas', 'peche', 'emeraude', 'violette', 'sable', 'bordeaux', 'mono']),
  pharmacie: F('Pharmacie · Parapharmacie', 'صيدلية وبارافارماسي', 'Un produit offert', 'ACHATS', ['blister', 'bottle', 'ring', 'stairs', 'petals', 'road', 'battery'], ['lagon', 'menthe', 'sidibou', 'mono', 'emeraude', 'ciel', 'creme', 'royal', 'citron', 'nude', 'foret']),
  mode: F('Mode · Chaussures · Boutique', 'ملابس وأحذية وبوتيك', 'Un article offert', 'ACHATS', ['hangers', 'ring', 'constellation', 'garland', 'stairs', 'road', 'battery'], ['mono', 'noiror', 'nude', 'rose', 'marine', 'sable', 'bordeaux', 'prune', 'creme', 'carbone', 'corail']),
  librairie: F('Librairie · Papeterie · Jeux', 'مكتبة وقرطاسية وألعاب', 'Un livre offert', 'ACHATS', ['books', 'ring', 'stairs', 'constellation', 'garland', 'road', 'battery'], ['creme', 'marine', 'sable', 'foret', 'bordeaux', 'ciel', 'minuit', 'mono', 'peche', 'emeraude', 'violette']),
  animalerie: F('Animalerie · Vétérinaire · Toilettage', 'حيوانات أليفة وبيطري', 'Un toilettage offert', 'VISITES', ['paws', 'jar', 'ring', 'road', 'stairs', 'garland', 'battery'], ['sable', 'lagon', 'creme', 'foret', 'ciel', 'peche', 'marine', 'citron', 'mono', 'violette', 'brique'], { jar: { reward: 'Un sachet de friandises offert', x: { liquid: '#D9A66C', bean: '#8A5A30' } } }),
  pressing: F('Pressing · Laverie · Couture', 'مصبغة وغسيل وخياطة', 'Un nettoyage offert', 'PASSAGES', ['hangers', 'ring', 'road', 'gauge', 'fill', 'battery', 'stairs'], ['ciel', 'sidibou', 'mono', 'lagon', 'marine', 'menthe', 'royal', 'creme', 'lilas', 'ocean', 'nude'], { fill: { x: { liquid: '#3BA7FF', foam: '#FFFFFF' } } }),
  epicerie: F('Épicerie · Supérette · Primeur', 'بقالة وسوبرات وخضار', 'Un bon d’achat offert', 'ACHATS', ['jar', 'honeycomb', 'ring', 'road', 'stairs', 'garland', 'battery'], ['foret', 'creme', 'soleil', 'menthe', 'brique', 'sable', 'royal', 'citron', 'mono', 'peche', 'emeraude'], { jar: { x: { liquid: '#E8602E', bean: '#8A2F1E' } }, honeycomb: { x: { cols: ['#F2B134'] } } }),
  autre: F('Autre commerce', 'مجالات أخرى', 'Un cadeau offert', 'VISITES', ['ring', 'road', 'stairs', 'garland', 'constellation', 'battery', 'gauge', 'honeycomb'], ['mono', 'noiror', 'royal', 'creme', 'carbone', 'rose', 'foret', 'minuit', 'corail', 'lagon', 'sable']),
};
export const FIELD_IDS = Object.keys(FIELDS);
/** The business type chosen at sign-up → the field whose templates open first. */
export const FIELD_FOR_INDUSTRY: Record<string, string> = { cafe: "cafe", restaurant: "restaurant", bakery: "bakery", beauty: "beauty", retail: "mode", fitness: "gym", grocery: "epicerie", other: "autre" };

const themeCols = (t: Theme) => [t.accent, mix(t.accent, "#ffffff", 0.35), mix(t.accent, "#000000", 0.22), mix(t.accent, t.label, 0.6)];

function build(id: string, count = 20): CardTemplate[] {
  const fl = FIELDS[id];
  if (!fl) return [];
  const out: CardTemplate[] = [];
  const seen = new Set<string>();
  let ti = 0;
  // walk the field's styles in turn, giving each the next theme it has not been paired with yet
  for (let i = 0; out.length < count && i < 400; i++) {
    const style = fl.pool[i % fl.pool.length]!;
    let theme: string | undefined;
    for (let j = 0; j < fl.themes.length; j++) {
      const c = fl.themes[(ti + j) % fl.themes.length]!;
      if (!seen.has(style + c)) { theme = c; ti = (ti + j + 1) % fl.themes.length; break; }
    }
    if (!theme) continue;
    seen.add(style + theme);
    const t = THEMES[theme]!, info = STYLE_INFO[style]!, o = fl.over[style] ?? {};
    const cols = Array.isArray(info.cols) ? info.cols : themeCols(t);
    out.push({
      id: `${id}-${style}-${theme}`, field: id, style, theme, name: { fr: `${t.fr} · ${info.fr}`, ar: `${info.ar} · ${t.ar}` },
      steps: info.n, reward: o.reward ?? fl.reward, unit: o.unit ?? fl.unit,
      colors: { bg: t.bg, fg: t.fg, accent: t.accent, label: t.label },
      extra: { ...(t.glow ? { glow: t.glow } : {}), cols, ...o.x },
    });
  }
  return out;
}

const cache = new Map<string, CardTemplate[]>();
export function templatesFor(field: string): CardTemplate[] {
  if (!Object.hasOwn(FIELDS, field)) return [];
  if (!cache.has(field)) cache.set(field, build(field));
  return cache.get(field)!;
}
export function templateById(id: string): CardTemplate | null {
  const field = id.split("-")[0] ?? "";
  return templatesFor(field).find((t) => t.id === id) ?? null;
}
