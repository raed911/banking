import { headers } from "next/headers";
import { getFormatter, getTranslations } from "next-intl/server";
import { Download, ExternalLink, FileAudio, FileImage, FileVideo } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { STUDIO_BUCKET, studioKind } from "@/lib/studio";
import { DeleteStudioFile, StudioUploader } from "./studio-client";

export const metadata = { title: "Studio" };

type Obj = { path: string; name: string; size: number; at: string };

async function listFolder(folder: "in" | "out"): Promise<Obj[]> {
  const { data } = await createAdminClient().storage.from(STUDIO_BUCKET).list(folder, { limit: 100, sortBy: { column: "created_at", order: "desc" } });
  return (data ?? []).filter((o) => o.id).map((o) => ({ path: `${folder}/${o.name}`, name: o.name, size: Number(o.metadata?.size ?? 0), at: o.created_at ?? "" }));
}

/** in/ keys start with "<utc stamp>-<random>-": show the name the admin gave the file. */
const label = (o: Obj) => o.name.replace(/^\d{8}T\d{6}Z-[a-z0-9]{8}-/i, "");

export default async function AdminStudio() {
  await requirePlatformAdmin();
  const t = await getTranslations("admin.studio");
  const format = await getFormatter();
  const [inbox, ready] = await Promise.all([listFolder("in"), listFolder("out")]);
  // While the studio is new: note each visit (with the phone's browser) so an upload that "doesn't work" can be traced.
  await createAdminClient().from("system_logs").insert({ level: "info", source: "admin.studio", message: "view", context: { ua: ((await headers()).get("user-agent") ?? "").slice(0, 300), inbox: inbox.length } });
  const storage = createAdminClient().storage.from(STUDIO_BUCKET);
  const all = [...ready, ...inbox].map((o) => o.path);
  const [{ data: view }, { data: dl }] = await Promise.all([
    all.length ? storage.createSignedUrls(all, 3600) : Promise.resolve({ data: [] }),
    ready.length ? storage.createSignedUrls(ready.map((o) => o.path), 3600, { download: true }) : Promise.resolve({ data: [] }),
  ]);
  const urls = (list: { path: string | null; signedUrl: string | null }[] | null) => new Map((list ?? []).flatMap((u) => (u.path && u.signedUrl ? [[u.path, u.signedUrl] as const] : [])));
  const viewUrl = urls(view), dlUrl = urls(dl);
  const meta = (o: Obj) => `${format.number(o.size / 1048576, { style: "unit", unit: "megabyte", maximumFractionDigits: 1 })}${o.at ? ` · ${format.dateTime(new Date(o.at), { dateStyle: "short", timeStyle: "short" })}` : ""}`;
  const Icon = (o: Obj) => ({ video: FileVideo, audio: FileAudio, image: FileImage, other: FileVideo })[studioKind(o.name)];

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("description")} />
      <Card>
        <CardContent className="pt-6"><StudioUploader /></CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader><CardTitle>{t("ready")}</CardTitle></CardHeader>
        <CardContent>
          {!ready.length ? <p className="text-sm text-fg-muted">{t("readyEmpty")}</p> : (
            <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
              {ready.map((o) => {
                const src = viewUrl.get(o.path), kind = studioKind(o.name);
                return (
                  <li key={o.path} className="space-y-2">
                    {src && kind === "video" && <video src={src} controls playsInline preload="metadata" className="aspect-[9/16] w-full rounded-xl bg-black object-contain" />}
                    {src && kind === "audio" && <audio src={src} controls preload="metadata" className="w-full" />}
                    {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL of a private file */}
                    {src && kind === "image" && <img src={src} alt="" className="w-full rounded-xl" />}
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0"><div className="truncate text-sm font-medium" dir="ltr">{o.name}</div><div className="text-xs text-fg-subtle">{meta(o)}</div></div>
                      {dlUrl.get(o.path) && <a href={dlUrl.get(o.path)} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border-strong px-3 text-sm font-medium"><Download className="size-4" />{t("download")}</a>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader><CardTitle>{t("inbox")}</CardTitle></CardHeader>
        <CardContent className="p-0 sm:p-0">
          {!inbox.length ? <p className="px-6 pb-6 text-sm text-fg-muted">{t("inboxEmpty")}</p> : (
            <ul className="divide-y divide-border">
              {inbox.map((o) => {
                const I = Icon(o);
                return (
                  <li key={o.path} className="flex items-center gap-3 px-6 py-3">
                    <I className="size-5 shrink-0 text-fg-subtle" />
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium" dir="ltr">{label(o)}</div><div className="text-xs text-fg-subtle">{meta(o)}</div></div>
                    {viewUrl.get(o.path) && <a href={viewUrl.get(o.path)} target="_blank" rel="noreferrer" aria-label={t("open")} className="grid size-9 shrink-0 place-items-center rounded-lg border border-border-strong"><ExternalLink className="size-4" /></a>}
                    <DeleteStudioFile path={o.path} />
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
