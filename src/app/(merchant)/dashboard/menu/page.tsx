import { redirect } from "next/navigation";
import { getMenuContext } from "@/lib/menu/server";
import { MenuSetup } from "./menu-setup";
import { OrdersBoard } from "./orders-board";

export default async function MenuOrdersPage() {
  const ctx = await getMenuContext();
  if (!ctx.canServe) redirect(ctx.canManage ? "/dashboard/menu/dishes" : "/dashboard/menu/photo-guide");
  if (!ctx.settings) return <MenuSetup canManage={ctx.canManage} />;
  return <OrdersBoard merchantId={ctx.merchantId} orderingEnabled={ctx.settings.ordering_enabled} online={ctx.settings.enabled} />;
}
