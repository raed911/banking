import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { monthStart, shiftMonth } from "@/lib/menu/delivery";
import { formatTND } from "@/lib/utils";
import { RefundButton } from "./refund-button";

export type Statement = {
  ok: boolean; month: string; completed: number; pickup: number; delivered: number; failed: number; food: number; delivery_fees: number;
  commission: number; failed_loss: number; vayro_loss: number; merchant_loss: number; net: number; driver_fee_share: number; driver_refunds: number; driver_compensation: number; owed_to_drivers: number; owed_to_drivers_open: number;
  orders: { id: string; number: number; kind: "pickup" | "delivery"; status: string; closed_at: string; customer_name: string; food: number; fee: number; driver_fee: number; compensation: number; commission: number; vayro_loss: number; fail_reason: string | null; driver_refund: number; refunded: boolean }[];
};

/** VAYRO's commission on online orders (10 % of the food of completed orders) minus its half of failed deliveries. */
export default async function MenuCommissionPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { merchantId } = await requireMerchant("settings.manage");
  const t = await getTranslations("tableMenu.commission");
  const ts = await getTranslations("tableMenu.board.online.statuses");
  const format = await getFormatter();
  const start = monthStart((await searchParams).m);
  const supabase = await createClient();
  const { data } = await supabase.rpc("menu_online_statement", { p_merchant_id: merchantId, p_month: start });
  const s = data as unknown as Statement | null;
  if (!s?.ok) return <p className="text-sm text-fg-muted">{t("empty")}</p>;
  const monthLabel = format.dateTime(new Date(`${start}T12:00:00Z`), { month: "long", year: "numeric" });
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Button asChild variant="secondary" size="sm"><Link href={`?m=${shiftMonth(start, -1)}`} aria-label={t("prev")}><ChevronLeft className="rtl:rotate-180" /></Link></Button>
        <h2 className="text-lg font-semibold capitalize" data-testid="statement-month">{monthLabel}</h2>
        <Button asChild variant="secondary" size="sm"><Link href={`?m=${shiftMonth(start, 1)}`} aria-label={t("next")}><ChevronRight className="rtl:rotate-180" /></Link></Button>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t("completed")} value={s.completed} />
        <StatCard label={t("food")} value={<span dir="ltr">{formatTND(s.food)}</span>} />
        <StatCard label={t("commission")} value={<span dir="ltr" data-testid="stat-commission">{formatTND(s.commission)}</span>} />
        <StatCard label={t("failed")} value={s.failed} />
      </div>
      <Card>
        <CardHeader><CardTitle>{t("summary")}</CardTitle><CardDescription>{t("summaryHint")}</CardDescription></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex justify-between"><span>{t("commissionLine")}</span><span dir="ltr" className="font-medium">{formatTND(s.commission)}</span></div>
          <div className="flex justify-between"><span>{t("lossLine", { total: formatTND(s.failed_loss) })}</span><span dir="ltr" className="font-medium">− {formatTND(s.vayro_loss)}</span></div>
          <div className="flex justify-between border-t border-border pt-2 text-base font-semibold"><span>{s.net >= 0 ? t("netDue") : t("netCredit")}</span><span dir="ltr" data-testid="statement-net">{formatTND(Math.abs(s.net))}</span></div>
          <div className="space-y-1 border-t border-dashed border-border pt-2 text-fg-muted" data-testid="owed-to-drivers">
            <div className="flex justify-between"><span>{t("driverRefundLine")}</span><span dir="ltr" className="font-medium">{formatTND(s.driver_refunds ?? 0)}</span></div>
            <div className="flex justify-between" data-testid="driver-compensation"><span>{t("compensationLine")}</span><span dir="ltr" className="font-medium">{formatTND(s.driver_compensation ?? 0)}</span></div>
            <div className="flex justify-between font-medium text-fg"><span>{t("owedDriversLine")}</span><span dir="ltr">{formatTND(s.owed_to_drivers ?? 0)}</span></div>
          </div>
          <p className="text-xs text-fg-muted">{t("driversHint")}</p>
          <p className="text-xs text-fg-muted">{t("tableNote")}</p>
        </CardContent>
      </Card>
      <Card className="overflow-hidden">
        <CardHeader><CardTitle>{t("orders")}</CardTitle></CardHeader>
        <CardContent className="p-0 sm:p-0">
          {!s.orders.length ? <p className="px-6 pb-6 text-sm text-fg-muted">{t("empty")}</p> : (
            <ul className="divide-y divide-border">
              {s.orders.map((o) => (
                <li key={o.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-6 py-3 text-sm" data-testid="statement-order">
                  <span>
                    <span className="font-medium" dir="ltr">#{o.number}</span> · {o.customer_name}
                    <span className="ms-2"><Badge tone={o.status === "failed" ? "danger" : "neutral"}>{ts(o.status as "delivered")}</Badge></span>
                    <span className="block text-xs text-fg-muted">{format.dateTime(new Date(o.closed_at), { dateStyle: "medium", timeStyle: "short" })} · {t(o.kind)}{o.fail_reason ? ` · ${t(`reasons.${o.fail_reason}` as "reasons.other")}` : ""}</span>
                  </span>
                  <span className="text-end">
                    <span dir="ltr" className="block font-medium">{formatTND(o.food)}</span>
                    <span dir="ltr" className="block text-xs text-fg-muted">{o.status === "failed" ? `${t("vayroShare")} ${formatTND(o.vayro_loss)}` : `${t("commissionShort")} ${formatTND(o.commission)}`}</span>
                    {o.compensation > 0 && <span dir="ltr" className="block text-xs text-fg-muted">{t("compensationShort")} {formatTND(o.compensation)}</span>}
                    {o.status === "failed" && o.driver_refund > 0 && <RefundButton id={o.id} refunded={o.refunded} amount={formatTND(o.driver_refund + (o.compensation ?? 0))} />}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
