import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";

export async function FinanceTabs({ active }: { active: "overview" | "staff" | "sales" | "equipment" }) {
  const t = await getTranslations("fin.tabs");
  return (
    <nav className="-mx-1 flex gap-1 overflow-x-auto rounded-xl bg-surface-muted p-1 text-sm" aria-label={t("label")}>
      {([["overview", "/dashboard/finance"], ["sales", "/dashboard/finance/sales"], ["staff", "/dashboard/finance/staff"], ["equipment", "/dashboard/finance/equipment"]] as const).map(([k, href]) => (
        <Link key={k} href={href} aria-current={active === k ? "page" : undefined} className={cn("shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-center font-medium", active === k ? "bg-surface shadow-sm" : "text-fg-muted hover:text-fg")}>{t(k)}</Link>
      ))}
    </nav>
  );
}
