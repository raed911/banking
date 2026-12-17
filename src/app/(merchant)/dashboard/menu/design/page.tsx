import { requireMerchant } from "@/lib/auth/session";
import { getMenuContext } from "@/lib/menu/server";
import { MenuSetup } from "../menu-setup";
import { DesignForm } from "./design-form";

export default async function MenuDesignPage() {
  await requireMerchant("settings.manage");
  const ctx = await getMenuContext();
  if (!ctx.settings) return <MenuSetup canManage />;
  return <DesignForm settings={ctx.settings} base={ctx.base} slug={ctx.slug} merchantName={ctx.merchantName} />;
}
