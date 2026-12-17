import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { ArrowLeft, ExternalLink, History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { OLD_REPLY_MAX_AGE_MS, WINDOW_MS, unansweredCustomerMessages, type IgMessage } from "@/lib/ig-sales/core";
import { CopyButton } from "../setup/setup-forms";
import { StatusBadge } from "../ig-sales-forms";

export const metadata = { title: "محادثات قديمة" };

const clock = () => Date.now();

/**
 * «محادثات قديمة»: conversations whose 24 h window is closed while the customer's last message is unanswered.
 * Instagram no longer lets the app answer them: each comes with a reply ready to copy and send by hand from the
 * Instagram app (written once per conversation by the assistant). Nothing is sent from here.
 */
export default async function AdminIgSalesOld() {
  await requirePlatformAdmin();
  const t = await getTranslations("admin.igSales");
  const format = await getFormatter();
  const supabase = await createClient();
  const now = clock();
  const { data: threads } = await supabase.from("ig_sales_threads").select("id, customer_username, status, messages, last_customer_message_at, old_reply_at")
    .in("status", ["bot", "needs_raed"]).lt("last_customer_message_at", new Date(now - WINDOW_MS).toISOString()).gte("last_customer_message_at", new Date(now - OLD_REPLY_MAX_AGE_MS).toISOString())
    .order("last_customer_message_at", { ascending: false }).limit(100);
  const open = (threads ?? []).filter((th) => {
    const messages = (Array.isArray(th.messages) ? th.messages : []) as unknown as IgMessage[];
    return messages.length > 0 && !messages[messages.length - 1]!.fromUs;
  });
  const { data: drafts } = open.length
    ? await supabase.from("ig_sales_drafts").select("id, thread_id, kind, draft_text, created_at").eq("status", "pending").in("kind", ["old", "reply", "concierge"]).in("thread_id", open.map((th) => th.id)).order("created_at", { ascending: false })
    : { data: [] };
  // the reply written for the reopening first, else the newest reply waiting, plus the concierge's message if one waits
  const pick = (id: string) => {
    const mine = (drafts ?? []).filter((d) => d.thread_id === id);
    return { reply: mine.find((d) => d.kind === "old") ?? mine.find((d) => d.kind === "reply") ?? null, concierge: mine.find((d) => d.kind === "concierge") ?? null };
  };
  const safe = (u: string | null) => (u && /^[A-Za-z0-9._]{1,30}$/.test(u) ? u : null);

  return (
    <div className="space-y-6">
      <Link href="/admin/ig-sales" className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"><ArrowLeft className="size-4 rtl:rotate-180" />{t("back")}</Link>
      <PageHeader title={t("old.title")} description={t("old.subtitle")} />
      {!open.length ? <EmptyState icon={<History />} title={t("old.empty")} description={t("old.emptyHint")} /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {open.map((th) => {
            const user = safe(th.customer_username);
            const { reply, concierge } = pick(th.id);
            const messages = (Array.isArray(th.messages) ? th.messages : []) as unknown as IgMessage[];
            const asked = unansweredCustomerMessages(messages).map((m) => m.text).join("\n");
            return (
              <Card key={th.id} data-testid="ig-old-row">
                <CardContent className="space-y-3 pt-5">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <Link href={`/admin/ig-sales/${th.id}`} className="font-medium hover:underline" dir="ltr">{user ? `@${user}` : t("unknownCustomer")}</Link>
                    <StatusBadge status={th.status} />
                    {th.last_customer_message_at && <span className="text-xs text-fg-muted">{t("old.lastMessage", { time: format.relativeTime(new Date(th.last_customer_message_at), now) })}</span>}
                    {user && <a href={`https://www.instagram.com/${user}/`} target="_blank" rel="noreferrer" className="ms-auto inline-flex items-center gap-1 text-xs underline"><ExternalLink className="size-3.5" />{t("old.openInstagram")}</a>}
                  </div>
                  {asked && <p className="rounded-lg bg-surface-sunken p-2 text-xs text-fg-muted" dir="auto"><span className="font-medium">{t("answers")}: </span>{asked.slice(0, 600)}</p>}
                  {reply ? (
                    <>
                      <p className="whitespace-pre-wrap text-sm" dir="auto">{reply.draft_text}</p>
                      <div className="flex items-center justify-end gap-2">{reply.kind === "reply" && <Badge>{t("old.earlierDraft")}</Badge>}<CopyButton text={reply.draft_text} label={t("old.copy")} /></div>
                    </>
                  ) : <p className="text-sm text-fg-muted">{th.status === "bot" && !th.old_reply_at ? t("old.pending") : t("old.none")}</p>}
                  {concierge && (
                    <div className="space-y-2 border-t border-border pt-3">
                      <Badge tone="lime">{t("conciergeDraft")}</Badge>
                      <p className="whitespace-pre-wrap text-sm" dir="auto">{concierge.draft_text}</p>
                      <div className="flex justify-end"><CopyButton text={concierge.draft_text} label={t("old.copy")} /></div>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
