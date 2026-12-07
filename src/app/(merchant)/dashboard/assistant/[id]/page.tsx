import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { FacebookIcon, InstagramIcon } from "@/components/icons/social";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { FormAlert } from "@/components/forms/form-alert";
import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { ConversationControls, ReplyForm } from "../assistant-forms";
import { LiveRefresh } from "../live-refresh";

const DAY = 24 * 3600 * 1000;

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { merchantId } = await requireMerchant("customers.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = await getTranslations("assistant");
  const supabase = await createClient();
  const [{ data: conv }, { data: msgs }] = await Promise.all([
    supabase.from("conversations").select("id, platform, contact_name, status, handoff_reason, last_inbound_at").eq("id", id).eq("merchant_id", merchantId).maybeSingle(),
    supabase.from("conversation_messages").select("id, direction, author, body, created_at").eq("conversation_id", id).order("created_at").limit(300),
  ]);
  if (!conv) notFound();
  // eslint-disable-next-line react-hooks/purity -- request-time check of Meta's 24 h window
  const windowOpen = !!conv.last_inbound_at && Date.now() - new Date(conv.last_inbound_at).getTime() < DAY;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <LiveRefresh merchantId={merchantId} conversationId={conv.id} />
      <Link href="/dashboard/assistant" className="inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg"><ArrowLeft className="size-4 rtl:rotate-180" />{t("back")}</Link>
      <div className="flex flex-wrap items-center gap-3">
        {conv.platform === "instagram" ? <InstagramIcon className="size-5 text-[#E1306C]" /> : <FacebookIcon className="size-5 text-[#1877F2]" />}
        <h1 className="flex-1 text-xl font-semibold">{conv.contact_name || t("unknownContact")}</h1>
        <Badge tone={conv.status === "human" ? "warning" : "neutral"}>{t(`status.${conv.status}` as "status.bot")}</Badge>
        <ConversationControls id={conv.id} status={conv.status as "bot" | "human" | "closed"} />
      </div>
      {conv.status === "human" && conv.handoff_reason && <FormAlert>{t("needsYou")}: {conv.handoff_reason}</FormAlert>}
      <Card><CardContent className="space-y-3" data-testid="thread">
        {(msgs ?? []).map((m) => (
          <div key={m.id} className={cn("flex", m.direction === "out" ? "justify-end" : "justify-start")}>
            <div className={cn("max-w-[80%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm", m.direction === "in" ? "bg-surface-sunken" : m.author === "assistant" ? "bg-lime-100 text-ink-900 dark:bg-lime-300/15 dark:text-lime-100" : "bg-ink-900 text-white dark:bg-white dark:text-ink-900")}>
              {m.body}
              <div className="mt-1 text-[10px] opacity-60">{m.direction === "out" ? t(`author.${m.author}` as "author.staff") + " · " : ""}{new Date(m.created_at).toLocaleString("fr-TN", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Tunis" })}</div>
            </div>
          </div>
        ))}
        {!msgs?.length && <p className="text-sm text-fg-muted">{t("noMessages")}</p>}
      </CardContent></Card>
      <ReplyForm id={conv.id} windowOpen={windowOpen} />
    </div>
  );
}
