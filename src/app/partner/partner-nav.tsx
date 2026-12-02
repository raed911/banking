"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export function PartnerNav() {
  const t = useTranslations("partner.nav");
  const path = usePathname();
  const items = [["/partner", "overview"], ["/partner/statements", "statements"], ["/partner/settings", "settings"]] as const;
  return (
    <nav className="flex gap-1 rounded-full bg-surface-sunken p-1 text-sm">
      {items.map(([href, key]) => (
        <Link key={href} href={href} className={cn("rounded-full px-4 py-1.5 font-medium transition", path === href ? "bg-surface text-fg shadow-sm" : "text-fg-muted hover:text-fg")}>{t(key)}</Link>
      ))}
    </nav>
  );
}
