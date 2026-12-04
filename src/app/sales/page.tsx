import { getTranslations } from "next-intl/server";
import { Presentation } from "lucide-react";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { RepReport } from "@/components/sales/rep-report";
import { openSalesDemo } from "@/features/sales/actions";
import { requireSalesRep } from "@/lib/auth/sales";

export const dynamic = "force-dynamic";

export default async function SalesHome({ searchParams }: { searchParams: Promise<{ demo?: string }> }) {
  const { rep } = await requireSalesRep();
  const { demo } = await searchParams;
  const t = await getTranslations("sales");
  return (
    <div className="space-y-6">
      <PageHeader title={t("hello", { name: rep.full_name.split(" ")[0] ?? rep.full_name })} description={t("subtitle")} />
      <Card className="border-ink-800 bg-ink-900 text-white">
        <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:p-6">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-lime-300 text-ink-900"><Presentation className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">{t("demo.title")}</h2>
            <p className="mt-1 text-sm text-ink-300">{t("demo.desc")}</p>
            {demo === "error" && <FormAlert className="mt-2">{t("demo.error")}</FormAlert>}
          </div>
          <form action={openSalesDemo}><SubmitButton variant="accent" data-testid="open-demo">{t("demo.open")}</SubmitButton></form>
        </CardContent>
      </Card>
      <RepReport rep={rep} />
    </div>
  );
}
