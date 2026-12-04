import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/ui/page-header";
import { RepReport } from "@/components/sales/rep-report";
import { requireSalesRep } from "@/lib/auth/sales";

export const dynamic = "force-dynamic";

export default async function SalesHome() {
  const { rep } = await requireSalesRep();
  const t = await getTranslations("sales");
  return (
    <div className="space-y-6">
      <PageHeader title={t("hello", { name: rep.full_name.split(" ")[0] ?? rep.full_name })} description={t("subtitle")} />
      <RepReport rep={rep} />
    </div>
  );
}
