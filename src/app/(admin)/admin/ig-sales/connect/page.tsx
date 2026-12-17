import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { integrationState } from "@/lib/integration-state";
import { appOrigin } from "@/lib/request";
import { IG_WEBHOOK_PATH } from "@/lib/ig-sales/webhook";
import { ConnectPanel, CopyField } from "./connect-forms";

export const metadata = { title: "ربط الاستقبال" };
export const maxDuration = 60;

/** VAYRO's own Instagram: the webhook address to paste at Meta, the subscription button and the diagnosis. */
export default async function AdminIgSalesConnect() {
  await requirePlatformAdmin();
  const t = await getTranslations("admin.igSales.connect");
  const format = await getFormatter();
  const supabase = await createClient();
  const [ig, origin, { data: settings }] = await Promise.all([
    integrationState("instagram_vayro", null), appOrigin(),
    supabase.from("ig_sales_settings").select("last_webhook_at").eq("id", true).maybeSingle(),
  ]);
  const verifyToken = ig?.config.verifyToken ?? null;
  const hasSecret = !!ig?.hints.appSecret;

  return (
    <div className="space-y-6">
      <Link href="/admin/ig-sales" className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"><ArrowLeft className="size-4 rtl:rotate-180" />{t("back")}</Link>
      <PageHeader title={t("title")} description={t("subtitle")}
        actions={<Badge tone={settings?.last_webhook_at ? "success" : "warning"}>{settings?.last_webhook_at ? t("lastWebhook", { time: format.relativeTime(new Date(settings.last_webhook_at)) }) : t("noWebhookYet")}</Badge>} />
      {!ig ? (
        <Card className="space-y-1 p-4 text-sm"><p>{t("errors.not_configured")}</p><Link href="/admin/integrations" className="font-medium underline">{t("openIntegrations")}</Link></Card>
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>{t("stepsTitle")}</CardTitle><CardDescription>{t("stepsHint")}</CardDescription></CardHeader>
            <CardContent className="space-y-4 text-sm">
              <ol className="list-decimal space-y-3 ps-5">
                <li>{t("step1")} <Link href="/admin/integrations" className="font-medium underline">{t("openIntegrations")}</Link> <Badge tone={hasSecret ? "success" : "warning"}>{hasSecret ? t("secretSaved") : t("secretMissing")}</Badge></li>
                <li>{t("step2")}</li>
                <li>{t("step3")}</li>
                <li>{t("step4")}</li>
              </ol>
              <CopyField label={t("callbackUrl")} value={`${origin}${IG_WEBHOOK_PATH}`} />
              {verifyToken ? <CopyField label={t("verifyToken")} value={verifyToken} /> : <p className="text-warning-700">{t("verifyTokenMissing")}</p>}
              <p className="text-xs text-fg-subtle">{t("liveNote")}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>{t("actionsTitle")}</CardTitle><CardDescription>{t("actionsHint")}</CardDescription></CardHeader>
            <CardContent><ConnectPanel /></CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
