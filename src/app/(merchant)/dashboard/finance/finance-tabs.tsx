import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";

export async function FinanceTabs({ active }: { active: "overview" | "staff" }) {
  const t = await getTranslations("fin.tabs");
  return (
    <nav className="flex gap-1 rounded-xl bg-surface-muted p-1 text-sm" aria-label={t("label")}>
      {([["overview", "/dashboard/finance"], ["staff", "/dashboard/finance/staff"]] as const).map(([k, href]) => (
        <Link key={k} href={href} aria-current={active === k ? "page" : undefined} className={cn("flex-1 rounded-lg px-3 py-2 text-center font-medium sm:flex-none", active === k ? "bg-surface shadow-sm" : "text-fg-muted hover:text-fg")}>{t(k)}</Link>
      ))}
    </nav>
  );
}
