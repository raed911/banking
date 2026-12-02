import { getFormatter, getTranslations } from "next-intl/server";
import { AlertTriangle, Bell, Store } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePartner } from "@/lib/auth/partner";
import { createClient } from "@/lib/supabase/server";
import { formatTND } from "@/lib/utils";
import { ActivateButton } from "./activate-button";
import { EnterMerchantButton } from "./enter-merchant";

const isFuture = (iso: string | null) => !!iso && Date.parse(iso) > Date.now();

type Overview = { limit: number; used: number; unsettled_share: number; open_due: number; overdue_days: number; pending_approvals: number; merchants: number; active_merchants: number };

export default async function PartnerHome() {
  const { partner } = await requirePartner();
  const t = await getTranslations("partner");
  const format = await getFormatter();
  const supabase = await createClient();
  const [{ data: ov }, { data: merchants }, { data: plans }, { data: acts }, { data: notices }] = await Promise.all([
    supabase.rpc("partner_overview", { p_partner_id: partner.id }),
    supabase.rpc("partner_merchants", { p_partner_id: partner.id }),
    supabase.from("partner_plans").select("id, label, months, reference_millimes").eq("partner_id", partner.id).eq("active", true).order("months"),
    supabase.from("partner_activations").select("id, merchant_id, months, locations, sale_millimes, share_millimes, status, created_at, period_end").eq("partner_id", partner.id).order("created_at", { ascending: false }).limit(12),
    supabase.from("partner_notices").select("id, body, created_at").eq("partner_id", partner.id).order("created_at", { ascending: false }).limit(5),
  ]);
  const o = (ov ?? {}) as Overview;
  const available = Math.max(0, (o.limit ?? 0) - (o.used ?? 0));
  const pct = o.limit ? Math.min(100, Math.round(((o.used ?? 0) / o.limit) * 100)) : 0;
  const names = new Map((merchants ?? []).map((m) => [m.merchant_id, m.name]));
  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium" });
  const signup = partner.domain ? `https://${partner.domain}/register` : null;
  const statusOf = (m: NonNullable<typeof merchants>[number]) =>
    m.status === "suspended" ? { label: t("suspendedM"), tone: "danger" as const }
    : m.sub_status === "active" && m.period_end && isFuture(m.period_end) ? { label: `${t("active")} · ${t("until", { date: date(m.period_end) })}`, tone: "success" as const }
    : m.sub_status === "trialing" && m.trial_ends_at && isFuture(m.trial_ends_at) ? { label: `${t("trial")} · ${t("until", { date: date(m.trial_ends_at) })}`, tone: "lime" as const }
    : { label: t("expired"), tone: "warning" as const };

  return (
    <div className="space-y-6">
      {partner.status === "suspended" && <p className="flex items-center gap-2 rounded-2xl bg-danger-50 p-4 font-semibold text-danger-700"><AlertTriangle className="size-5" />{t("suspended")}</p>}
      {o.overdue_days > 0 && (
        <div className="rounded-2xl border border-warning-500/40 bg-warning-50 p-4 text-sm text-warning-700">
          <div className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4" />{t("overdue", { days: o.overdue_days })}</div>
          <p className="mt-1">{t("overdueHint")}</p>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Card><CardContent className="space-y-2 p-5" data-testid="partner-credit">
          <div className="text-sm text-fg-muted">{t("credit")}</div>
          <div className="text-3xl font-semibold tabular">{formatTND(available)}</div>
          <div className="text-xs text-fg-muted">{t("creditOf", { limit: formatTND(o.limit ?? 0) })}</div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-sunken"><div className={pct >= 90 ? "h-full bg-danger-500" : "h-full bg-lime-400"} style={{ width: `${pct}%` }} /></div>
        </CardContent></Card>
        <Card><CardContent className="space-y-1 p-5">
          <div className="text-sm text-fg-muted">{t("due")}</div>
          <div className="text-3xl font-semibold tabular" data-testid="partner-due">{formatTND((o.open_due ?? 0) + (o.unsettled_share ?? 0))}</div>
          <div className="text-xs text-fg-muted">{t("dueHint")}</div>
        </CardContent></Card>
        <Card><CardContent className="space-y-1 p-5">
          <div className="text-sm text-fg-muted">{t("merchants")}</div>
          <div className="text-3xl font-semibold tabular">{o.merchants ?? 0}</div>
          <div className="text-xs text-fg-muted">{t("merchantsCount", { active: o.active_merchants ?? 0, total: o.merchants ?? 0 })}</div>
        </CardContent></Card>
      </div>

      {!!notices?.length && (
        <Card>
          <CardHeader><div className="flex items-center gap-2"><Bell className="size-4" /><CardTitle>{t("notices")}</CardTitle></div></CardHeader>
          <CardContent className="space-y-2 text-sm">{notices.map((n) => <div key={n.id} className="flex justify-between gap-3"><span>{n.body}</span><span className="shrink-0 text-xs text-fg-muted">{date(n.created_at)}</span></div>)}</CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><div className="flex items-center gap-2"><Store className="size-4" /><CardTitle>{t("merchants")}</CardTitle></div></CardHeader>
        <CardContent className="p-0 sm:p-0">
          {!merchants?.length ? (
            <div className="space-y-2 px-6 pb-6 text-sm text-fg-muted">{t("noMerchants")}{signup && <div className="rounded-xl bg-surface-sunken p-3 font-mono text-fg" dir="ltr">{signup}</div>}</div>
          ) : (
            <ul className="divide-y divide-border" data-testid="partner-merchants">
              {merchants.map((m) => {
                const st = statusOf(m);
                return (
                  <li key={m.merchant_id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm sm:px-6">
                    <span className="w-full min-w-0 sm:w-auto sm:flex-1"><span className="block font-medium">{m.name}</span><span className="block truncate text-xs text-fg-muted">{m.owner_email ?? "—"}{m.city ? ` · ${m.city}` : ""}</span><span className="block text-xs font-medium text-fg-muted" data-testid="partner-pdv">{t("locationsCount", { used: m.locations_used, paid: m.locations_paid })}</span></span>
                    <Badge tone={st.tone}>{st.label}</Badge>
                    <EnterMerchantButton merchantId={m.merchant_id} disabled={partner.status !== "active"} />
                    <ActivateButton merchant={{ id: m.merchant_id, name: m.name, locations: m.locations_paid }} plans={(plans ?? []).map((p) => ({ id: p.id, label: p.label, months: p.months, reference: p.reference_millimes }))} sharePercent={Number(partner.share_percent)} disabled={partner.status !== "active"} />
                  </li>
                );
              })}
            </ul>
          )}
          {!!merchants?.length && signup && <div className="border-t border-border px-6 py-3 text-xs text-fg-muted">{t("signupLink")} : <span className="font-mono text-fg" dir="ltr">{signup}</span></div>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{t("activations")}</CardTitle></CardHeader>
        <CardContent className="p-0 sm:p-0">
          {!acts?.length ? <p className="px-6 pb-6 text-sm text-fg-muted">{t("noActivations")}</p> : (
            <ul className="divide-y divide-border" data-testid="partner-activations">
              {acts.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 text-sm">
                  <span><span className="font-medium">{names.get(a.merchant_id) ?? "—"}</span><span className="block text-xs text-fg-muted">{date(a.created_at)} · {t("months", { count: a.months })}{a.locations > 1 ? ` · ${t("locationsCount", { used: a.locations, paid: a.locations }).replace(/^\d+\//, "")}` : ""}</span></span>
                  <Badge tone={a.status === "active" ? "success" : a.status === "pending_approval" ? "warning" : "neutral"}>{a.status === "active" ? t("activeA") : a.status === "pending_approval" ? t("pending") : a.status === "rejected" ? t("rejected") : t("canceled")}</Badge>
                  <span className="text-end"><span className="block font-semibold tabular">{formatTND(a.sale_millimes)}</span><span className="text-xs text-fg-muted">{t("share", { share: formatTND(a.share_millimes) })}</span></span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
