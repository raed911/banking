"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, CircleAlert, Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { deleteStudioFile, reportStudio, studioUploadUrl } from "@/features/admin/studio";
import { STUDIO_BUCKET, STUDIO_MAX_BYTES, studioContentType } from "@/lib/studio";

type Item = { name: string; state: "busy" | "done" | "error"; pct?: number; reason?: string; detail?: string };

/**
 * Resumable (tus) upload with the server-signed token: 6 MB chunks (the size Supabase requires), retried on a
 * dropped connection, so a 300 MB screen recording survives a shaky 4G link. The token only opens this one path.
 */
async function resumableUpload(file: File, path: string, token: string, contentType: string, onPct: (pct: number) => void) {
  const { Upload } = await import("tus-js-client");
  return new Promise<void>((resolve, reject) => {
    const up = new Upload(file, {
      endpoint: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/upload/resumable/sign`,
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, "x-signature": token, "x-upsert": "false" },
      metadata: { bucketName: STUDIO_BUCKET, objectName: path, contentType, cacheControl: "3600" },
      chunkSize: 6 * 1024 * 1024,
      retryDelays: [0, 1000, 3000, 5000, 10000, 20000, 30000],
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      onProgress: (sent, total) => onPct(total ? Math.floor((sent / total) * 100) : 0),
      onSuccess: () => resolve(),
      onError: (e) => reject(e),
    });
    up.start();
  });
}
const info = (f: File) => ({ name: f.name.slice(0, 255), type: f.type.slice(0, 100), size: f.size });

export function StudioUploader() {
  const t = useTranslations("admin.studio");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const busy = items.some((i) => i.state === "busy");

  async function send(files: FileList | null) {
    const list = files ? [...files] : [];
    if (!list.length) return;
    setItems(list.map((f) => ({ name: f.name, state: "busy" })));
    void reportStudio({ stage: "picked", detail: navigator.userAgent.slice(0, 300), files: list.map(info) }).catch(() => {});
    let sent = 0;
    // One file at a time: a phone on 4G uploads each one faster than all at once.
    for (const [i, f] of list.entries()) {
      const set = (s: Partial<Item>) => setItems((prev) => prev.map((it, j) => (j === i ? { ...it, ...s } : it)));
      const fail = (stage: "type" | "size" | "sign" | "upload", reason: string, detail = "") => {
        set({ state: "error", reason, detail });
        void reportStudio({ stage, detail, files: [info(f)] }).catch(() => {});
      };
      const type = studioContentType(f.name, f.type);
      if (!type) { fail("type", t("errors.type")); continue; }
      if (f.size > STUDIO_MAX_BYTES) { fail("size", t("errors.size")); continue; }
      const u = await studioUploadUrl(f.name).catch((e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "action" }));
      if (!u.ok) { fail("sign", t("errors.upload"), "error" in u ? String(u.error) : "sign"); continue; }
      const err = await resumableUpload(f, u.path, u.token, type, (pct) => set({ pct })).then(() => null, (e: unknown) => (e instanceof Error ? e.message : String(e)));
      if (err !== null) { fail("upload", t("errors.upload"), err.slice(0, 300)); continue; }
      set({ state: "done", pct: 100 });
      sent++;
    }
    if (sent) void reportStudio({ stage: "done", detail: `${sent}/${list.length}`, files: [] }).catch(() => {});
    if (input.current) input.current.value = "";
    if (sent) { toast.success(t("uploaded", { count: sent })); router.refresh(); }
  }

  return (
    <div className="space-y-4">
      <input ref={input} type="file" multiple accept="video/*,audio/*,image/*" className="hidden" aria-label={t("upload")} onChange={(e) => send(e.target.files)} />
      <button type="button" disabled={busy} onClick={() => input.current?.click()}
        className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border-strong bg-surface-muted px-4 py-8 text-center transition hover:border-fg-subtle disabled:opacity-60">
        {busy ? <Loader2 className="size-7 animate-spin text-fg-muted" /> : <Upload className="size-7 text-fg-muted" />}
        <span className="text-base font-semibold">{t("upload")}</span>
        <span className="text-xs text-fg-subtle">{t("uploadHint")}</span>
      </button>
      {items.length > 0 && (
        <ul className="space-y-1.5">
          {items.map((it, i) => (
            <li key={i} className="flex items-center gap-2 text-sm">
              {it.state === "busy" ? <Loader2 className="size-4 shrink-0 animate-spin text-fg-muted" /> : it.state === "done" ? <Check className="size-4 shrink-0 text-emerald-600" /> : <CircleAlert className="size-4 shrink-0 text-red-600" />}
              <span className="min-w-0 flex-1 truncate" dir="ltr">{it.name}</span>
              {it.state === "busy" && it.pct !== undefined && <span className="shrink-0 font-mono text-xs tabular-nums text-fg-muted">{it.pct}%</span>}
              {it.reason && <span className="shrink-0 text-end text-xs text-red-600">{it.reason}{it.detail && <span className="block max-w-[14rem] truncate font-mono text-[10px] text-fg-subtle" dir="ltr">{it.detail}</span>}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function DeleteStudioFile({ path }: { path: string }) {
  const t = useTranslations("admin.studio");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} aria-label={t("delete")}
      onClick={() => { if (!confirm(t("confirmDelete"))) return; start(async () => { const r = await deleteStudioFile(path).catch(() => null); if (!r?.ok) toast.error(t("errors.delete")); router.refresh(); }); }}
      className="grid size-9 shrink-0 place-items-center rounded-lg border border-border-strong text-fg-muted hover:text-red-600 disabled:opacity-50">
      {pending ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
    </button>
  );
}
