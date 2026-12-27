import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Logo } from "@/components/brand/logo";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { TemplateGallery } from "@/components/loyalty/template-gallery";
import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { FIELD_FOR_INDUSTRY } from "@/lib/card-templates/catalog";

export async function generateMetadata() {
  const t = await getTranslations("templates");
  return { title: t("title") };
}

/** Step 2 of sign-up: the new merchant picks a ready-made card for their business. */
export default async function OnboardingTemplatesPage() {
  const { merchantId, membership } = await requireMerchant();
  const t = await getTranslations("templates");
  const supabase = await createClient();
  const [{ data: m }, { count }] = await Promise.all([
    supabase.from("merchants").select("industry").eq("id", merchantId).maybeSingle(),
    supabase.from("loyalty_programs").select("id", { count: "exact", head: true }).eq("merchant_id", merchantId),
  ]);
  if ((count ?? 0) > 0) redirect("/dashboard"); // already has a card: templates are then chosen from the programme page
  return (
    <div className="relative min-h-dvh">
      <div className="container-page flex items-center justify-between py-6"><Logo /><LocaleSwitcher /></div>
      <main className="container-page pb-10 pt-2">
        <span className="inline-flex items-center gap-2 rounded-full bg-lime-100 px-3 py-1 text-xs font-semibold text-lime-800">{t("step")}</span>
        <h1 className="mt-4 text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">{t("title")}</h1>
        <p className="mb-6 mt-2 max-w-xl text-fg-muted">{t("subtitle")}</p>
        <TemplateGallery merchantName={membership.merchant.name} initialField={FIELD_FOR_INDUSTRY[m?.industry ?? ""] ?? "autre"} next="welcome"
          footer={<Link href="/dashboard?welcome=1" className="text-xs text-fg-muted underline underline-offset-2">{t("skip")}</Link>} />
      </main>
    </div>
  );
}
