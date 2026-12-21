import "server-only";
import { cache } from "react";
import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { baseUrlForMerchant } from "@/lib/brand";
import { can } from "@/lib/permissions";
import type { I18nText, MenuTheme } from "./core";

export type MenuSettingsRow = {
  enabled: boolean; ordering_enabled: boolean; name: I18nText; tagline: I18nText; theme: MenuTheme; currency: string;
  online_enabled: boolean; pickup_enabled: boolean; delivery_enabled: boolean; store_lat: number | null; store_lng: number | null; contact_phone: string | null;
  delivery_base_fee_millimes: number | null; delivery_base_km: number | null; delivery_per_km_millimes: number | null; delivery_max_km: number; min_order_millimes: number | null;
};

/** The current business, its menu settings (null until the menu is turned on) and the public link base. */
export const getMenuContext = cache(async () => {
  const { merchantId, permissions, membership } = await requireMerchant();
  const supabase = await createClient();
  const { data } = await supabase.from("menu_settings").select("enabled, ordering_enabled, name, tagline, theme, currency, online_enabled, pickup_enabled, delivery_enabled, store_lat, store_lng, contact_phone, delivery_base_fee_millimes, delivery_base_km, delivery_per_km_millimes, delivery_max_km, min_order_millimes").eq("merchant_id", merchantId).maybeSingle();
  return {
    merchantId, permissions, slug: membership.merchant.slug, merchantName: membership.merchant.name,
    settings: (data ?? null) as MenuSettingsRow | null,
    base: await baseUrlForMerchant(merchantId),
    canManage: can(permissions, "settings.manage"),
    canServe: can(permissions, "cards.earn"),
    canTeam: can(permissions, "employees.manage"),
  };
});
