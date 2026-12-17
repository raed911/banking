import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { BotMessageSquare, FlaskConical, History, MessageSquareText, Palette, Zap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { integrationState } from "@/lib/integration-state";
import { tunisDayStart, windowRemainingMs } from "@/lib/ig-sales/core";
import { IgSalesSettingsForm, PollNowButton, StatusBadge } from "./ig-sales-forms";

export const metadata = { title: "مساعد المبيعات" };

const clock = () => Date.now();

export default async function AdminIgSales() {
  await requirePlatformAdmin();
  const t = await getTranslations("admin.igSales");
  const format = await getFormatter();
  const supabase = await createClient();
  const [{ data: settings }, { data: threads }, { data: pending }, { data: calls }, ig, anthropic] = await Promise.all([
    supabase.from("ig_sales_settings").select("*").eq("id", true).maybeSingle(),
    supabase.from("ig_sales_threads").select("id, customer_username, status, last_message_at, last_customer_message_at, handoff_reason").order("last_message_at", { ascending: false, nullsFirst: false }).limit(100),
    supabase.from("ig_sales_drafts").select("thread_id").eq("status", "pending").limit(500),
    supabase.from("ig_sales_calls").select("input_tokens, output_tokens").gte("created_at", tunisDayStart()).limit(10000),
    integrationState("instagram_vayro", null),
    integrationState("anthropic", null),
  ]);
  const auto = settings?.mode === "auto";
  const withDraft = new Set((pending ?? []).map((d) => d.thread_id));
  const usage = (calls ?? []).reduce((a, c) => ({ input: a.input + c.input_tokens, output: a.output + c.output_tokens }), { input: 0, output: 0 });
  const now = clock();
  const windowText = (iso: string | null) => {
    const ms = windowRemainingMs(iso, now);
    if (!ms) return null;
    return t("windowLeft", { h: Math.floor(ms / 3_600_000), m: Math.floor((ms % 3_600_000) / 60_000) });
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("subtitle")} actions={<div className="flex items-center gap-2">{auto ? <Badge tone="lime"><Zap />{t("autoOn")}</Badge> : <Badge tone="warning"><FlaskConical />{t("trial")}</Badge>}{ig && <PollNowButton />}</div>} />
      <Card className="border-warning-500/30 bg-warning-50/50 p-4 text-sm dark:bg-warning-500/5" data-testid="ig-mode-note">{auto ? t("autoNote") : t("trialNote")}</Card>
      <div className="flex flex-wrap gap-4 text-sm">
        <Link href="/admin/ig-sales/setup" className="inline-flex items-center gap-1.5 font-medium underline" data-testid="ig-setup-link"><Palette className="size-4" />{t("setup.title")}</Link>
        <Link href="/admin/ig-sales/old" className="inline-flex items-center gap-1.5 font-medium underline" data-testid="ig-old-link"><History className="size-4" />{t("old.title")}</Link>
      </div>
      {(!ig || !anthropic) && (
        <Card className="space-y-1 p-4 text-sm">
          {!ig && <p>{t("notConfigured")}</p>}
          {!anthropic && <p>{t("anthropicMissing")}</p>}
          <Link href="/admin/integrations" className="font-medium underline">{t("openIntegrations")}</Link>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Card className="overflow-hidden">
          <CardHeader><CardTitle>{t("threads")}</CardTitle></CardHeader>
          {!threads?.length ? <EmptyState icon={<MessageSquareText />} title={t("empty")} /> : (
            <div className="divide-y divide-border border-t border-border">
              {threads.map((th) => {
                const win = windowText(th.last_customer_message_at);
                return (
                  <Link key={th.id} href={`/admin/ig-sales/${th.id}`} className="flex flex-wrap items-center gap-2 px-5 py-3 hover:bg-surface-muted" data-testid="ig-thread-row">
                    <span className="font-medium" dir="ltr">{th.customer_username ? `@${th.customer_username}` : t("unknownCustomer")}</span>
                    <StatusBadge status={th.status} />
                    {withDraft.has(th.id) && <Badge tone="lime"><BotMessageSquare />{t("hasDraft")}</Badge>}
                    <span className="ms-auto flex flex-wrap items-center gap-3 text-xs text-fg-muted">
                      <span className={win ? "" : "text-fg-subtle"}>{win ?? t("windowClosed")}</span>
                      {th.last_message_at && <span>{format.relativeTime(new Date(th.last_message_at), now)}</span>}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{t("usageToday")}</CardTitle>
              <CardDescription>{settings ? t("capsLine", { hourly: settings.hourly_cap, daily: settings.daily_cap }) : null}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              <p className="text-2xl font-semibold">{t("calls", { count: calls?.length ?? 0 })}</p>
              <p className="text-fg-muted">{t("tokens", { input: format.number(usage.input), output: format.number(usage.output) })}</p>
              <p className="pt-2 text-xs text-fg-subtle">{settings?.last_polled_at ? t("lastPoll", { time: format.relativeTime(new Date(settings.last_polled_at), now) }) : t("neverPolled")}</p>
              {settings?.last_poll_error && <p className="text-xs text-danger-700">{t("pollError", { error: settings.last_poll_error })}</p>}
            </CardContent>
          </Card>
          {settings && (
            <Card id="settings">
              <CardHeader><CardTitle>{t("settings.title")}</CardTitle></CardHeader>
              <CardContent><IgSalesSettingsForm settings={settings} /></CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
