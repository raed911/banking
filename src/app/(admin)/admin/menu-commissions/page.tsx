import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { monthStart, shiftMonth } from "@/lib/menu/delivery";
import { formatTND } from "@/lib/utils";

type Row = { merchant_id: string; name: string; completed: number; failed: number; food: number; commission: number; failed_loss: number; vayro_loss: number; net: number };

/** VAYRO's monthly statements for online orders: 10 % of completed food per business, minus VAYRO's half of failed deliveries. */
export default async function AdminMenuCommissions({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  await requirePlatformAdmin();
  const t = await getTranslations("admin.menuCommissions");
  const format = await getFormatter();
  const start = monthStart((await searchParams).m);
  const supabase = await createClient();
  const { data } = await supabase.rpc("admin_menu_statements", { p_month: start });
  const rows = (data ?? []) as unknown as Row[];
  const sum = (k: keyof Row) => rows.reduce((s, r) => s + Number(r[k] || 0), 0);
  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("subtitle")} />
      <div className="flex items-center justify-between gap-3">
        <Button asChild variant="secondary" size="sm"><Link href={`?m=${shiftMonth(start, -1)}`} aria-label="-1"><ChevronLeft /></Link></Button>
        <h2 className="text-lg font-semibold capitalize">{format.dateTime(new Date(`${start}T12:00:00Z`), { month: "long", year: "numeric" })}</h2>
        <Button asChild variant="secondary" size="sm"><Link href={`?m=${shiftMonth(start, 1)}`} aria-label="+1"><ChevronRight /></Link></Button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t("commission")} value={formatTND(sum("commission"))} />
        <StatCard label={t("vayroLoss")} value={formatTND(sum("vayro_loss"))} />
        <StatCard label={t("net")} value={formatTND(sum("net"))} />
        <StatCard label={t("merchants")} value={rows.length} />
      </div>
      <Card className="overflow-hidden">
        <CardContent className="p-0 sm:p-0">
          {!rows.length ? <p className="p-6 text-sm text-fg-muted">{t("empty")}</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-muted text-start text-xs text-fg-muted">
                  <tr>{(["merchant", "completed", "failed", "food", "commission", "vayroLoss", "net"] as const).map((k) => <th key={k} className="px-4 py-2 text-start font-medium">{t(`cols.${k}`)}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((r) => (
                    <tr key={r.merchant_id} data-testid="admin-statement">
                      <td className="px-4 py-2 font-medium"><Link href={`/admin/merchants/${r.merchant_id}`} className="hover:underline">{r.name}</Link></td>
                      <td className="px-4 py-2 tabular">{r.completed}</td>
                      <td className="px-4 py-2 tabular">{r.failed}</td>
                      <td className="px-4 py-2 tabular">{formatTND(r.food)}</td>
                      <td className="px-4 py-2 tabular">{formatTND(r.commission)}</td>
                      <td className="px-4 py-2 tabular">− {formatTND(r.vayro_loss)}</td>
                      <td className="px-4 py-2 tabular font-semibold">{formatTND(r.net)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
