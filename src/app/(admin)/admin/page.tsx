import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AlertTriangle, Banknote, Handshake, Building2, CreditCard, FileClock, Sparkles, TrendingUp, Users } from "lucide-react";
import { SignupsChart } from "@/components/admin/signups-chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { createClient } from "@/lib/supabase/server";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { formatNumber, formatTND } from "@/lib/utils";

type Overview = {
  merchants_total: number; merchants_active: number; merchants_trialing: number; merchants_expired: number; merchants_suspended: number; merchants_new: number;
  customers_total: number; cards_total: number; wallet_passes: number; transactions_period: number;
  mrr_direct_millimes: number; mrr_partners_millimes: number; revenue_direct_period_millimes: number; revenue_partners_period_millimes: number;
  partners_due_millimes: number; partners_overdue: number;
  revenue_month_millimes: number; expiring_soon: number; open_invoices: number; signups: { day: string; merchants: number; revenue: number }[];
};

export default async function AdminOverview({ searchParams }: { searchParams: Promise<{ scope?: string }> }) {
  await requirePlatformAdmin();
  const t = await getTranslations("admin.overview");
  const supabase = await createClient();
  const { data: partners } = await supabase.from("partners").select("id, name").order("name");
  const raw = (await searchParams).scope ?? "all";
  const scope = ["all", "direct", "partners"].includes(raw) || (partners ?? []).some((p) => p.id === raw) ? raw : "all";
  const { data } = await supabase.rpc("platform_overview", { p_days: 30, p_scope: scope });
  const o = data as unknown as Overview;
  const mrr = o.mrr_direct_millimes + o.mrr_partners_millimes;
  const revenuePeriod = o.revenue_direct_period_millimes + o.revenue_partners_period_millimes;
  const scopes = [{ id: "all", name: t("scopeAll") }, { id: "direct", name: t("scopeDirect") }, ...((partners ?? []).length ? [{ id: "partners", name: t("scopePartners") }] : []), ...(partners ?? []).map((p) => ({ id: p.id, name: p.name }))];
  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("subtitle")} />
      <nav className="flex gap-1 overflow-x-auto rounded-xl bg-surface-sunken p-1" aria-label={t("scope")} data-testid="admin-scope">
        {scopes.map((s) => <Link key={s.id} href={s.id === "all" ? "/admin" : `/admin?scope=${s.id}`} className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium ${scope === s.id ? "bg-surface shadow-sm" : "text-fg-muted"}`}>{s.name}</Link>)}
      </nav>
      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard highlight label={t("mrr")} value={formatTND(mrr)} icon={<TrendingUp />}><p className="mt-3 text-xs text-ink-400">{t("arr")} · <span className="tabular font-semibold text-white">{formatTND(mrr * 12)}</span></p>{o.mrr_partners_millimes > 0 && <p className="mt-1 text-xs text-ink-400">{t("mrrSplit", { direct: formatTND(o.mrr_direct_millimes), partners: formatTND(o.mrr_partners_millimes) })}</p>}</StatCard>
        <StatCard label={t("merchants")} value={formatNumber(o.merchants_total)} icon={<Building2 />}><p className="mt-3 text-xs text-fg-muted">+{o.merchants_new} · {t("newMerchants")}</p></StatCard>
        <StatCard label={t("active")} value={formatNumber(o.merchants_active)} icon={<Sparkles />}><p className="mt-3 text-xs text-fg-muted">{o.merchants_trialing} {t("trialing").toLowerCase()} · {o.merchants_expired} {t("expired").toLowerCase()}</p></StatCard>
        <StatCard label={t("revenueMonth")} value={formatTND(o.revenue_month_millimes)} icon={<Banknote />}><p className="mt-3 text-xs text-fg-muted">{t("revenuePeriod")} · {formatTND(revenuePeriod)}</p>{o.revenue_partners_period_millimes > 0 && <p className="mt-1 text-xs text-fg-muted">{t("revenueSplit", { direct: formatTND(o.revenue_direct_period_millimes), partners: formatTND(o.revenue_partners_period_millimes) })}</p>}</StatCard>
      </section>
      <section className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader><div><CardTitle>{t("signups")}</CardTitle><CardDescription>{t("signupsDesc")}</CardDescription></div></CardHeader>
          <CardContent><SignupsChart data={o.signups} label={t("merchants").toLowerCase()} /></CardContent>
        </Card>
        <div className="grid gap-3">
          {[
            { label: t("customers"), value: formatNumber(o.customers_total), icon: Users },
            { label: t("cards"), value: formatNumber(o.cards_total), icon: CreditCard },
            { label: t("transactions"), value: formatNumber(o.transactions_period), icon: TrendingUp },
          ].map((s) => (
            <div key={s.label} className="flex items-center gap-4 rounded-2xl border border-border bg-surface p-4">
              <span className="grid size-10 place-items-center rounded-xl bg-surface-sunken"><s.icon className="size-5" /></span>
              <span className="flex-1 text-sm text-fg-muted">{s.label}</span><span className="tabular text-xl font-semibold">{s.value}</span>
            </div>
          ))}
          <Link href={`/admin/merchants?status=expired${scope !== "all" ? `&scope=${scope}` : ""}`} className="flex items-center gap-4 rounded-2xl border border-warning-500/30 bg-warning-50 p-4 text-warning-700">
            <AlertTriangle className="size-5" /><span className="flex-1 text-sm font-medium">{t("expiring")}</span><span className="tabular text-xl font-semibold">{o.expiring_soon}</span>
          </Link>
          {scope !== "direct" && (partners ?? []).length > 0 && (
            <Link href="/admin/partners" className="flex items-center gap-4 rounded-2xl border border-border bg-surface p-4" data-testid="admin-partners-due">
              <Handshake className="size-5" /><span className="flex-1 text-sm font-medium">{t("partnersDue")}{o.partners_overdue > 0 && <span className="block text-xs text-danger-700">{t("partnersOverdue", { count: o.partners_overdue })}</span>}</span><span className="tabular text-xl font-semibold">{formatTND(o.partners_due_millimes)}</span>
            </Link>
          )}
          <Link href="/admin/payments" className="flex items-center gap-4 rounded-2xl border border-border bg-surface p-4">
            <FileClock className="size-5" /><span className="flex-1 text-sm font-medium">{t("openInvoices")}</span><span className="tabular text-xl font-semibold">{o.open_invoices}</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
