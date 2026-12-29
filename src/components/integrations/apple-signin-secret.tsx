"use client";
import { useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Apple, Copy, FileUp, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { appleClientSecret } from "@/lib/auth/apple-secret";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/** Turns the Apple .p8 key into the secret Supabase asks for. Everything happens in the browser: the key is never uploaded. */
export function AppleSignInSecret({ defaults }: { defaults: { teamId: string; keyId: string; servicesId: string } }) {
  const t = useTranslations("integ.appleSignIn");
  const format = useFormatter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [ids, setIds] = useState(defaults);
  const [fileName, setFileName] = useState("");
  const [p8, setP8] = useState("");
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<{ secret: string; expiresAt: Date } | null>(null);

  async function pick(file?: File) {
    if (!file) return;
    const text = await file.text();
    setP8(text); setFileName(file.name); setOut(null);
    const id = file.name.match(/AuthKey_([A-Z0-9]{10})\.p8/)?.[1];
    if (id) setIds((v) => ({ ...v, keyId: id }));
  }
  async function make() {
    setBusy(true);
    try { setOut(await appleClientSecret({ p8, ...ids })); }
    catch (e) { setOut(null); toast.error(t(e instanceof Error && e.message === "bad_ids" ? "badIds" : "badKey")); }
    finally { setBusy(false); }
  }
  async function copy() {
    if (!out) return;
    try { await navigator.clipboard.writeText(out.secret); toast.success(t("copied")); } catch { toast.error(t("copyFailed")); }
  }
  const set = (k: keyof typeof ids) => (e: React.ChangeEvent<HTMLInputElement>) => { setIds((v) => ({ ...v, [k]: e.target.value })); setOut(null); };

  return (
    <Card className="overflow-hidden" data-testid="apple-signin-secret">
      <div className="flex flex-wrap items-center gap-4 border-b border-border p-5">
        <span className="grid size-12 place-items-center rounded-2xl bg-ink-900 text-white"><Apple className="size-5" /></span>
        <div className="min-w-0 flex-1"><h2 className="font-semibold">{t("title")}</h2><p className="text-sm text-fg-muted">{t("desc")}</p></div>
      </div>
      <div className="space-y-4 p-5">
        <Field label={t("file")} hint={t("fileHint")}>
          <input ref={fileRef} type="file" accept=".p8,text/plain,application/octet-stream" className="hidden" data-testid="apple-p8" onChange={(e) => pick(e.target.files?.[0])} />
          <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()}><FileUp />{fileName || t("choose")}</Button>
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Team ID" htmlFor="as-team"><Input id="as-team" value={ids.teamId} onChange={set("teamId")} autoCapitalize="characters" spellCheck={false} /></Field>
          <Field label="Key ID" htmlFor="as-key"><Input id="as-key" value={ids.keyId} onChange={set("keyId")} autoCapitalize="characters" spellCheck={false} /></Field>
          <Field label="Services ID" htmlFor="as-svc"><Input id="as-svc" value={ids.servicesId} onChange={set("servicesId")} autoCapitalize="none" spellCheck={false} /></Field>
        </div>
        <Button type="button" loading={busy} disabled={!p8} onClick={make} data-testid="apple-make"><KeyRound />{t("make")}</Button>
        {out && (
          <div className="space-y-3 rounded-2xl border border-border bg-surface-muted/60 p-4" data-testid="apple-secret-ready">
            <p className="text-sm font-medium">{t("ready", { date: format.dateTime(out.expiresAt, { dateStyle: "long" }) })}</p>
            <Button type="button" onClick={copy} data-testid="apple-copy"><Copy />{t("copy")}</Button>
            <ol className="list-decimal space-y-1 ps-5 text-sm text-fg-muted">
              <li>{t("step1")}</li>
              <li>{t("step2", { id: ids.servicesId })}</li>
              <li>{t("step3")}</li>
            </ol>
          </div>
        )}
      </div>
    </Card>
  );
}
