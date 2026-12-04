import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, Presentation } from "lucide-react";

/** Shown inside a sales rep's demo business: what it is, and the way back to the sales portal. */
export async function DemoBanner() {
  const t = await getTranslations("sales.demo");
  return (
    <div role="status" data-testid="demo-banner" className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-info-500 px-4 py-2 text-sm font-semibold text-white print:hidden">
      <span className="flex items-center gap-2"><Presentation className="size-4" />{t("banner")}</span>
      <Link href="/sales" className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-ink-950"><ArrowLeft className="size-3.5 rtl:rotate-180" />{t("back")}</Link>
    </div>
  );
}
