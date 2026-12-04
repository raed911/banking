import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatTND } from "@/lib/utils";
import { SalesRepForm } from "./sales-forms";

export default async function AdminSales() {
  await requirePlatformAdmin();
  const t = await getTranslations("admin.sales");
  const locale = await getLocale();
  const tnd = (m: number) => formatTND(m, locale === "ar" ? "ar-TN" : "fr-TN");
  const { data } = await (await createClient()).rpc("admin_sales_reps");
  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("subtitle")} />
      <Card>
        <CardContent className="p-0 sm:p-0">
          {!data?.length ? <p className="p-6 text-sm text-fg-muted">{t("none")}</p> : (
            <ul className="divide-y divide-border" data-testid="admin-sales-reps">
              {data.map((r) => (
                <li key={r.id}>
                  <Link href={`/admin/sales/${r.id}`} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-6 py-4 text-sm hover:bg-surface-muted">
                    <span className="min-w-0 flex-1"><span className="block font-semibold">{r.full_name}</span><span className="font-mono text-xs text-fg-muted">/r/{r.code}</span></span>
                    {r.end_date ? <Badge tone="neutral">{t("left")}</Badge> : !r.linked && <Badge tone="warning">{t("notLinked")}</Badge>}
                    <span className="text-end"><span className="block text-xs text-fg-muted">{t("merchants")}</span>{r.merchants}</span>
                    <span className="text-end"><span className="block text-xs text-fg-muted">{t("thisMonth")}</span>{r.new_this_month}{r.monthly_target > 0 ? ` / ${r.monthly_target}` : ""} · {tnd(r.total_this_month)}</span>
                    <span className="text-end"><span className="block text-xs text-fg-muted">{t("unpaid")}</span><span className={r.unpaid_millimes > 0 ? "font-semibold text-warning-700" : "font-semibold"}>{tnd(r.unpaid_millimes)}</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card><CardHeader><CardTitle>{t("new")}</CardTitle></CardHeader><CardContent><SalesRepForm /></CardContent></Card>
    </div>
  );
}
