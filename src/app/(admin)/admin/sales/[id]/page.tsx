import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowLeft, Store } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { RepReport } from "@/components/sales/rep-report";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatTND } from "@/lib/utils";
import { AssignMerchant, DetachMerchantButton, PayMonthButton, SalesRepForm } from "../sales-forms";

export default async function AdminSalesRep({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = await getTranslations("admin.sales");
  const locale = await getLocale();
  const supabase = await createClient();
  const [{ data: rep }, { data: free }] = await Promise.all([
    supabase.from("sales_reps").select("*").eq("id", id).maybeSingle(),
    supabase.from("merchants").select("id, name, city").is("partner_id", null).is("sales_rep_id", null).order("created_at", { ascending: false }).limit(300),
  ]);
  if (!rep) notFound();
  const monthLabel = (d: string) => new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
  const tnd = (m: number) => formatTND(m, locale === "ar" ? "ar-TN" : "fr-TN");
  return (
    <div className="space-y-6">
      <Link href="/admin/sales" className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"><ArrowLeft className="size-4 rtl:rotate-180" />{t("title")}</Link>
      <PageHeader title={rep.full_name} description={<span dir="ltr">{rep.email}{rep.phone ? ` · ${rep.phone}` : ""}</span>}
        actions={<div className="flex flex-wrap items-center gap-2">
          {rep.demo_merchant_id && <Link href={`/admin/merchants/${rep.demo_merchant_id}`} data-testid="rep-demo-link" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-strong px-3 text-sm font-medium hover:bg-surface-sunken"><Store className="size-4" />{t("openDemo")}</Link>}
          {rep.end_date ? <Badge>{t("left")}</Badge> : !rep.user_id ? <Badge tone="warning">{t("notLinked")}</Badge> : null}
        </div>} />
      <RepReport rep={rep}
        payButton={(month, total) => <PayMonthButton repId={rep.id} month={month} label={`${monthLabel(month)} — ${tnd(total)}`} />}
        merchantAction={(merchantId) => <DetachMerchantButton repId={rep.id} merchantId={merchantId} />} />
      <Card>
        <CardHeader><CardTitle>{t("assign")}</CardTitle><CardDescription>{t("assignHint")}</CardDescription></CardHeader>
        <CardContent><AssignMerchant repId={rep.id} merchants={free ?? []} /></CardContent>
      </Card>
      <Card><CardHeader><CardTitle>{t("edit")}</CardTitle></CardHeader><CardContent><SalesRepForm rep={rep} /></CardContent></Card>
    </div>
  );
}
