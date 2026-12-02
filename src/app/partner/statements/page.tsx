import { getFormatter, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePartner } from "@/lib/auth/partner";
import { createClient } from "@/lib/supabase/server";
import { formatTND } from "@/lib/utils";

const isPast = (iso: string) => Date.parse(iso) < Date.now();

export default async function PartnerStatements() {
  const { partner } = await requirePartner();
  const t = await getTranslations("partner");
  const format = await getFormatter();
  const supabase = await createClient();
  const [{ data: rows }, { data: ov }] = await Promise.all([
    supabase.from("partner_settlements").select("id, number, issued_at, sales_millimes, due_millimes, activations, status, due_at, paid_at").eq("partner_id", partner.id).order("issued_at", { ascending: false }),
    supabase.rpc("partner_overview", { p_partner_id: partner.id }),
  ]);
  const o = (ov ?? {}) as { unsettled_sales?: number; unsettled_share?: number };
  const date = (iso: string | null) => (iso ? format.dateTime(new Date(iso), { dateStyle: "medium" }) : "—");
  return (
    <Card>
      <CardHeader><CardTitle>{t("statementsTitle")}</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        {(o.unsettled_sales ?? 0) > 0 && <p className="rounded-xl bg-surface-sunken p-3 text-sm">{t("unsettled", { sales: formatTND(o.unsettled_sales ?? 0), share: formatTND(o.unsettled_share ?? 0) })}</p>}
        {!rows?.length ? <p className="text-sm text-fg-muted">{t("noStatements")}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm" data-testid="partner-statements">
              <thead><tr className="border-b border-border text-start text-xs uppercase tracking-[0.08em] text-fg-muted">
                <th className="py-2 text-start">{t("number")}</th><th className="py-2 text-start">{t("issued")}</th><th className="py-2 text-end">{t("sales")}</th><th className="py-2 text-end">{t("dueCol")}</th><th className="py-2 text-start ps-4">{t("dueDate")}</th><th className="py-2 text-start">{t("status")}</th>
              </tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-border/60">
                    <td className="py-3 font-mono">{r.number}</td><td className="py-3">{date(r.issued_at)}</td>
                    <td className="py-3 text-end tabular">{formatTND(r.sales_millimes)}</td><td className="py-3 text-end font-semibold tabular">{formatTND(r.due_millimes)}</td>
                    <td className="py-3 ps-4">{date(r.due_at)}</td>
                    <td className="py-3"><Badge tone={r.status === "paid" ? "success" : isPast(r.due_at) ? "danger" : "warning"}>{r.status === "paid" ? `${t("paid")} · ${date(r.paid_at)}` : t("open")}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
