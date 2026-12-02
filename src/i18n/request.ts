import { getRequestConfig } from "next-intl/server";
import { cookies, headers } from "next/headers";
import { defaultLocale, isLocale, LOCALE_COOKIE, locales, type Locale } from "./config";
import { getBrand } from "@/lib/brand";

type Value = string | Value[] | { [k: string]: Value };
function rebrand(v: Value, name: string, top = true): Value {
  if (typeof v === "string") return v.replaceAll("VAYRO", name);
  if (Array.isArray(v)) return v.map((x) => rebrand(x, name, false)); // lists (t.raw) stay lists
  const out: { [k: string]: Value } = {};
  // the partner console talks about VAYRO (the partner's supplier): keep that namespace as is
  for (const [k, x] of Object.entries(v)) out[k] = top && k === "partner" ? x : rebrand(x, name, false);
  return out;
}

function fromAcceptLanguage(header: string | null): Locale | null {
  if (!header) return null;
  for (const part of header.split(",")) {
    const code = part.split(";")[0]?.trim().slice(0, 2).toLowerCase();
    if (code && (locales as readonly string[]).includes(code)) return code as Locale;
  }
  return null;
}

export default getRequestConfig(async () => {
  const cookieLocale = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale: Locale = isLocale(cookieLocale)
    ? cookieLocale
    : fromAcceptLanguage((await headers()).get("accept-language")) ?? defaultLocale;
  const messages = (await import(`../messages/${locale}.json`)).default;
  // white-label: every "VAYRO" in the interface becomes the partner's name
  const brand = await getBrand();
  return {
    locale,
    messages: brand.partnerId ? rebrand(messages, brand.name) : messages,
    timeZone: "Africa/Tunis",
  };
});
