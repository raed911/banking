import type { ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { BadgePercent, Store, Target, Wallet } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatCard } from "@/components/ui/stat-card";
import { createClient } from "@/lib/supabase/server";
import { formatTND } from "@/lib/utils";
import type { Database } from "@/lib/supabase/types";
import { RepLink } from "./rep-link";

type Rep = Database["public"]["Tables"]["sales_reps"]["Row"];

export const repLinkUrl = (code: string) => `${(process.env.NEXT_PUBLIC_APP_URL ?? "https://vayro-app.vercel.app").replace(/\/$/, "")}/r/${code}`;

const STATUS_TONE = { trialing: "info", active: "success", past_due: "warning", expired: "danger", canceled: "neutral" } as const;

/** Everything a rep sees about their work — also shown to the admin on the rep's page (with pay buttons and extra merchant actions). */
export async function RepReport({ rep, payButton, merchantAction }: {
  rep: Rep;
  payButton?: (month: string, totalMillimes: number) => ReactNode;
  merchantAction?: (merchantId: string) => ReactNode;
}) {
  const t = await getTranslations("sales");
  const locale = await getLocale();
  const supabase = await createClient();
  const [{ data: months }, { data: merchants }, { data: lines }] = await Promise.all([
    supabase.rpc("sales_rep_months", { p_rep: rep.id }),
    supabase.rpc("sales_rep_merchants", { p_rep: rep.id }),
    supabase.rpc("sales_rep_lines", { p_rep: rep.id }),
  ]);
  const tnd = (m: number) => formatTND(m, locale === "ar" ? "ar-TN" : "fr-TN");
  const day = (iso: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Tunis" }).format(new Date(iso));
  const monthName = (d: string) => new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
  const sorted = [...(months ?? [])].sort((a, b) => b.month.localeCompare(a.month));
  const cur = sorted[0];
  const curKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis", year: "numeric", month: "2-digit" }).format(new Date()) + "-01";
  const thisMonth = cur?.month === curKey ? cur : null;
  const trials = (merchants ?? []).filter((m) => m.created_at && new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis", year: "numeric", month: "2-digit" }).format(new Date(m.created_at)) + "-01" === curKey).length;
  const newCount = thisMonth?.new_customers ?? 0;
  const reached = rep.monthly_target > 0 && newCount >= rep.monthly_target;

  return (
    <div className="space-y-6">
      <section aria-labelledby="sales-month">
        <h2 id="sales-month" className="mb-3 text-sm font-semibold uppercase tracking-[0.12em] text-fg-subtle">{t("month")}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label={t("newPaying")} value={<span data-testid="sales-new">{newCount}{rep.monthly_target > 0 && <span className="text-base text-fg-subtle"> / {rep.monthly_target}</span>}</span>} icon={<Target />}>
            {rep.monthly_target > 0 ? (
              <div className="mt-3">
                <div className="h-1.5 overflow-hidden rounded-full bg-surface-sunken"><div className="h-full rounded-full bg-lime-400" style={{ width: `${Math.min(100, (newCount / rep.monthly_target) * 100)}%` }} /></div>
                <p className="mt-2 text-xs text-fg-muted">{reached ? t("targetReached") : t("target", { target: rep.monthly_target })}</p>
              </div>
            ) : <p className="mt-3 text-xs text-fg-muted">{t("noTarget")}</p>}
          </StatCard>
          <StatCard label={t("trials")} value={trials} icon={<Store />} />
          <StatCard label={t("commissions")} value={<span data-testid="sales-commissions">{tnd(thisMonth?.commissions_millimes ?? 0)}</span>} icon={<BadgePercent />} />
          <StatCard highlight label={t("estimated")} value={<span data-testid="sales-total">{tnd(thisMonth?.total_millimes ?? rep.base_salary_millimes)}</span>} icon={<Wallet />} />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card><CardHeader><CardTitle>{t("link")}</CardTitle></CardHeader><CardContent><RepLink url={repLinkUrl(rep.code)} code={rep.code} /></CardContent></Card>
        <Card>
          <CardHeader><CardTitle>{t("rules")}</CardTitle></CardHeader>
          <CardContent>
            <dl className="divide-y divide-border text-sm" data-testid="sales-rules">
              {([
                [t("salary"), tnd(rep.base_salary_millimes)],
                [t("firstRate"), `${Number(rep.first_rate)} %`],
                [t("renewalRate"), `${Number(rep.renewal_rate)} %`],
                ...(rep.monthly_target > 0 ? [[t("bonus"), `${tnd(rep.target_bonus_millimes)} · ${t("targetN", { count: rep.monthly_target })}`]] : []),
                ...(rep.end_date ? [["", t("until", { date: day(rep.end_date) })]] : []),
              ] as [string, string][]).map(([k, v]) => (
                <div key={k + v} className="flex items-center justify-between gap-3 py-2.5"><dt className="text-fg-muted">{k}</dt><dd className="text-end font-semibold">{v}</dd></div>
              ))}
            </dl>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>{t("merchants")} · {merchants?.length ?? 0}</CardTitle></CardHeader>
        <CardContent className="p-0 sm:p-0">
          {!merchants?.length ? <p className="px-6 pb-6 text-sm text-fg-muted">{t("noMerchants")}</p> : (
            <ul className="divide-y divide-border" data-testid="sales-merchants">
              {merchants.map((m) => (
                <li key={m.merchant_id} className="flex flex-wrap items-center gap-x-6 gap-y-2 px-6 py-3.5 text-sm">
                  <span className="min-w-0 flex-1"><span className="block font-semibold">{m.name}</span><span className="text-xs text-fg-muted">{[m.city, t("signedUp", { date: day(m.created_at) })].filter(Boolean).join(" · ")}</span></span>
                  <Badge tone={m.sub_status ? STATUS_TONE[m.sub_status] : "neutral"}>{t(`status.${m.sub_status ?? "none"}`)}</Badge>
                  <span className="text-end"><span className="block text-xs text-fg-muted">{t("paid")}</span>{tnd(m.paid_millimes)}</span>
                  <span className="text-end"><span className="block text-xs text-fg-muted">{t("myCommission")}</span><span className="font-semibold">{tnd(m.commission_millimes)}</span></span>
                  {merchantAction?.(m.merchant_id)}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{t("statements")}</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto p-0 sm:p-0">
          <table className="w-full min-w-[640px] text-sm" data-testid="sales-months">
            <thead><tr className="border-b border-border text-start text-xs text-fg-muted">
              {[t("monthCol"), t("newCol"), t("salaryCol"), t("commissionsCol"), t("bonusCol"), t("totalCol"), ""].map((h, i) => <th key={i} className="px-6 py-2.5 text-start font-medium">{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-border">
              {sorted.map((m) => (
                <tr key={m.month}>
                  <td className="px-6 py-3 font-medium capitalize">{monthName(m.month)}</td>
                  <td className="px-6 py-3">{m.new_customers}</td>
                  <td className="px-6 py-3">{tnd(m.salary_millimes)}</td>
                  <td className="px-6 py-3">{tnd(m.commissions_millimes)}</td>
                  <td className="px-6 py-3">{m.bonus_millimes ? tnd(m.bonus_millimes) : "—"}</td>
                  <td className="px-6 py-3 font-semibold">{tnd(m.total_millimes)}</td>
                  <td className="px-6 py-3 text-end">
                    {m.paid_at ? <Badge tone="success">{t("paidOn", { date: day(m.paid_at) })}</Badge>
                      : m.month === curKey ? <Badge tone="info">{t("current")}</Badge>
                      : payButton ? payButton(m.month, m.total_millimes) : <Badge tone="warning">{t("unpaid")}</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{t("lines")}</CardTitle></CardHeader>
        <CardContent className="p-0 sm:p-0">
          {!lines?.length ? <p className="px-6 pb-6 text-sm text-fg-muted">{t("noLines")}</p> : (
            <ul className="divide-y divide-border" data-testid="sales-lines">
              {[...lines].sort((a, b) => b.received_at.localeCompare(a.received_at)).slice(0, 50).map((l) => (
                <li key={l.payment_id} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-6 py-3 text-sm">
                  <span className="min-w-0 flex-1"><span className="block font-medium">{l.merchant_name}</span><span className="text-xs text-fg-muted">{day(l.received_at)}</span></span>
                  <Badge tone={l.kind === "first" ? "lime" : "info"}>{l.kind === "first" ? t("first") : t("renewal")}</Badge>
                  <span className="text-xs text-fg-muted">{t("ofAmount", { rate: Number(l.rate), amount: tnd(l.amount_millimes) })}</span>
                  <span className="w-28 text-end font-semibold">+{tnd(l.commission_millimes)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
