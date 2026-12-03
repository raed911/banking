import { getTranslations } from "next-intl/server";
import { Check } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Brand } from "@/lib/brand";
import { PricingCards } from "./pricing-cards";
import { PartnerFooter, PartnerHeader } from "./partner-shell";

/** Public prices page of a white-label partner: the partner's own prices, in its colours (theme variables), nothing from VAYRO. */
export async function PartnerPricing({ brand }: { brand: Brand }) {
  const t = await getTranslations("partnerHome");
  const s = await getTranslations("site.pricing");
  const db = createAdminClient();
  const [{ data: rows }, { data: partner }] = await Promise.all([
    db.rpc("partner_public_prices", { p_partner_id: brand.partnerId! }),
    db.from("partners").select("trial_days").eq("id", brand.partnerId!).maybeSingle(),
  ]);
  const prices = (rows ?? []).map((p) => ({ id: p.id, period: "monthly" as const, interval_months: p.months, amount_millimes: p.price_millimes, label: p.label, badge: null }));
  return (
    <div className="min-h-dvh bg-white text-ink-900">
      <PartnerHeader brand={brand} />
      <section className="relative overflow-hidden bg-ink-900 pb-24 pt-20 text-white" data-testid="partner-pricing">
        <div className="bg-grid absolute inset-0" />
        <div className="container-page relative">
          <div className="mx-auto max-w-2xl text-center">
            <p className="font-script text-6xl text-lime-300 sm:text-7xl">{t("pricingScript")}</p>
            <h1 className="mt-2 text-4xl font-semibold tracking-[-0.04em] sm:text-5xl">{t("pricingTitle")}</h1>
            <p className="mt-4 text-lg text-ink-300">{t("pricingSubtitle", { days: partner?.trial_days ?? 14 })}</p>
          </div>
          <div className="mt-20"><PricingCards prices={prices} /></div>
          <ul className="mx-auto mt-16 grid max-w-3xl gap-3 sm:grid-cols-2">{(s.raw("features") as string[]).map((f) => <li key={f} className="flex items-center gap-3 text-ink-200"><Check className="size-5 text-lime-300" />{f}</li>)}</ul>
          <p className="mt-10 text-center text-sm text-ink-400">{t("pricingPay", { name: brand.name })}</p>
        </div>
      </section>
      <PartnerFooter brand={brand} />
    </div>
  );
}
