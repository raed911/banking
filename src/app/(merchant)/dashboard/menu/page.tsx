import { redirect } from "next/navigation";
import { getMenuContext } from "@/lib/menu/server";
import { MenuSetup } from "./menu-setup";
import { OrdersBoard } from "./orders-board";

export default async function MenuOrdersPage() {
  const ctx = await getMenuContext();
  if (!ctx.canServe) redirect(ctx.canManage ? "/dashboard/menu/dishes" : "/dashboard/menu/photo-guide");
  if (!ctx.settings) return <MenuSetup canManage={ctx.canManage} />;
  const s = ctx.settings;
  return <OrdersBoard merchantId={ctx.merchantId} orderingEnabled={s.ordering_enabled} online={s.enabled}
    store={s.store_lat != null && s.store_lng != null ? { lat: s.store_lat, lng: s.store_lng } : null} />;
}
