import { getTranslations } from "next-intl/server";
import { ExternalLink } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { getMenuContext } from "@/lib/menu/server";
import { tableUrl } from "@/lib/menu/core";
import { MenuTabs } from "./menu-tabs";

export async function generateMetadata() {
  return { title: (await getTranslations("tableMenu"))("title") };
}

export default async function MenuLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("tableMenu");
  const ctx = await getMenuContext();
  return (
    <div className="space-y-6">
      <div className="print:hidden space-y-6">
        <PageHeader title={t("title")} description={t("subtitle")}
          actions={ctx.settings?.enabled ? <Button asChild variant="secondary"><a href={tableUrl(ctx.base, ctx.slug)} target="_blank" rel="noopener"><ExternalLink />{t("openMenu")}</a></Button> : null} />
        <MenuTabs canServe={ctx.canServe} canManage={ctx.canManage} />
      </div>
      {children}
    </div>
  );
}
