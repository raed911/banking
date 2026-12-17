import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { ArrowLeft, Hand } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { signupUrl, windowRemainingMs, type IgMessage, type ThreadMedia } from "@/lib/ig-sales/core";
import { SITE_URL } from "@/lib/ig-sales/server";
import { publicAssetUrl } from "@/lib/storage";
import { cn } from "@/lib/utils";
import { DraftActions, StatusBadge, ThreadStatusButtons } from "../ig-sales-forms";
import { CopyButton } from "../setup/setup-forms";

const clock = () => Date.now();

export default async function AdminIgSalesThread({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformAdmin();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = await getTranslations("admin.igSales");
  const format = await getFormatter();
  const supabase = await createClient();
  const [{ data: thread }, { data: drafts }, { data: runs }] = await Promise.all([
    supabase.from("ig_sales_threads").select("*").eq("id", id).maybeSingle(),
    supabase.from("ig_sales_drafts").select("*").eq("thread_id", id).order("created_at", { ascending: false }).limit(30),
    supabase.from("account_setup_runs").select("id, status, created_at").eq("thread_id", id).order("created_at", { ascending: false }).limit(10),
  ]);
  if (!thread) notFound();
  const messages = (Array.isArray(thread.messages) ? thread.messages : []) as unknown as IgMessage[];
  const now = clock();
  const ms = windowRemainingMs(thread.last_customer_message_at, now);
  const pending = (drafts ?? []).filter((d) => d.status === "pending");
  const history = (drafts ?? []).filter((d) => d.status !== "pending");
  const media = (Array.isArray(thread.media) ? thread.media : []) as unknown as ThreadMedia[];
  const { data: merchant } = thread.merchant_id ? await supabase.from("merchants").select("id, name").eq("id", thread.merchant_id).maybeSingle() : { data: null };
  const link = thread.signup_code ? signupUrl(SITE_URL, thread.signup_code) : null;
  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="space-y-6">
      <Link href="/admin/ig-sales" className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"><ArrowLeft className="size-4 rtl:rotate-180" />{t("back")}</Link>
      <PageHeader title={<span dir="ltr">{thread.customer_username ? `@${thread.customer_username}` : t("unknownCustomer")}</span>}
        description={ms ? t("windowLeft", { h: Math.floor(ms / 3_600_000), m: Math.floor((ms % 3_600_000) / 60_000) }) : t("windowClosed")}
        actions={<StatusBadge status={thread.status} />} />

      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <Card>
          <CardContent className="space-y-3 pt-5">
            {messages.map((m) => (
              <div key={m.id} className={cn("flex", m.fromUs ? "justify-end" : "justify-start")}>
                <div className={cn("max-w-[80%] rounded-2xl px-4 py-2 text-sm", m.fromUs ? "bg-ink-900 text-white dark:bg-lime-300 dark:text-ink-900" : "bg-surface-sunken")}>
                  <p className="whitespace-pre-wrap" dir="auto">{m.text}</p>
                  <p className="mt-1 text-[11px] opacity-60">{m.fromUs ? t("us") : t("customer")} · {when(m.at)}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>{t("draft")}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {!pending.length ? <p className="text-sm text-fg-muted">{t("noDraft")}</p> : pending.map((current) => (
                <div key={current.id} className="space-y-3 border-b border-border pb-4 last:border-0 last:pb-0">
                  {current.kind === "concierge" && <Badge tone="lime">{t("conciergeDraft")}</Badge>}
                  {current.kind === "old" && <Badge tone="info">{t("oldDraft")}</Badge>}
                  {current.handoff && <Badge tone="warning"><Hand />{t("handoff")}{current.handoff_reason ? ` · ${current.handoff_reason}` : ""}</Badge>}
                  {current.answers_text && <p className="rounded-lg bg-surface-sunken p-2 text-xs text-fg-muted" dir="auto"><span className="font-medium">{t("answers")}: </span>{current.answers_text}</p>}
                  {current.error && <p className="text-xs text-danger-700" dir="ltr">{current.error}</p>}
                  {current.kind === "old"
                    ? <p className="whitespace-pre-wrap text-sm" dir="auto">{current.draft_text}</p>
                    : <DraftActions key={current.id} draftId={current.id} text={current.draft_text} windowOpen={ms > 0} />}
                  {(current.kind === "old" || ms <= 0) && <div className="flex justify-end"><CopyButton text={current.draft_text} label={t("old.copy")} /></div>}
                  {current.kind !== "concierge" && <p className="text-xs text-fg-subtle">{t("tokensUsed", { model: current.model, input: current.input_tokens, output: current.output_tokens })}</p>}
                </div>
              ))}
            </CardContent>
          </Card>
          <Card data-testid="ig-thread-account">
            <CardHeader><CardTitle>{t("account.title")}</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              {merchant
                ? <p>{t("account.linked")}: <Link href={`/admin/merchants/${merchant.id}`} className="font-medium underline" dir="auto">{merchant.name}</Link></p>
                : <p className="text-fg-muted">{t("account.notLinked")}</p>}
              {link && <p className="break-all text-xs text-fg-muted">{t("account.signupLink")}: <span className="font-mono" dir="ltr">{link}</span></p>}
              {media.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {media.map((m) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <a key={m.path} href={publicAssetUrl(m.path)!} target="_blank" rel="noreferrer"><img src={publicAssetUrl(m.path)!} alt="" className="size-16 rounded-lg border border-border bg-white object-contain" /></a>
                  ))}
                </div>
              )}
              {(runs ?? []).map((r) => (
                <Link key={r.id} href={`/admin/ig-sales/setup?run=${r.id}`} className="flex items-center gap-2 hover:underline"><Badge>{t(`setup.status.${r.status}` as "setup.status.queued")}</Badge><span className="text-xs text-fg-muted">{when(r.created_at)}</span></Link>
              ))}
              {merchant && <Link href={`/admin/ig-sales/setup?merchant=${merchant.id}&thread=${thread.id}`} className="inline-block font-medium underline">{t("account.newRun")}</Link>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>{t("statusTitle")}</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              <ThreadStatusButtons threadId={thread.id} status={thread.status} />
              {thread.handoff_reason && <p className="text-xs text-fg-muted">{thread.handoff_reason}</p>}
            </CardContent>
          </Card>
          {history.length > 0 && (
            <Card>
              <CardHeader><CardTitle>{t("history")}</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {history.map((d) => (
                  <div key={d.id} className="space-y-1 border-b border-border pb-3 last:border-0 last:pb-0">
                    <div className="flex items-center gap-2 text-xs text-fg-muted"><Badge>{t(`draftStatus.${d.status}` as "draftStatus.pending")}</Badge>{d.auto_sent && <Badge tone="lime">{t("autoSent")}</Badge>}{when(d.created_at)}</div>
                    <p className="whitespace-pre-wrap text-sm" dir="auto">{d.sent_text ?? d.draft_text}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
