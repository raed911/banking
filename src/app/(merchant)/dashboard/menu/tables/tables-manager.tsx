"use client";
import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import QRCode from "qrcode";
import { Copy, Download, Plus, Printer, QrCode, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { EmptyState } from "@/components/ui/states";
import { cn } from "@/lib/utils";
import { addTables, deleteTable, updateTable } from "@/features/menu/actions";
import { tableUrl } from "@/lib/menu/core";

type Table = { id: string; number: number; label: string | null; active: boolean };

function Qr({ url }: { url: string }) {
  const [svg, setSvg] = useState("");
  useEffect(() => { QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#101828", light: "#FFFFFF" } }).then(setSvg); }, [url]);
  // svg is generated locally by the qrcode library from our own URL
  return <div className="aspect-square w-full [&_svg]:size-full" dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** Tables and their QR codes: printable cards (one per table) and a PNG per table. */
export function TablesManager({ tables, base, slug, name }: { tables: Table[]; base: string; slug: string; name: string }) {
  const t = useTranslations("tableMenu.tables");
  const te = useTranslations("tableMenu.errors");
  const next = (tables.at(-1)?.number ?? 0) + 1;
  const [from, setFrom] = useState(next);
  const [to, setTo] = useState(next + 4);
  const [pending, start] = useTransition();
  const run = (p: Promise<{ ok: boolean; error?: string }>, okMsg?: string) => start(async () => {
    const r = await p;
    if (r.ok) { if (okMsg) toast.success(okMsg); } else toast.error(te(r.error as "generic"));
  });
  const download = async (n: number) => {
    const a = document.createElement("a");
    a.href = await QRCode.toDataURL(tableUrl(base, slug, n), { width: 1200, margin: 2, color: { dark: "#101828", light: "#FFFFFF" } });
    a.download = `${slug}-table-${n}.png`;
    a.click();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <p className="max-w-xl text-sm text-fg-muted">{t("hint")}</p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-fg-muted">{t("from")}<Input type="number" min={1} max={999} value={from} onChange={(e) => setFrom(Number(e.target.value))} className="mt-1 w-20" /></label>
          <label className="text-xs text-fg-muted">{t("to")}<Input type="number" min={1} max={999} value={to} onChange={(e) => setTo(Number(e.target.value))} className="mt-1 w-20" /></label>
          <Button variant="secondary" disabled={pending} onClick={() => run(addTables(from, to), t("added"))}><Plus />{t("addBtn")}</Button>
          {tables.length > 0 && <Button onClick={() => window.print()}><Printer />{t("print")}</Button>}
        </div>
      </div>
      {!tables.length ? <EmptyState icon={<QrCode />} title={t("emptyTitle")} description={t("empty")} /> : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 print:grid-cols-3 print:gap-4">
          {tables.map((tb) => {
            const url = tableUrl(base, slug, tb.number);
            return (
              <article key={tb.id} data-testid="menu-table" className={cn("flex flex-col rounded-2xl border border-border bg-surface p-3 print:break-inside-avoid print:rounded-xl print:border-ink-900", !tb.active && "opacity-60 print:hidden")}>
                <div className="text-center">
                  <div className="text-xs text-fg-muted">{name}</div>
                  <div className="text-lg font-semibold">{t("table", { n: tb.number })}{tb.label ? ` · ${tb.label}` : ""}</div>
                </div>
                <div className="mx-auto my-2 w-full max-w-[180px]"><Qr url={url} /></div>
                <div className="text-center text-xs font-medium">{t("scanToOrder")}</div>
                <div className="mt-3 space-y-2 print:hidden">
                  <Input defaultValue={tb.label ?? ""} maxLength={40} placeholder={t("labelPlaceholder")} aria-label={t("label")}
                    onBlur={(e) => { if ((e.target.value.trim() || null) !== tb.label) run(updateTable(tb.id, { label: e.target.value }), t("saved")); }} />
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-xs text-fg-muted"><Switch checked={tb.active} disabled={pending} onCheckedChange={(v) => run(updateTable(tb.id, { active: v }))} />{tb.active ? t("active") : t("inactive")}</label>
                    <div className="flex">
                      <Button size="icon" variant="ghost" aria-label={t("copyLink")} onClick={async () => { await navigator.clipboard.writeText(url); toast.success(t("copied")); }}><Copy /></Button>
                      <Button size="icon" variant="ghost" aria-label={t("download")} onClick={() => download(tb.number)}><Download /></Button>
                      <Button size="icon" variant="ghost" aria-label={t("delete")} disabled={pending} onClick={() => { if (confirm(t("deleteConfirm", { n: tb.number }))) run(deleteTable(tb.id)); }}><Trash2 /></Button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
