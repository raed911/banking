import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getMenuContext } from "@/lib/menu/server";
import { pickText } from "@/lib/menu/core";
import { MenuSetup } from "../menu-setup";
import { TablesManager } from "./tables-manager";

export default async function MenuTablesPage() {
  const { merchantId } = await requireMerchant("settings.manage");
  const ctx = await getMenuContext();
  if (!ctx.settings) return <MenuSetup canManage />;
  const supabase = await createClient();
  const { data } = await supabase.from("menu_tables").select("id, number, label, active").eq("merchant_id", merchantId).order("number");
  return <TablesManager tables={data ?? []} base={ctx.base} slug={ctx.slug} name={pickText(ctx.settings.name) || ctx.merchantName} />;
}
