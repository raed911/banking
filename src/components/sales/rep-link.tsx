"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import QRCode from "qrcode";
import { Copy, Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** A sales rep's personal sign-up link with its QR code. */
export function RepLink({ url, code }: { url: string; code: string }) {
  const t = useTranslations("sales");
  const [svg, setSvg] = useState("");
  useEffect(() => { QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#101828", light: "#FFFFFF" } }).then(setSvg); }, [url]);
  const copy = async () => { await navigator.clipboard.writeText(url); toast.success(t("copied")); };
  const download = async () => {
    const a = document.createElement("a");
    a.href = await QRCode.toDataURL(url, { width: 1200, margin: 2, color: { dark: "#101828", light: "#FFFFFF" } });
    a.download = `qr-${code}.png`;
    a.click();
  };
  return (
    <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
      <div className="size-36 shrink-0 rounded-xl border border-border bg-white p-2 [&_svg]:size-full" aria-hidden dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="min-w-0 flex-1 space-y-3">
        <p className="text-sm text-fg-muted">{t("linkHint")}</p>
        <p data-testid="rep-link" dir="ltr" className="break-all rounded-lg bg-surface-sunken px-3 py-2 font-mono text-sm">{url}</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={copy}><Copy className="size-4" />{t("copy")}</Button>
          <Button size="sm" variant="secondary" onClick={download}><Download className="size-4" />{t("download")}</Button>
        </div>
      </div>
    </div>
  );
}
