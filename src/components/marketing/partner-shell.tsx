import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Mail, Phone } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { LocaleSwitcher } from "@/components/locale-switcher";
import type { Brand } from "@/lib/brand";

/** Readable text on a coloured surface. */
export function onColor(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? "#0B1220" : "#FFFFFF";
}

export const partnerCta = (brand: Brand) => ({ background: `linear-gradient(120deg, ${brand.primary}, ${brand.accent})`, color: onColor(brand.primary) });

/** Header of a white-label partner's public pages. */
export async function PartnerHeader({ brand }: { brand: Brand }) {
  const t = await getTranslations("partnerHome");
  const cta = partnerCta(brand);
  return (
    <header className="sticky top-0 z-20 border-b border-ink-100 bg-white/85 backdrop-blur">
        <div className="container-page flex h-16 items-center justify-between gap-3">
          <Link href="/" aria-label={brand.name} className="shrink-0 whitespace-nowrap"><Logo size={34} /></Link>
          <nav className="flex items-center gap-1 sm:gap-2">
            <Link href="/pricing" className="hidden h-10 items-center rounded-xl px-3 text-sm font-medium text-ink-700 hover:bg-ink-50 sm:inline-flex" data-testid="partner-nav-pricing">{t("pricing")}</Link>
            <LocaleSwitcher />
            <Link href="/login" className="hidden h-10 items-center rounded-xl px-4 text-sm font-medium text-ink-700 hover:bg-ink-50 sm:inline-flex">{t("login")}</Link>
            <Link href="/register" className="inline-flex h-10 items-center whitespace-nowrap rounded-xl px-3 text-sm font-semibold shadow-sm sm:px-4" style={cta}>{t("signup")}</Link>
          </nav>
        </div>
      </header>
  );
}

/** Footer of a white-label partner's public pages: its contacts, never VAYRO. */
export async function PartnerFooter({ brand }: { brand: Brand }) {
  const t = await getTranslations("partnerHome");
  return (
      <footer className="border-t border-ink-100 py-10">
        <div className="container-page flex flex-col items-center gap-4 text-sm text-ink-600 sm:flex-row sm:justify-between">
          <Logo size={28} />
          {(brand.supportEmail || brand.supportPhone) && (
            <div className="flex flex-wrap items-center justify-center gap-4">
              <span className="font-medium text-ink-800">{t("contact")}</span>
              {brand.supportEmail && <a href={`mailto:${brand.supportEmail}`} className="inline-flex items-center gap-1.5 hover:underline" dir="ltr"><Mail className="size-4" />{brand.supportEmail}</a>}
              {brand.supportPhone && <a href={`tel:${brand.supportPhone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 hover:underline" dir="ltr"><Phone className="size-4" />{brand.supportPhone}</a>}
            </div>
          )}
          <span className="text-xs text-ink-400">© {new Date().getFullYear()} {brand.name}</span>
        </div>
      </footer>
  );
}
