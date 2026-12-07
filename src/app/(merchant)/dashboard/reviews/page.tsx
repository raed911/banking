import { getFormatter, getTranslations } from "next-intl/server";
import { MessageCircle, Send, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard } from "@/components/ui/stat-card";
import { EmptyState } from "@/components/ui/states";
import { FormAlert } from "@/components/forms/form-alert";
import { requireMerchant } from "@/lib/auth/session";
import { baseUrlForMerchant } from "@/lib/brand";
import { can } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { FeedbackStatusButton, ReviewAutomationForm, ReviewLinkForm, ReviewQr } from "./review-forms";

const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString();

export default async function ReviewsPage() {
  const { merchantId, permissions } = await requireMerchant("customers.view");
  const t = await getTranslations("reviews");
  const format = await getFormatter();
  const supabase = await createClient();
  const db = createAdminClient();
  const since = daysAgo(30);
  const [{ data: m }, { data: auto }, { data: feedback }, { count: clicks }, { count: messages }, { data: integ }, base] = await Promise.all([
    supabase.from("merchants").select("name, review_url").eq("id", merchantId).single(),
    supabase.from("automations").select("id, enabled, delay_minutes, cooldown_days, message").eq("merchant_id", merchantId).eq("kind", "review").maybeSingle(),
    supabase.from("customer_feedback").select("id, rating, message, contact, source, status, created_at, customer:customers(first_name, last_name, phone)").eq("merchant_id", merchantId).order("created_at", { ascending: false }).limit(50),
    db.from("review_clicks").select("id", { count: "exact", head: true }).eq("merchant_id", merchantId).gte("created_at", since),
    db.from("customer_feedback").select("id", { count: "exact", head: true }).eq("merchant_id", merchantId).gte("created_at", since),
    db.from("integrations").select("provider, status").in("provider", ["apple_wallet", "google_wallet"]).or(`merchant_id.is.null,merchant_id.eq.${merchantId}`),
    baseUrlForMerchant(merchantId),
  ]);
  const { count: asked } = auto
    ? await db.from("campaign_deliveries").select("id, campaign:campaigns!inner(automation_id)", { count: "exact", head: true }).eq("merchant_id", merchantId).eq("campaign.automation_id", auto.id).eq("status", "sent").gte("created_at", since)
    : { count: 0 };
  const walletReady = (integ ?? []).some((i) => i.status === "verified");
  const open = (feedback ?? []).filter((f) => f.status === "new").length;

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("subtitle")} />
      {!m?.review_url && <FormAlert>{t("noLink")}</FormAlert>}

      <div className="grid gap-4 sm:grid-cols-3" data-testid="review-stats">
        <StatCard label={t("stats.asked")} value={asked ?? 0} icon={<Send className="size-4" />} />
        <StatCard label={t("stats.clicks")} value={clicks ?? 0} icon={<Star className="size-4" />} />
        <StatCard label={t("stats.messages")} value={messages ?? 0} icon={<MessageCircle className="size-4" />} />
      </div>
      <p className="-mt-3 text-xs text-fg-muted">{t("stats.note")}</p>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Card><CardContent className="space-y-4">
            <h2 className="font-semibold">{t("link.title")}</h2>
            <ReviewLinkForm url={m?.review_url ?? null} canEdit={can(permissions, "settings.manage")} />
          </CardContent></Card>
          <Card><CardContent className="space-y-4">
            <h2 className="font-semibold">{t("auto.title")}</h2>
            {!walletReady && <FormAlert>{t("auto.noWallet")}</FormAlert>}
            <ReviewAutomationForm a={auto} canEdit={can(permissions, "campaigns.manage")} />
          </CardContent></Card>
          <Card><CardContent className="space-y-4">
            <h2 className="font-semibold">{t("qr.title")}</h2>
            <ReviewQr url={`${base}/avis/${merchantId}`} name={m?.name ?? "vayro"} />
          </CardContent></Card>
        </div>

        <Card><CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">{t("inbox.title")}</h2>{open > 0 && <Badge tone="lime">{t("inbox.new", { count: open })}</Badge>}</div>
          {!feedback?.length ? <EmptyState icon={<MessageCircle className="size-5" />} title={t("inbox.empty")} description={t("inbox.emptyHint")} /> : (
            <ul className="divide-y divide-border rounded-xl border border-border" data-testid="feedback-list">
              {feedback.map((f) => {
                const who = f.customer ? [f.customer.first_name, f.customer.last_name].filter(Boolean).join(" ") : t("inbox.anonymous");
                const contact = f.contact ?? f.customer?.phone ?? null;
                return (
                  <li key={f.id} className="space-y-2 p-3.5 text-sm" data-status={f.status}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{who}</span>
                      {f.rating && <span className="text-amber-500" aria-label={t("inbox.rating", { count: f.rating })} dir="ltr">{"★".repeat(f.rating)}<span className="text-ink-200">{"★".repeat(5 - f.rating)}</span></span>}
                      <Badge tone={f.source === "qr" ? "info" : "neutral"}>{t(`inbox.source.${f.source as "card" | "qr"}`)}</Badge>
                      {f.status === "new" && <Badge tone="lime" dot>{t("inbox.statusNew")}</Badge>}
                      <span className="ms-auto text-xs text-fg-muted">{format.dateTime(new Date(f.created_at), { dateStyle: "medium", timeStyle: "short" })}</span>
                    </div>
                    <p className="whitespace-pre-line">{f.message}</p>
                    <div className="flex flex-wrap items-center gap-3">
                      {contact && <a href={contact.includes("@") ? `mailto:${contact}` : `tel:${contact.replace(/\s/g, "")}`} className="text-xs text-fg-muted underline" dir="ltr">{contact}</a>}
                      {can(permissions, "customers.manage") && <span className="ms-auto"><FeedbackStatusButton id={f.id} status={f.status as "new" | "handled"} /></span>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent></Card>
      </div>
    </div>
  );
}
