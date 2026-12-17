import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { AlertTriangle, ArrowLeft, Bell, Hourglass, MessageCircle, Palette, Search, Zap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicAssetUrl } from "@/lib/storage";
import { windowRemainingMs, type ThreadMedia } from "@/lib/ig-sales/core";
import { autoQueueDecision } from "@/lib/account-setup/core";
import { loadRunView } from "@/lib/account-setup/server";
import { DraftActions } from "../ig-sales-forms";
import { CopyButton, QueueForm, RequeueForm, RunEditor, TestPushButton } from "./setup-forms";

export const metadata = { title: "تجهيز الحساب" };
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TONE = { queued: "info", designed: "warning", applying: "warning", applied: "success", rejected: "neutral" } as const;
type Params = { run?: string; merchant?: string; thread?: string; q?: string };
type Auto = { state?: string; reason?: string } | null;
type Push = { state?: string; reason?: string | null; at?: string } | null;
const clock = () => Date.now();

/** «تجهيز الحساب»: the concierge's monitor — what the cron queued, what the designer made, what was applied and sent. */
export default async function AdminAccountSetup({ searchParams }: { searchParams: Promise<Params> }) {
  await requirePlatformAdmin();
  const sp = await searchParams;
  const t = await getTranslations("admin.igSales.setup");
  if (sp.run) return UUID.test(sp.run) ? <RunDetail runId={sp.run} /> : notFound();
  if (sp.merchant) return UUID.test(sp.merchant) && (!sp.thread || UUID.test(sp.thread)) ? <NewRun merchantId={sp.merchant} threadId={sp.thread ?? null} /> : notFound();

  const format = await getFormatter();
  const supabase = await createClient();
  const [{ data: runs }, { data: settings }, { data: linked }, { data: found }] = await Promise.all([
    supabase.from("account_setup_runs").select("id, status, source, revision, auto, error, test_push, owner_card_id, created_at, applied_at, thread_id, merchant_id, merchant:merchants(name), thread:ig_sales_threads(customer_username)").order("created_at", { ascending: false }).limit(100),
    supabase.from("ig_sales_settings").select("concierge_auto, last_poll_error").eq("id", true).maybeSingle(),
    supabase.from("ig_sales_threads").select("id, customer_username, merchant_id, media, handoff_reason, last_customer_message_at, merchant:merchants(name)").not("merchant_id", "is", null).order("merchant_linked_at", { ascending: false }).limit(30),
    sp.q?.trim() ? supabase.rpc("admin_merchants", { p_search: sp.q.trim().slice(0, 80), p_limit: 8 }) : Promise.resolve({ data: null }),
  ]);
  const ids = (runs ?? []).map((r) => r.id);
  const { data: dms } = ids.length ? await supabase.from("ig_sales_drafts").select("setup_run_id, status").eq("kind", "concierge").in("setup_run_id", ids) : { data: [] };
  const dmOf = new Map((dms ?? []).map((d) => [d.setup_run_id, d.status]));
  const busy = new Set((runs ?? []).flatMap((r) => [r.thread_id, r.merchant_id]));
  const now = clock();
  const waiting = (linked ?? []).filter((th) => !busy.has(th.id) && !busy.has(th.merchant_id)).map((th) => {
    const media = Array.isArray(th.media) ? (th.media as unknown as ThreadMedia[]) : [];
    const d = autoQueueDecision({ merchantId: th.merchant_id, mediaCount: media.length, hasRun: false, handoffReason: th.handoff_reason, lastCustomerMessageAt: th.last_customer_message_at }, now);
    return { ...th, images: media.length, reason: d.queue ? "next_run" : d.reason };
  });
  const stopped = settings?.last_poll_error?.startsWith("concierge stopped") ? settings.last_poll_error : null;

  return (
    <div className="space-y-6">
      <Link href="/admin/ig-sales" className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"><ArrowLeft className="size-4 rtl:rotate-180" />{t("back")}</Link>
      <PageHeader title={t("title")} description={t("subtitle")}
        actions={<div className="flex items-center gap-2"><Badge tone={settings?.concierge_auto ? "lime" : "warning"}>{settings?.concierge_auto ? <Zap /> : null}{settings?.concierge_auto ? t("autoOn") : t("autoOff")}</Badge><Link href="/admin/ig-sales#settings" className="text-sm underline">{t("switch")}</Link></div>} />
      <Card className="border-warning-500/30 bg-warning-50/50 p-4 text-sm dark:bg-warning-500/5">{settings?.concierge_auto ? t("autoOnNote") : t("autoOffNote")}</Card>
      {stopped && <Card className="border-danger-500/40 p-4 text-sm text-danger-700" data-testid="setup-stopped"><p className="font-medium">{t("stopped")}</p><p className="mt-1 font-mono text-xs" dir="ltr">{stopped}</p></Card>}

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Card className="overflow-hidden">
            <CardHeader><CardTitle>{t("runs")}</CardTitle></CardHeader>
            {!runs?.length ? <EmptyState icon={<Palette />} title={t("empty")} description={t("emptyHint")} /> : (
              <div className="divide-y divide-border border-t border-border">
                {runs.map((r) => {
                  const auto = r.auto as Auto;
                  const push = r.test_push as Push;
                  const dm = dmOf.get(r.id);
                  return (
                    <Link key={r.id} href={`/admin/ig-sales/setup?run=${r.id}`} className="flex flex-wrap items-center gap-2 px-5 py-3 hover:bg-surface-muted" data-testid="setup-run-row">
                      <span className="font-medium" dir="auto">{r.merchant?.name ?? "—"}</span>
                      {r.thread?.customer_username && <span className="text-xs text-fg-muted" dir="ltr">@{r.thread.customer_username}</span>}
                      <Badge tone={TONE[r.status as keyof typeof TONE] ?? "neutral"}>{t(`status.${r.status}` as "status.queued")}</Badge>
                      {r.source === "auto" && <Badge>{t("sourceAuto")}</Badge>}
                      {auto?.state === "applied" && <Badge tone="lime"><Zap />{t("autoApplied")}</Badge>}
                      {r.status === "designed" && auto?.state === "manual" && <Badge tone="danger"><AlertTriangle />{t("needsYou")}</Badge>}
                      {r.error && <Badge tone="danger">{t("hasError")}</Badge>}
                      {dm && <Badge tone={dm === "pending" ? "warning" : dm === "dismissed" ? "neutral" : "success"}><MessageCircle />{t(`dm.${dm}` as "dm.pending")}</Badge>}
                      {r.owner_card_id && <Badge tone={push?.state === "sent" ? "success" : push?.state === "failed" || push?.state === "skipped" ? "danger" : "neutral"}><Bell />{push?.state ? t(`push.${push.state}` as "push.sent") : t("ownerEnrolled")}</Badge>}
                      <span className="ms-auto text-xs text-fg-muted">{format.relativeTime(new Date(r.applied_at ?? r.created_at))}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </Card>
          {waiting.length > 0 && (
            <Card className="overflow-hidden" data-testid="setup-waiting-threads">
              <CardHeader><CardTitle>{t("waitingTitle")}</CardTitle><CardDescription>{t("waitingHint")}</CardDescription></CardHeader>
              <div className="divide-y divide-border border-t border-border">
                {waiting.map((th) => (
                  <Link key={th.id} href={`/admin/ig-sales/${th.id}`} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm hover:bg-surface-muted">
                    <Hourglass className="size-4 text-fg-muted" />
                    <span className="font-medium" dir="auto">{th.merchant?.name ?? "—"}</span>
                    {th.customer_username && <span className="text-xs text-fg-muted" dir="ltr">@{th.customer_username}</span>}
                    <Badge>{t(`waitingReason.${th.reason}` as "waitingReason.no_image")}</Badge>
                    <span className="ms-auto text-xs text-fg-muted">{t("images", { count: th.images })}</span>
                  </Link>
                ))}
              </div>
            </Card>
          )}
        </div>
        <Card>
          <CardHeader><CardTitle>{t("manualTitle")}</CardTitle><CardDescription>{t("manualHint")}</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <form className="flex gap-2">
              <Input name="q" defaultValue={sp.q ?? ""} placeholder={t("searchMerchant")} maxLength={80} />
              <Button type="submit" variant="secondary" size="sm" aria-label={t("searchMerchant")}><Search /></Button>
            </form>
            {found && (found.length === 0 ? <p className="text-sm text-fg-muted">{t("noMerchant")}</p> : (
              <ul className="divide-y divide-border text-sm">
                {found.map((m) => (
                  <li key={m.id}><Link href={`/admin/ig-sales/setup?merchant=${m.id}`} className="flex items-center justify-between gap-2 py-2 hover:underline">
                    <span dir="auto">{m.name}</span><span className="text-xs text-fg-muted" dir="ltr">{m.owner_email}</span>
                  </Link></li>
                ))}
              </ul>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

async function NewRun({ merchantId, threadId }: { merchantId: string; threadId: string | null }) {
  const t = await getTranslations("admin.igSales.setup");
  const db = createAdminClient();
  const [{ data: merchant }, { data: thread }] = await Promise.all([
    db.from("merchants").select("id, name, industry").eq("id", merchantId).maybeSingle(),
    // only a conversation tied to this very merchant
    threadId ? db.from("ig_sales_threads").select("id, media, customer_username").eq("id", threadId).eq("merchant_id", merchantId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (!merchant) notFound();
  const media = ((Array.isArray(thread?.media) ? thread.media : []) as unknown as ThreadMedia[]).map((m) => ({ path: m.path, url: publicAssetUrl(m.path)! }));
  return (
    <div className="space-y-6">
      <Link href="/admin/ig-sales/setup" className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"><ArrowLeft className="size-4 rtl:rotate-180" />{t("title")}</Link>
      <PageHeader title={t("newFor", { merchant: merchant.name })} description={thread?.customer_username ? `@${thread.customer_username}` : t("manualHint")} />
      <Card className="max-w-2xl"><CardContent className="pt-5"><QueueForm merchantId={merchant.id} threadId={thread?.id ?? null} media={media} industry={merchant.industry} /></CardContent></Card>
    </div>
  );
}

async function RunDetail({ runId }: { runId: string }) {
  const t = await getTranslations("admin.igSales.setup");
  const format = await getFormatter();
  const view = await loadRunView(runId);
  if (!view) notFound();
  const { run, merchant, check, applied, inputs, dm, ownerCard } = view;
  const db = createAdminClient();
  const { data: thread } = run.thread_id ? await db.from("ig_sales_threads").select("id, customer_username, media, last_customer_message_at").eq("id", run.thread_id).maybeSingle() : { data: null };
  const auto = run.auto as Auto;
  const push = run.test_push as Push;
  const hasClients = view.customers > 0 || view.cards > 0;
  const windowOpen = windowRemainingMs(thread?.last_customer_message_at, clock()) > 0;
  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });
  const code = (ns: "fix" | "warn" | "problem" | "note" | "autoReason" | "skip" | "keep" | "pushReason", c: string) => (t.has(`${ns}.${c}`) ? t(`${ns}.${c}` as "fix.palette.foreground") : c);
  const photos = ((Array.isArray(thread?.media) ? thread.media : []) as unknown as ThreadMedia[]).map((m) => publicAssetUrl(m.path)!);

  return (
    <div className="space-y-6">
      <Link href="/admin/ig-sales/setup" className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"><ArrowLeft className="size-4 rtl:rotate-180" />{t("title")}</Link>
      <PageHeader title={<span dir="auto">{merchant.name}</span>} description={t("runMeta", { revision: run.revision, date: when(run.created_at) })}
        actions={<div className="flex flex-wrap items-center gap-2">
          <Badge tone={TONE[run.status as keyof typeof TONE] ?? "neutral"}>{t(`status.${run.status}` as "status.queued")}</Badge>
          {run.source === "auto" && <Badge>{t("sourceAuto")}</Badge>}
          {thread && <Link href={`/admin/ig-sales/${thread.id}`} className="text-sm underline" dir="ltr">{thread.customer_username ? `@${thread.customer_username}` : t("openThread")}</Link>}
        </div>} />

      {hasClients && <Card className="border-danger-500/40 bg-danger-50/50 p-4 text-sm dark:bg-danger-500/5" data-testid="setup-has-clients">{t("hasClients", { customers: view.customers, cards: view.cards })}</Card>}
      {view.logo.low_res && <Card className="border-warning-500/30 bg-warning-50/50 p-4 text-sm dark:bg-warning-500/5">{t("lowRes", { w: view.logo.width, h: view.logo.height })}</Card>}
      {run.error && <Card className="border-danger-500/40 p-4 text-sm text-danger-700" dir="ltr" data-testid="setup-error">{run.error}</Card>}
      {auto?.state === "manual" && run.status === "designed" && <Card className="border-warning-500/30 bg-warning-50/50 p-4 text-sm dark:bg-warning-500/5">{t("autoManual", { reason: code("autoReason", auto.reason ?? "") })}</Card>}
      {auto?.state === "applied" && <Card className="p-4 text-sm">{t("autoAppliedNote")}</Card>}

      {applied?.join_link && run.applied_at && (
        <Card data-testid="setup-applied">
          <CardHeader><CardTitle>{t("appliedTitle")}</CardTitle><CardDescription>{when(run.applied_at)}</CardDescription></CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="space-y-1"><p className="text-fg-muted">{t("joinLink")}</p><div className="flex flex-wrap items-center gap-3"><span className="break-all font-mono text-xs" dir="ltr">{applied.join_link}</span><CopyButton text={applied.join_link} label={t("copy")} /></div></div>
            {applied.owner_link && <div className="space-y-1"><p className="text-fg-muted">{t("ownerLink")}</p><div className="flex flex-wrap items-center gap-3"><span className="break-all font-mono text-xs" dir="ltr">{applied.owner_link}</span><CopyButton text={applied.owner_link} label={t("copy")} /></div><p className="text-xs text-fg-subtle">{t("ownerLinkHint")}</p></div>}
            {!!applied.skipped?.length && <p className="text-warning-700">{t("skipped")}: {applied.skipped.map((s) => code("skip", s)).join(" · ")}</p>}
            {!!applied.kept?.length && <p className="text-fg-muted">{t("kept")}: {applied.kept.map((s) => code("keep", s)).join(" · ")}</p>}
            {applied.location && <p className="text-fg-muted">{t("locationSet", { lat: applied.location.lat.toFixed(5), lng: applied.location.lng.toFixed(5), radius: applied.location.radius_m })}</p>}
          </CardContent>
        </Card>
      )}

      {run.applied_at && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card data-testid="setup-dm">
            <CardHeader><CardTitle>{t("dmTitle")}</CardTitle><CardDescription>{t("dmHint")}</CardDescription></CardHeader>
            <CardContent className="space-y-3 text-sm">
              {!dm ? <p className="text-fg-muted">{run.thread_id ? t("dmNone") : t("dmNoThread")}</p> : (
                <>
                  <div className="flex flex-wrap items-center gap-2"><Badge tone={dm.status === "pending" ? "warning" : dm.status === "dismissed" ? "neutral" : "success"}>{t(`dm.${dm.status}` as "dm.pending")}</Badge>{dm.auto_sent && <Badge tone="lime"><Zap />{t("dmAuto")}</Badge>}{dm.sent_at && <span className="text-xs text-fg-muted">{when(dm.sent_at)}</span>}</div>
                  {dm.error && <p className="text-xs text-danger-700" dir="ltr">{dm.error}</p>}
                  {dm.status === "pending" ? (
                    <>
                      {!windowOpen && <p className="text-xs text-warning-700">{t("dmWindowClosed")}</p>}
                      <DraftActions draftId={dm.id} text={dm.draft_text} windowOpen={windowOpen} />
                      <div className="flex justify-end"><CopyButton text={dm.draft_text} label={t("copy")} /></div>
                    </>
                  ) : <p className="whitespace-pre-wrap text-sm" dir="auto">{dm.draft_text}</p>}
                </>
              )}
            </CardContent>
          </Card>
          <Card data-testid="setup-owner-card">
            <CardHeader><CardTitle>{t("testPushTitle")}</CardTitle><CardDescription>{t("testPushHint")}</CardDescription></CardHeader>
            <CardContent className="space-y-3 text-sm">
              {!ownerCard ? <p className="text-fg-muted">{t("noOwnerCard")}</p> : (
                <p>{t("ownerCard", { name: [ownerCard.customer?.first_name, ownerCard.customer?.last_name].filter(Boolean).join(" ") || "—", date: when(run.owner_enrolled_at ?? ownerCard.created_at) })}</p>
              )}
              {push?.state && <p className={push.state === "sent" ? "text-success-700" : push.state === "sending" ? "text-fg-muted" : "text-danger-700"}>{t(`push.${push.state}` as "push.sent")}{push.reason ? ` · ${code("pushReason", push.reason)}` : ""}{push.at ? ` · ${when(push.at)}` : ""}</p>}
              {ownerCard && run.status === "applied" && (!push?.state || push.state === "failed" || push.state === "skipped") && <TestPushButton runId={run.id} again={!!push?.state} />}
            </CardContent>
          </Card>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader><CardTitle>{t("designTitle")}</CardTitle>{check?.ok && check.design.rationale && <CardDescription dir="auto">{check.design.rationale}</CardDescription>}</CardHeader>
          <CardContent className="space-y-4">
            {run.status === "queued" && <p className="text-sm text-fg-muted" data-testid="setup-waiting">{t("waiting")}</p>}
            {run.status === "applying" && <p className="text-sm text-fg-muted">{t("applying")}</p>}
            {check && !check.ok && run.status !== "queued" && (
              <div className="space-y-2 text-sm" data-testid="setup-invalid">
                <p className="flex items-center gap-2 font-medium text-danger-700"><AlertTriangle className="size-4" />{t("invalid")}</p>
                <ul className="list-disc ps-5 font-mono text-xs" dir="ltr">{check.errors.map((e) => <li key={e}>{e}</li>)}</ul>
              </div>
            )}
            {check?.ok && run.status !== "queued" && run.status !== "applying" && run.status !== "rejected" && (
              <>
                {check.fixes.length > 0 && <p className="text-xs text-fg-muted">{t("fixes")}: {check.fixes.map((f) => code("fix", f)).join(" · ")}</p>}
                {check.warnings.length > 0 && <p className="flex items-start gap-2 text-sm text-warning-700"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><span>{t("warnings")}: {check.warnings.map((w) => code("warn", w)).join(" · ")}</span></p>}
                {!!view.assets?.problems.length && <p className="text-sm text-danger-700">{view.assets.problems.map((p) => code("problem", p)).join(" · ")}</p>}
                {!!view.assets?.notes.length && <p className="text-xs text-fg-muted">{view.assets.notes.map((p) => code("note", p)).join(" · ")}</p>}
                <RunEditor key={`${run.revision}-${run.updated_at}`} runId={run.id} merchantName={merchant.name} design={check.design} applied={run.status === "applied"}
                  assets={{ logoUrl: view.assets?.logoUrl ?? null, stampUrl: view.assets?.stampUrl ?? null, stripUrl: view.assets?.stripUrl ?? null }}
                  location={view.location} reviewUrl={inputs.review_url || merchant.review_url || ""} programs={view.merchantPrograms.map((p) => ({ id: p.id, name: p.name, type: p.type }))}
                  appliedProgramId={applied?.program_id ?? null} hasClients={hasClients} />
              </>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>{t("briefTitle")}</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {view.logo.url && <img src={view.logo.url} alt="" className="max-h-32 rounded-xl border border-border bg-white object-contain p-2" />}
              {photos.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {photos.map((u) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="" className="size-14 rounded-lg border border-border bg-white object-contain" /></a>
                  ))}
                </div>
              )}
              {([["businessType", inputs.business_type], ["colourHint", inputs.colour_hint], ["tone", inputs.tone], ["mapsUrl", inputs.maps_url], ["reviewUrl", inputs.review_url], ["notes", inputs.notes]] as const).filter(([, v]) => v).map(([k, v]) => (
                <p key={k}><span className="text-fg-muted">{t(k)}: </span><span dir="auto" className="break-all">{v}</span></p>
              ))}
              {inputs.maps_url && !view.location && <p className="text-xs text-warning-700">{t("locationUnknown")}</p>}
              {run.instruction && <p><span className="text-fg-muted">{t("instruction")}: </span><span dir="auto">{run.instruction}</span></p>}
              {inputs.transcript && <details><summary className="cursor-pointer text-fg-muted">{t("transcript")}</summary><p className="mt-2 whitespace-pre-wrap text-xs" dir="auto">{inputs.transcript}</p></details>}
            </CardContent>
          </Card>
          {run.status !== "queued" && run.status !== "applying" && (
            <Card>
              <CardHeader><CardTitle>{t("redesign")}</CardTitle><CardDescription>{t("redesignHint")}</CardDescription></CardHeader>
              <CardContent><RequeueForm runId={run.id} canReject={run.status === "designed"} /></CardContent>
            </Card>
          )}
          {run.status === "queued" && <Card><CardContent className="pt-5"><RequeueForm runId={run.id} canReject onlyReject /></CardContent></Card>}
        </div>
      </div>
    </div>
  );
}
