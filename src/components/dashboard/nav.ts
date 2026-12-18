import { BarChart3, Bell, Bike, Bot, Building2, Calculator, CalendarDays, CreditCard, Gift, HandHeart, LayoutGrid, MapPin, Radar, Megaphone, Receipt, ScanLine, Settings, ShieldCheck, Star, Ticket, Users, UsersRound, UtensilsCrossed, type LucideIcon } from "lucide-react";
import type { Permission } from "@/lib/permissions";

export type NavItem = { key: string; href: string; icon: LucideIcon; perm?: Permission; ownerOnly?: boolean; adminOnly?: boolean; explicit?: boolean };

/** Owner-only items (finance): only the owner role holds the "*" permission. */
/** adminOnly: VAYRO staff only (e.g. a business's own Wallet accounts), shown to them inside a merchant account. */
/** explicit: only for roles that were given that permission by name (the owner's "*" does not show the driver page in the menu). */
export const navVisible = (i: NavItem, permissions: readonly string[], isAdmin = false) => (i.adminOnly ? isAdmin : i.ownerOnly ? permissions.includes("*")
  : i.explicit ? !!i.perm && permissions.includes(i.perm) : !i.perm || permissions.includes("*") || permissions.includes(i.perm));
export type NavGroup = { key: string | null; items: NavItem[] };

export const NAV: NavGroup[] = [
  { key: null, items: [{ key: "overview", href: "/dashboard", icon: LayoutGrid, perm: "dashboard.view" }] },
  {
    key: "groupLoyalty",
    items: [
      { key: "programs", href: "/dashboard/programs", icon: CreditCard },
      { key: "customers", href: "/dashboard/customers", icon: Users, perm: "customers.view" },
      { key: "appointments", href: "/dashboard/appointments", icon: CalendarDays, perm: "cards.earn" },
      { key: "tableMenu", href: "/dashboard/menu", icon: UtensilsCrossed, perm: "cards.earn" },
      { key: "driver", href: "/livreur", icon: Bike, perm: "deliveries.drive", explicit: true },
      { key: "rewards", href: "/dashboard/rewards", icon: Gift },
      { key: "coupons", href: "/dashboard/coupons", icon: Ticket },
      { key: "giftCards", href: "/dashboard/gift-cards", icon: HandHeart },
      { key: "transactions", href: "/dashboard/transactions", icon: Receipt, perm: "transactions.view" },
    ],
  },
  {
    key: "groupGrowth",
    items: [
      { key: "assistant", href: "/dashboard/assistant", icon: Bot, perm: "customers.manage" },
      { key: "campaigns", href: "/dashboard/campaigns", icon: Megaphone, perm: "campaigns.manage" },
      { key: "reviews", href: "/dashboard/reviews", icon: Star, perm: "customers.view" },
      { key: "locationMarketing", href: "/dashboard/location-marketing", icon: Radar, perm: "campaigns.manage" },
      { key: "notifications", href: "/dashboard/notifications", icon: Bell },
      { key: "analytics", href: "/dashboard/analytics", icon: BarChart3, perm: "analytics.view" },
    ],
  },
  {
    key: "groupBusiness",
    items: [
      { key: "employees", href: "/dashboard/employees", icon: UsersRound, perm: "employees.manage" },
      { key: "roles", href: "/dashboard/roles", icon: ShieldCheck, perm: "roles.manage" },
      { key: "locations", href: "/dashboard/locations", icon: MapPin },
      { key: "finance", href: "/dashboard/finance", icon: Calculator, ownerOnly: true },
      { key: "billing", href: "/dashboard/billing", icon: Building2, perm: "billing.manage" },
      { key: "settings", href: "/dashboard/settings", icon: Settings, perm: "settings.manage" },
    ],
  },
];

export const SCAN_ITEM: NavItem = { key: "scanner", href: "/scan", icon: ScanLine, perm: "cards.earn" };

export function isActive(pathname: string, href: string) {
  return href === "/dashboard" ? pathname === "/dashboard" : pathname === href || pathname.startsWith(`${href}/`);
}
