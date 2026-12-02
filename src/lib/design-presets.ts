/** Wallet colour themes: background, text, labels, accent. Shared by the card and coupon designers. */
export const PRESETS: { name: string; c: [string, string, string, string] }[] = [
  { name: "VAYRO", c: ["#101828", "#FFFFFF", "#C6F36B", "#C6F36B"] },
  { name: "Lime", c: ["#C6F36B", "#101828", "#101828", "#101828"] },
  { name: "Espresso", c: ["#2B1D16", "#F6EDE3", "#E0B07A", "#E0B07A"] },
  { name: "Rose", c: ["#FCE7EC", "#4A1426", "#B4235A", "#B4235A"] },
  { name: "Ocean", c: ["#0B3B5C", "#FFFFFF", "#7FD1FF", "#7FD1FF"] },
  { name: "Ivory", c: ["#FAF7F0", "#1B1B1B", "#8A6D3B", "#1B1B1B"] },
];


/** On a partner's domain the two platform themes ("VAYRO" navy + lime, "Lime") become the partner's own colours. */
export function presetsFor(brand: { partner: boolean; name: string; primary: string; accent: string }, themeOf: (p: string, a: string) => Record<string, string>) {
  if (!brand.partner) return PRESETS;
  const v = themeOf(brand.primary, brand.accent);
  const dark = v["--color-ink-900"]!, accent = v["--color-lime-300"]!;
  return [{ name: brand.name, c: [dark, "#FFFFFF", accent, accent] as [string, string, string, string] }, { name: `${brand.name} 2`, c: [accent, dark, dark, dark] as [string, string, string, string] }, ...PRESETS.slice(2)];
}
