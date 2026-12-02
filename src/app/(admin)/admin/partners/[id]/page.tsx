import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { formatTND } from "@/lib/utils";
import { AddMemberForm, ApprovalButtons, CloseStatementButton, MarkPaidButton, PartnerControls, PartnerSettingsForm } from "../partner-forms";

export default async function AdminPartner({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = await getTranslations("admin.partners");
  const format = await getFormatter();
  const supabase = await createClient();
  const [{ data: p }, { data: ov }, { data: pending }, { data: sts }, { data: members }, { data: merchants }] = await Promise.all([
    supabase.from("partners").select("*").eq("id", id).maybeSingle(),
    supabase.rpc("partner_overview", { p_partner_id: id }),
    supabase.from("partner_activations").select("id, merchant_id, months, locations, sale_millimes, reference_millimes, note, created_at").eq("partner_id", id).eq("status", "pending_approval").order("created_at"),
    supabase.from("partner_settlements").select("id, number, issued_at, sales_millimes, due_millimes, status, due_at, paid_at, payment_reference").eq("partner_id", id).order("issued_at", { ascending: false }),
    supabase.from("partner_members").select("user_id, role").eq("partner_id", id),
    supabase.rpc("partner_merchants", { p_partner_id: id }),
  ]);
  if (!p) notFound();
  const o = (ov ?? {}) as { limit: number; used: number; open_due: number; unsettled_share: number; overdue_days: number };
  const names = new Map((merchants ?? []).map((m) => [m.merchant_id, m.name]));
  const emails = await Promise.all((members ?? []).map(async (m) => (await createAdminClient().auth.admin.getUserById(m.user_id)).data.user?.email ?? m.user_id));
  const date = (iso: string | null) => (iso ? format.dateTime(new Date(iso), { dateStyle: "medium" }) : "—");
  return (
    <div className="space-y-6">
      <PageHeader title={p.name} description={p.domain ?? p.slug} actions={<PartnerControls partnerId={p.id} active={p.status === "active"} />} />
      <div className="grid gap-4 sm:grid-cols-4">
        {[[t("used"), `${formatTND(o.used)} / ${formatTND(o.limit)}`], [t("due"), formatTND(o.open_due + o.unsettled_share)], [t("merchants"), String(merchants?.length ?? 0)], [t("overdue"), o.overdue_days ? t("days", { count: o.overdue_days }) : "—"]].map(([k, v]) => (
          <Card key={k}><CardContent className="p-5"><div className="text-xs text-fg-muted">{k}</div><div className="mt-1 text-xl font-semibold tabular">{v}</div></CardContent></Card>
        ))}
      </div>

      <Card>
        <CardHeader><CardTitle>{t("approvals")}</CardTitle></CardHeader>
        <CardContent>
          {!pending?.length ? <p className="text-sm text-fg-muted">{t("noApprovals")}</p> : (
            <ul className="divide-y divide-border text-sm" data-testid="admin-approvals">
              {pending.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span><span className="font-medium">{names.get(a.merchant_id)}</span><span className="block text-xs text-fg-muted">{a.months}{a.locations > 1 ? ` · ${a.locations} PDV` : ""} · {t("sale")} {formatTND(a.sale_millimes)} · {t("reference")} {formatTND(a.reference_millimes)}{a.note ? ` · « ${a.note} »` : ""}</span></span>
                  <ApprovalButtons activationId={a.id} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle>{t("statements")}</CardTitle><CloseStatementButton partnerId={p.id} /></div></CardHeader>
        <CardContent>
          {!sts?.length ? <p className="text-sm text-fg-muted">—</p> : (
            <ul className="divide-y divide-border text-sm" data-testid="admin-statements">
              {sts.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span><span className="font-mono">{s.number}</span><span className="block text-xs text-fg-muted">{date(s.issued_at)} → {date(s.due_at)}</span></span>
                  <span className="text-end"><span className="font-semibold">{formatTND(s.due_millimes)}</span><span className="block text-xs text-fg-muted">{formatTND(s.sales_millimes)}</span></span>
                  {s.status === "paid" ? <Badge tone="success">{t("paid")} · {date(s.paid_at)}{s.payment_reference ? ` · ${s.payment_reference}` : ""}</Badge> : <MarkPaidButton partnerId={p.id} settlementId={s.id} />}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle>{t("merchants")}</CardTitle><Link href={`/admin/merchants?scope=${p.id}`} className="text-sm font-medium underline underline-offset-4">{t("seeAll")}</Link></div></CardHeader>
        <CardContent className="p-0 sm:p-0">
          {!merchants?.length ? <p className="px-6 pb-6 text-sm text-fg-muted">—</p> : (
            <ul className="divide-y divide-border text-sm" data-testid="admin-partner-merchants">
              {merchants.map((m) => (
                <li key={m.merchant_id}>
                  <Link href={`/admin/merchants/${m.merchant_id}`} className="flex flex-wrap items-center gap-3 px-6 py-3 hover:bg-surface-muted">
                    <span className="min-w-0 flex-1"><span className="block font-medium">{m.name}</span><span className="text-xs text-fg-muted">{m.owner_email ?? "—"}</span></span>
                    <Badge tone={m.status === "suspended" ? "danger" : m.sub_status === "active" ? "success" : m.sub_status === "trialing" ? "lime" : "warning"}>{m.status === "suspended" ? t("suspended") : m.sub_status ?? "—"}</Badge>
                    <span className="text-xs text-fg-muted">{m.sub_status === "trialing" ? date(m.trial_ends_at) : date(m.period_end)}</span>
                    <span className="text-xs font-semibold">{t("manage")} →</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>{t("settings")}</CardTitle></CardHeader><CardContent><PartnerSettingsForm partner={{ id: p.id, name: p.name, domain: p.domain, credit_limit_millimes: p.credit_limit_millimes, share_percent: Number(p.share_percent), trial_days: p.trial_days }} /></CardContent></Card>
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>{t("members")}</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              {emails.map((e) => <div key={e} className="font-mono">{e}</div>)}
              <p className="text-xs text-fg-muted">{t("membersHint")}</p>
              <AddMemberForm partnerId={p.id} />
            </CardContent>
          </Card>
          <Card><CardHeader><CardTitle>{t("dnsTitle")}</CardTitle></CardHeader><CardContent className="text-sm text-fg-muted">{t("dnsBody")}</CardContent></Card>
        </div>
      </div>
    </div>
  );
}
