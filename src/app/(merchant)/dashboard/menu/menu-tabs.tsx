"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** Orders (counter staff), dishes / tables / online ordering / VAYRO commission / design (managers), and the 3D photo guide (everyone). */
export function MenuTabs({ canServe, canManage }: { canServe: boolean; canManage: boolean }) {
  const t = useTranslations("tableMenu.tabs");
  const pathname = usePathname();
  type Tab = "orders" | "dishes" | "tables" | "online" | "commission" | "design" | "guide";
  const tabs: [Tab, string][] = [];
  if (canServe) tabs.push(["orders", "/dashboard/menu"]);
  if (canManage) tabs.push(["dishes", "/dashboard/menu/dishes"], ["tables", "/dashboard/menu/tables"], ["online", "/dashboard/menu/online"], ["commission", "/dashboard/menu/commission"], ["design", "/dashboard/menu/design"]);
  tabs.push(["guide", "/dashboard/menu/photo-guide"]);
  return (
    <nav className="-mx-1 flex gap-1 overflow-x-auto rounded-xl bg-surface-muted p-1 text-sm" aria-label={t("label")}>
      {tabs.map(([k, href]) => {
        const active = pathname === href;
        return <Link key={k} href={href} aria-current={active ? "page" : undefined} className={cn("shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-center font-medium", active ? "bg-surface shadow-sm" : "text-fg-muted hover:text-fg")}>{t(k)}</Link>;
      })}
    </nav>
  );
}
