import "server-only";
import { cache } from "react";
import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { baseUrlForMerchant } from "@/lib/brand";
import { can } from "@/lib/permissions";
import type { I18nText, MenuTheme } from "./core";

export type MenuSettingsRow = { enabled: boolean; ordering_enabled: boolean; name: I18nText; tagline: I18nText; theme: MenuTheme; currency: string };

/** The current business, its menu settings (null until the menu is turned on) and the public link base. */
export const getMenuContext = cache(async () => {
  const { merchantId, permissions, membership } = await requireMerchant();
  const supabase = await createClient();
  const { data } = await supabase.from("menu_settings").select("enabled, ordering_enabled, name, tagline, theme, currency").eq("merchant_id", merchantId).maybeSingle();
  return {
    merchantId, permissions, slug: membership.merchant.slug, merchantName: membership.merchant.name,
    settings: (data ?? null) as MenuSettingsRow | null,
    base: await baseUrlForMerchant(merchantId),
    canManage: can(permissions, "settings.manage"),
    canServe: can(permissions, "cards.earn"),
  };
});
