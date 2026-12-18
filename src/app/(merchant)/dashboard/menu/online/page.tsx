import { requireMerchant } from "@/lib/auth/session";
import { getMenuContext } from "@/lib/menu/server";
import { createClient } from "@/lib/supabase/server";
import { MenuSetup } from "../menu-setup";
import { OnlineSettings } from "./online-settings";

/** Online ordering: the link for the Instagram bio, pickup / delivery, fees, the restaurant's pin and its drivers. */
export default async function MenuOnlinePage() {
  await requireMerchant("settings.manage");
  const ctx = await getMenuContext();
  if (!ctx.settings) return <MenuSetup canManage />;
  const supabase = await createClient();
  const [{ data: locations }, { data: drivers }] = await Promise.all([
    supabase.from("locations").select("name, latitude, longitude, phone").eq("merchant_id", ctx.merchantId).eq("is_active", true).order("created_at"),
    supabase.rpc("menu_drivers", { p_merchant_id: ctx.merchantId }),
  ]);
  const located = (locations ?? []).find((l) => l.latitude != null && l.longitude != null);
  return (
    <OnlineSettings settings={ctx.settings} base={ctx.base} slug={ctx.slug} merchantName={ctx.merchantName} canTeam={ctx.canTeam}
      locationPin={located ? { lat: located.latitude!, lng: located.longitude!, name: located.name } : null}
      drivers={(drivers ?? []) as { user_id: string; name: string; email: string; active_orders: number }[]} />
  );
}
