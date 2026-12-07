import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Bot, MessageCircle, UserRound } from "lucide-react";
import { FacebookIcon, InstagramIcon } from "@/components/icons/social";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { FormAlert } from "@/components/forms/form-alert";
import { requireMerchant } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { AssistantSettingsForm, DisconnectButton, PagePicker } from "./assistant-forms";
import { LiveRefresh } from "./live-refresh";

const META_ERRORS = ["state", "denied", "not_configured", "exchange"];

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ pick?: string; meta?: string }> }) {
  const { merchantId, permissions } = await requireMerchant("customers.manage");
  const t = await getTranslations("assistant");
  const sp = await searchParams;
  const canSetup = can(permissions, "settings.manage");
  const supabase = await createClient();
  const month = new Date().toISOString().slice(0, 7) + "-01";
  const [{ data: settings }, { data: channels }, { data: convs }, { data: usage }, { data: integ }] = await Promise.all([
    supabase.from("assistant_settings").select("enabled, booking_enabled, business_info, tone, monthly_reply_cap").eq("merchant_id", merchantId).maybeSingle(),
    supabase.from("social_channels").select("id, platform, name, username, status, last_error").eq("merchant_id", merchantId).neq("status", "disconnected").order("platform"),
    supabase.from("conversations").select("id, platform, contact_name, status, unread, handoff_reason, last_message_at").eq("merchant_id", merchantId).order("last_message_at", { ascending: false }).limit(50),
    supabase.from("assistant_usage").select("replies").eq("merchant_id", merchantId).eq("month", month).maybeSingle(),
    createAdminClient().from("integrations").select("provider, status").is("merchant_id", null).in("provider", ["meta", "anthropic"]),
  ]);
  const verified = (p: string) => (integ ?? []).some((i) => i.provider === p && i.status === "verified");
  const ready = verified("meta");
  const aiReady = verified("anthropic");
  const metaErr = sp.meta && META_ERRORS.includes(sp.meta) ? sp.meta : null;
  const cap = settings?.monthly_reply_cap ?? 1000;
  const Icon = (p: string) => (p === "instagram" ? <InstagramIcon className="size-4 text-[#E1306C]" /> : <FacebookIcon className="size-4 text-[#1877F2]" />);

  return (
    <div className="space-y-6">
      <LiveRefresh merchantId={merchantId} />
      <PageHeader title={t("title")} description={t("subtitle")} />
      {!ready && <FormAlert>{t("notReady")}</FormAlert>}
      {ready && !aiReady && <div className="rounded-xl border border-info-500/20 bg-info-50 px-3.5 py-3 text-sm text-info-700 dark:bg-info-500/10" data-testid="ai-off">{t("aiOff")}</div>}
      {metaErr && <FormAlert>{t(`metaErrors.${metaErr}` as "metaErrors.state")}</FormAlert>}

      <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        <div className="space-y-6">
          <Card><CardContent className="space-y-4">
            <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">{t("channels")}</h2>
              {canSetup && ready && <Button asChild size="sm"><a href="/api/meta/connect" data-testid="connect-meta"><FacebookIcon />{t("connect")}</a></Button>}</div>
            {sp.pick === "1" && canSetup && <PagePicker />}
            {channels?.length ? (
              <ul className="divide-y divide-border rounded-xl border border-border" data-testid="channels">
                {channels.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                    {Icon(c.platform)}
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.name}</span>{c.username && <span className="block truncate text-xs text-fg-muted">@{c.username}</span>}
                      {c.status === "error" && <span className="block text-xs text-danger-600">{t("channelError")}</span>}</span>
                    <Badge tone={c.status === "active" ? "success" : "danger"}>{t(`channelStatus.${c.status}` as "channelStatus.active")}</Badge>
                    {canSetup && <DisconnectButton id={c.id} />}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-fg-muted">{t("noChannels")}</p>}
            <p className="text-xs text-fg-muted">{t("igHint")}</p>
          </CardContent></Card>

          <Card><CardContent className="space-y-2">
            <h2 className="font-semibold">{t("usage")}</h2>
            <p className="text-sm text-fg-muted" data-testid="usage">{t("usageValue", { used: usage?.replies ?? 0, cap })}</p>
            <div className="h-2 overflow-hidden rounded-full bg-surface-sunken"><div className="h-full bg-lime-400" style={{ width: `${Math.min(100, ((usage?.replies ?? 0) / cap) * 100)}%` }} /></div>
          </CardContent></Card>

          {canSetup && <Card><CardContent><h2 className="mb-4 font-semibold">{t("settings")}</h2>
            <AssistantSettingsForm s={{ enabled: settings?.enabled ?? false, booking_enabled: settings?.booking_enabled ?? true, business_info: settings?.business_info ?? "", tone: settings?.tone ?? "" }} />
          </CardContent></Card>}
        </div>

        <Card className="self-start"><CardContent className="space-y-4">
          <h2 className="font-semibold">{t("conversations")}</h2>
          {!convs?.length ? <EmptyState icon={<MessageCircle />} title={t("noConversations")} /> : (
            <ul className="divide-y divide-border" data-testid="conversations">
              {convs.map((c) => (
                <li key={c.id}><Link href={`/dashboard/assistant/${c.id}`} className="flex items-center gap-3 py-3 text-sm hover:bg-surface-sunken/50">
                  {Icon(c.platform)}
                  <span className="min-w-0 flex-1"><span className={c.unread ? "font-semibold" : ""}>{c.contact_name || t("unknownContact")}</span>
                    {c.handoff_reason && c.status === "human" && <span className="block truncate text-xs text-warning-700">{t("needsYou")}: {c.handoff_reason}</span>}</span>
                  {c.unread > 0 && <Badge tone="lime">{c.unread}</Badge>}
                  <Badge tone={c.status === "bot" ? "neutral" : c.status === "human" ? "warning" : "neutral"}>{c.status === "bot" ? <Bot className="size-3" /> : <UserRound className="size-3" />}{t(`status.${c.status}` as "status.bot")}</Badge>
                  <time className="hidden text-xs text-fg-muted sm:block">{new Date(c.last_message_at).toLocaleString("fr-TN", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Tunis" })}</time>
                </Link></li>
              ))}
            </ul>
          )}
        </CardContent></Card>
      </div>
    </div>
  );
}
