"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy, Link2, Stethoscope } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/forms/form-alert";
import { connectIgWebhook, diagnoseIgConnection, type ConnectState } from "@/features/ig-sales/connect-actions";

export function CopyField({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-fg-muted">{label}</p>
      <div className="flex items-center gap-2">
        <code dir="ltr" className="min-w-0 flex-1 break-all rounded-lg bg-surface-sunken px-3 py-2 text-xs" data-testid="ig-connect-value">{value}</code>
        <button type="button" aria-label={label} className="rounded-lg border border-border p-2 hover:bg-surface-muted"
          onClick={() => navigator.clipboard.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }).catch(() => undefined)}>
          {done ? <Check className="size-4" /> : <Copy className="size-4" />}
        </button>
      </div>
    </div>
  );
}

/** «ربط الاستقبال» and «تشخيص»: each shows Meta's raw answers as text to copy. */
export function ConnectPanel() {
  const t = useTranslations("admin.igSales.connect");
  const [state, setState] = useState<ConnectState>(null);
  const [which, setWhich] = useState<"connect" | "diagnose" | null>(null);
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState(false);
  const run = (kind: "connect" | "diagnose") => start(async () => {
    setWhich(kind); setState(null);
    try { setState(await (kind === "connect" ? connectIgWebhook() : diagnoseIgConnection())); } catch { setState({ error: "generic" }); }
  });
  return (
    <div className="space-y-4" data-testid="ig-connect-panel">
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={pending} onClick={() => run("connect")} data-testid="ig-connect-subscribe"><Link2 />{t("subscribe")}</Button>
        <Button type="button" variant="secondary" disabled={pending} onClick={() => run("diagnose")} data-testid="ig-connect-diagnose"><Stethoscope />{t("diagnose")}</Button>
      </div>
      {pending && <p className="text-sm text-fg-muted">{t("working")}</p>}
      <FormAlert>{state?.error ? t(`errors.${state.error}` as "errors.generic") : which === "connect" && state?.ok === false ? t("subscribeFailed") : null}</FormAlert>
      <FormAlert tone="success">{which === "connect" && state?.ok ? t("subscribed") : null}</FormAlert>
      {state?.report && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">{which === "connect" ? t("subscribeReport") : t("diagnoseReport")}</p>
            <Button type="button" size="sm" variant="secondary" onClick={() => navigator.clipboard.writeText(state.report!).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => undefined)}>
              {copied ? <Check /> : <Copy />}{t("copyReport")}
            </Button>
          </div>
          <textarea readOnly dir="ltr" value={state.report} className="h-96 w-full rounded-xl border border-border bg-surface-sunken p-3 font-mono text-xs" data-testid="ig-connect-report" onFocus={(e) => e.currentTarget.select()} />
        </div>
      )}
    </div>
  );
}
