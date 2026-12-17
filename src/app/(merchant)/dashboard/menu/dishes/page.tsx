import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { getMenuContext } from "@/lib/menu/server";
import { MenuSetup } from "../menu-setup";
import { DishesManager } from "./dishes-manager";
import type { DishRow } from "./dish-form";

export default async function MenuDishesPage() {
  const { merchantId } = await requireMerchant("settings.manage");
  const ctx = await getMenuContext();
  if (!ctx.settings) return <MenuSetup canManage />;
  const supabase = await createClient();
  const { data } = await supabase.from("menu_dishes")
    .select("id, key, category, name, description, price_millimes, kcal, spicy, prep_minutes, allergens, popular, available, sort, options, image_url, model_url, ios_model_url")
    .eq("merchant_id", merchantId).order("sort").order("created_at");
  return <DishesManager dishes={(data ?? []) as unknown as DishRow[]} merchantId={merchantId} supabaseUrl={publicEnv.NEXT_PUBLIC_SUPABASE_URL} />;
}
