import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowRight, Bell, Check, LayoutDashboard, Mail, Phone, Smartphone, Stamp } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { WalletCard } from "@/components/loyalty/wallet-card";
import { partnerLanding, type Brand } from "@/lib/brand";

const ICONS = [Smartphone, Stamp, Bell, LayoutDashboard, Check, Check];

/** Readable text on a coloured surface. */
function onColor(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? "#0B1220" : "#FFFFFF";
}

/** Home page of a white-label partner's domain: its name, logo, colours and text — nothing from VAYRO. */
export async function PartnerHome({ brand }: { brand: Brand }) {
  const t = await getTranslations("partnerHome");
  const own = await partnerLanding(brand.partnerId!);
  const points = own.points.length ? own.points : (t.raw("points") as string[]);
  const how = t.raw("how") as { t: string; d: string }[];
  const gradient = `linear-gradient(120deg, ${brand.primary}, ${brand.accent})`;
  const cta = { background: gradient, color: onColor(brand.primary) };

  return (
    <div className="min-h-dvh bg-white text-ink-900" data-testid="partner-home">
      <header className="sticky top-0 z-20 border-b border-ink-100 bg-white/85 backdrop-blur">
        <div className="container-page flex h-16 items-center justify-between gap-3">
          <Link href="/" aria-label={brand.name}><Logo size={34} /></Link>
          <nav className="flex items-center gap-1 sm:gap-2">
            <LocaleSwitcher />
            <Link href="/login" className="hidden h-10 items-center rounded-xl px-4 text-sm font-medium text-ink-700 hover:bg-ink-50 sm:inline-flex">{t("login")}</Link>
            <Link href="/register" className="inline-flex h-10 items-center rounded-xl px-4 text-sm font-semibold shadow-sm" style={cta}>{t("signup")}</Link>
          </nav>
        </div>
      </header>

      <section className="relative overflow-hidden">
        <div className="absolute inset-0 opacity-[0.09]" style={{ background: gradient }} />
        <div className="absolute -end-32 -top-32 size-[520px] rounded-full opacity-25 blur-[120px]" style={{ background: brand.accent }} />
        <div className="container-page relative grid items-center gap-12 py-16 sm:py-24 lg:grid-cols-[1.15fr_1fr]">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-ink-150 bg-white px-3 py-1 text-xs font-semibold" style={{ color: brand.primary }}>
              <span className="size-1.5 rounded-full" style={{ background: brand.accent }} />{t("eyebrow")}
            </span>
            <h1 className="mt-5 text-4xl font-semibold leading-[1.08] tracking-[-0.035em] sm:text-6xl">{own.title ?? t("title")}</h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-ink-600">{own.subtitle ?? t("subtitle")}</p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link href="/register" className="inline-flex h-12 items-center gap-2 rounded-2xl px-6 text-[15px] font-semibold shadow-lg" style={cta}>{t("signup")}<ArrowRight className="size-4 rtl:rotate-180" /></Link>
              <Link href="/login" className="inline-flex h-12 items-center rounded-2xl border border-ink-200 bg-white px-6 text-[15px] font-medium text-ink-800 hover:bg-ink-50">{t("login")}</Link>
            </div>
          </div>
          <div className="relative mx-auto w-full max-w-[380px]" aria-hidden>
            <div className="rounded-[44px] border-[10px] border-ink-900 bg-ink-950 p-4 pt-10 shadow-[0_40px_100px_-30px_rgba(11,18,32,0.55)]">
              <WalletCard merchantName={t("demoMerchant")} programName={t("demoProgram")} type="stamps" stampsRequired={10} balance={7} customerName="Leila B." rewardTitle={t("demoReward")} serial="YR7K29QM4C"
                backgroundColor={brand.primary} foregroundColor={onColor(brand.primary)} labelColor={brand.accent} accentColor={brand.accent} />
            </div>
          </div>
        </div>
      </section>

      <section className="py-16 sm:py-20">
        <div className="container-page">
          <h2 className="text-center text-3xl font-semibold tracking-[-0.03em]">{t("pointsTitle")}</h2>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="partner-home-points">
            {points.map((p, i) => {
              const Icon = ICONS[i] ?? Check;
              return (
                <li key={i} className="rounded-3xl border border-ink-100 bg-white p-6 shadow-sm">
                  <span className="grid size-11 place-items-center rounded-2xl" style={{ background: `${brand.accent}22`, color: brand.primary }}><Icon className="size-5" /></span>
                  <p className="mt-4 font-medium leading-snug">{p}</p>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className="bg-ink-50 py-16 sm:py-20">
        <div className="container-page">
          <h2 className="text-center text-3xl font-semibold tracking-[-0.03em]">{t("howTitle")}</h2>
          <ol className="mt-10 grid gap-4 md:grid-cols-3">
            {how.map((s, i) => (
              <li key={i} className="rounded-3xl bg-white p-6">
                <span className="grid size-10 place-items-center rounded-full text-sm font-bold" style={cta}>{i + 1}</span>
                <h3 className="mt-4 text-lg font-semibold">{s.t}</h3>
                <p className="mt-1 text-ink-600">{s.d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="py-16 sm:py-20">
        <div className="container-page">
          <div className="rounded-[32px] px-6 py-12 text-center sm:px-12" style={cta}>
            <h2 className="text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">{t("ctaTitle")}</h2>
            <p className="mt-3 opacity-85">{t("ctaText")}</p>
            <Link href="/register" className="mt-8 inline-flex h-12 items-center gap-2 rounded-2xl bg-white px-6 text-[15px] font-semibold text-ink-900 shadow-lg">{t("signup")}<ArrowRight className="size-4 rtl:rotate-180" /></Link>
          </div>
        </div>
      </section>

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
    </div>
  );
}
