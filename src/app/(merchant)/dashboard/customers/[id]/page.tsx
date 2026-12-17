import { baseUrlForMerchant } from "@/lib/brand";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMerchant } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { CancelPlan, NewInstallmentPlan, PaidToggle } from "./installments-client";
import { CardActions, DeleteCustomer, EditCustomer, IssueCard, MessageCustomer, ReverseButton } from "./profile-client";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { merchantId, permissions } = await requireMerchant("customers.view");
  const publicBase = await baseUrlForMerchant(merchantId);
  const t = await getTranslations("customers");
  const tk = await getTranslations("public.card.kinds");
  const format = await getFormatter();
  const tnd = (m: number) => format.number(m / 1000, { minimumFractionDigits: m % 1000 ? 3 : 0, maximumFractionDigits: 3 });
  const supabase = await createClient();
  const { data: c } = await supabase.from("customers").select("*").eq("id", id).eq("merchant_id", merchantId).is("deleted_at", null).maybeSingle();
  if (!c) notFound();
  const [{ data: cards }, { data: tx }, { data: programs }, { data: couponsUsed }, { data: referrals }] = await Promise.all([
    supabase.from("loyalty_cards").select("id, serial, public_token, balance, lifetime_earned, status, program:loyalty_programs(id, name, type, stamps_required, points_per_unit)").eq("customer_id", id).neq("status", "archived").order("created_at"),
    supabase.from("loyalty_transactions").select("id, kind, amount, balance_after, created_at, note, source, reversed_transaction_id, purchase_amount_millimes, program:loyalty_programs(name)").eq("customer_id", id).order("created_at", { ascending: false }).limit(50),
    supabase.from("loyalty_programs").select("id, name").eq("merchant_id", merchantId).eq("status", "active"),
    supabase.from("coupon_redemptions").select("id, created_at, coupon:coupons(name, code)").eq("customer_id", id).order("created_at", { ascending: false }).limit(20),
    supabase.from("referrals").select("id, status, created_at, referrer_customer_id, referred_customer_id, referrer:customers!referrals_referrer_customer_id_fkey(id, first_name, last_name), referred:customers!referrals_referred_customer_id_fkey(id, first_name, last_name)")
      .or(`referrer_customer_id.eq.${id},referred_customer_id.eq.${id}`).order("created_at", { ascending: false }).limit(50),
  ]);
  const { data: plans } = await supabase.from("installment_plans").select("id, title, total_millimes, note, status, created_at, installments(id, seq, due_date, amount_millimes, paid_at)")
    .eq("customer_id", id).neq("status", "canceled").order("created_at", { ascending: false });
  const ti = await getTranslations("customers.installments");
  const today = new Date().toISOString().slice(0, 10);
  const { count: walletCount } = await supabase.from("wallet_passes").select("id", { count: "exact", head: true }).in("card_id", (cards ?? []).map((k) => k.id)).is("removed_at", null);
  const hasWallet = (walletCount ?? 0) > 0;
  // full rewards the card can pay for now (milestone gifts stay in the scanner)
  const programIds = [...new Set((cards ?? []).map((k) => k.program?.id).filter((x): x is string => !!x))];
  const { data: rewards } = programIds.length
    ? await supabase.from("rewards").select("id, name, cost, stock, program_id").in("program_id", programIds).eq("is_active", true).eq("is_milestone", false).order("cost")
    : { data: [] };
  const invitedBy = referrals?.find((r) => r.referred_customer_id === id) ?? null;
  const invited = referrals?.filter((r) => r.referrer_customer_id === id) ?? [];
  const reversed = new Set((tx ?? []).map((x) => x.reversed_transaction_id).filter(Boolean));
  const name = `${c.first_name} ${c.last_name ?? ""}`.trim();
  const available = (programs ?? []).filter((p) => !(cards ?? []).some((k) => k.program?.id === p.id));
  const manage = can(permissions, "customers.manage");
  const adjustPerm = can(permissions, "cards.adjust");

  return (
    <div className="space-y-6">
      <Link href="/dashboard/customers" className="inline-flex items-center gap-1.5 text-sm font-medium text-fg-muted hover:text-fg"><ArrowLeft className="size-4 rtl:rotate-180" />{t("profile.back")}</Link>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <Avatar name={name} size={56} className="text-base" />
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.03em]">{name}</h1>
            <p className="text-sm text-fg-muted">{t("profile.since")} {format.dateTime(new Date(c.created_at), { dateStyle: "long" })}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">{can(permissions, "campaigns.manage") && <MessageCustomer customerId={c.id} name={c.first_name} hasWallet={hasWallet} consent={c.marketing_consent} />}{manage && <EditCustomer customer={c} />}{manage && <DeleteCustomer id={c.id} />}</div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>{t("profile.cards")}</CardTitle>{manage && available.length > 0 && <IssueCard customerId={c.id} programs={available} />}</CardHeader>
            <CardContent className="space-y-3">
              {!cards?.length ? <p className="text-sm text-fg-muted">{t("profile.noCards")}</p> : cards.map((k) => (
                <div key={k.id} className="flex flex-col gap-4 rounded-2xl border border-border p-4 sm:flex-row sm:items-center">
                  <div className="flex flex-1 items-center gap-4">
                    <div className="grid size-14 shrink-0 place-items-center rounded-2xl bg-ink-900 font-display text-2xl text-lime-300">{k.balance}</div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2"><span className="truncate font-semibold">{k.program?.name}</span>{k.status === "blocked" && <Badge tone="danger">{t("profile.blocked")}</Badge>}</div>
                      <div className="text-xs text-fg-muted">{k.program?.type !== "points" ? `${k.balance} / ${k.program?.stamps_required}` : `${k.balance} pts`} · {t("profile.lifetime")} {k.lifetime_earned} · <span className="font-mono">{k.serial}</span></div>
                      {k.program?.type !== "points" && <div className="mt-2 flex gap-1">{Array.from({ length: k.program?.stamps_required ?? 10 }, (_, i) => <span key={i} className={cn("h-1.5 flex-1 rounded-full", i < k.balance ? "bg-lime-400" : "bg-surface-sunken")} />)}</div>}
                    </div>
                  </div>
                  <CardActions customerId={c.id} card={{ id: k.id, status: k.status, type: k.program?.type ?? "stamps", pointsPerUnit: k.program?.points_per_unit ?? null, full: k.program?.type !== "points" && k.program?.stamps_required != null && k.balance >= k.program.stamps_required }}
                    rewards={(rewards ?? []).filter((r) => r.program_id === k.program?.id && r.cost <= k.balance && (r.stock == null || r.stock > 0)).map((r) => ({ id: r.id, name: r.name, cost: r.cost }))}
                    canRedeem={can(permissions, "rewards.redeem")}
                    cardUrl={`${publicBase}/c/${k.public_token}`} hasEmail={!!c.email} canEarn={can(permissions, "cards.earn")} canAdjust={adjustPerm} canCoupon={can(permissions, "coupons.redeem")} />
                </div>
              ))}
            </CardContent>
          </Card>
          {(manage || !!plans?.length) && (
          <Card data-testid="installments">
            <CardHeader><CardTitle>{ti("heading")}</CardTitle>{manage && <NewInstallmentPlan customerId={c.id} />}</CardHeader>
            <CardContent className="space-y-4">
              {!plans?.length ? <p className="text-sm text-fg-muted">{ti("empty")}</p> : plans.map((p) => {
                const rows = [...p.installments].sort((a, b) => a.seq - b.seq);
                const paid = rows.filter((r) => r.paid_at).reduce((n, r) => n + r.amount_millimes, 0);
                return (
                  <div key={p.id} className="rounded-2xl border border-border p-4">
                    <div className="mb-3 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2"><span className="truncate font-semibold">{p.title}</span>{p.status === "completed" && <Badge tone="success">{ti("completed")}</Badge>}</div>
                        <div className="text-xs text-fg-muted">{ti("progress", { paid: tnd(paid), total: tnd(p.total_millimes) })}{p.note ? ` · ${p.note}` : ""}</div>
                      </div>
                      {manage && p.status === "active" && <CancelPlan id={p.id} />}
                    </div>
                    <ul className="divide-y divide-border">
                      {rows.map((r) => (
                        <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
                          <span className="w-10 text-xs text-fg-muted tabular">{r.seq}/{rows.length}</span>
                          <span className={cn("flex-1", !r.paid_at && r.due_date < today && "font-medium text-danger")}>{format.dateTime(new Date(`${r.due_date}T12:00:00`), { dateStyle: "medium" })}{!r.paid_at && r.due_date < today ? ` · ${ti("late")}` : ""}</span>
                          <span className="tabular font-semibold">{tnd(r.amount_millimes)} TND</span>
                          {manage ? <PaidToggle id={r.id} paid={!!r.paid_at} /> : r.paid_at ? <Badge tone="success">{ti("paid")}</Badge> : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </CardContent>
          </Card>
          )}
          <Card>
            <CardHeader><CardTitle>{t("profile.history")}</CardTitle></CardHeader>
            <CardContent className="p-0 sm:p-0">
              {!tx?.length ? <p className="px-6 pb-6 text-sm text-fg-muted">{(await getTranslations("public.card"))("noHistory")}</p> : (
                <ul className="divide-y divide-border">
                  {tx.map((x) => (
                    <li key={x.id} className="flex items-center gap-3 px-5 py-3 text-sm sm:px-6">
                      <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg text-xs font-bold", x.amount > 0 ? "bg-lime-100 text-lime-800" : "bg-surface-sunken text-fg-muted")}>{x.amount > 0 ? "+" : "−"}</span>
                      <span className="min-w-0 flex-1"><span className="block font-medium">{tk(x.kind)} · {x.program?.name}</span><span className="block truncate text-xs text-fg-muted">{format.dateTime(new Date(x.created_at), { dateStyle: "medium", timeStyle: "short" })}{x.purchase_amount_millimes ? ` · ${tnd(x.purchase_amount_millimes)} TND` : ""}{x.note ? ` · ${x.note}` : ""}</span></span>
                      <span className="tabular font-semibold">{x.amount > 0 ? `+${x.amount}` : x.amount}</span>
                      {adjustPerm && x.kind !== "reverse" && !reversed.has(x.id) ? <ReverseButton transactionId={x.id} /> : <span className="w-16" />}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
        <Card className="h-fit">
          <CardHeader><CardTitle>{t("profile.details")}</CardTitle></CardHeader>
          <CardContent>
            <dl className="space-y-3 text-sm">
              {[[t("form.phone"), c.phone], [t("form.email"), c.email], [t("form.birthday"), c.birthday && format.dateTime(new Date(`${c.birthday}T12:00:00`), { day: "numeric", month: "long" })], [t("profile.visits"), String(c.total_visits)], [t("profile.spent"), c.total_spent_millimes ? `${tnd(c.total_spent_millimes)} TND` : "—"], [t("profile.avgBasket"), c.purchases_count ? `${tnd(Math.round(c.total_spent_millimes / c.purchases_count))} TND` : "—"], [t("cols.lastVisit"), c.last_visit_at ? format.relativeTime(new Date(c.last_visit_at)) : t("never")]].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4"><dt className="text-fg-muted">{k}</dt><dd className="truncate text-end font-medium" dir="auto">{v || "—"}</dd></div>
              ))}
            </dl>
            <div className="mt-4 flex flex-wrap gap-1.5">
              <Badge tone={c.marketing_consent ? "success" : "neutral"}>{c.marketing_consent ? t("profile.consentYes") : t("profile.consentNo")}</Badge>
              {c.tags.map((tag) => <Badge key={tag} tone="lime">{tag}</Badge>)}
            </div>
            {c.notes && <p className="mt-4 whitespace-pre-wrap rounded-xl bg-surface-muted p-3 text-sm text-fg-muted">{c.notes}</p>}
            {(invitedBy || invited.length > 0) && (
              <div className="mt-5" data-testid="referrals">
                <div className="mb-2 text-xs font-medium uppercase tracking-[0.12em] text-fg-subtle">{t("profile.referrals")}</div>
                {invitedBy?.referrer && (
                  <p className="mb-2 rounded-lg bg-lime-100 px-3 py-2 text-sm text-lime-900">
                    {t("profile.invitedBy")} <Link href={`/dashboard/customers/${invitedBy.referrer.id}`} className="font-semibold underline underline-offset-2">{invitedBy.referrer.first_name} {invitedBy.referrer.last_name ?? ""}</Link>
                    {" · "}{t(`profile.referralStatus.${invitedBy.status as "pending"}`)}
                  </p>
                )}
                {invited.length > 0 && (
                  <ul className="space-y-1.5">{invited.map((r) => r.referred && (
                    <li key={r.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface-muted px-3 py-2 text-sm">
                      <Link href={`/dashboard/customers/${r.referred.id}`} className="truncate font-medium hover:underline">{r.referred.first_name} {r.referred.last_name ?? ""}</Link>
                      <Badge tone={r.status === "completed" ? "success" : "neutral"}>{t(`profile.referralStatus.${r.status as "pending"}`)}</Badge>
                    </li>
                  ))}</ul>
                )}
              </div>
            )}
            {!!couponsUsed?.length && (
              <div className="mt-5">
                <div className="mb-2 text-xs font-medium uppercase tracking-[0.12em] text-fg-subtle">{t("profile.couponsUsed")}</div>
                <ul className="space-y-1.5">{couponsUsed.map((r) => <li key={r.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface-muted px-3 py-2 text-sm"><span className="font-mono text-xs font-semibold" dir="ltr">{r.coupon?.code}</span><span className="text-xs text-fg-muted">{format.dateTime(new Date(r.created_at), { dateStyle: "medium" })}</span></li>)}</ul>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
