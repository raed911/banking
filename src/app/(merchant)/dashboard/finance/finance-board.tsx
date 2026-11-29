"use client";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowDownLeft, ArrowUpRight, Check, ChevronLeft, ChevronRight, Download, FileText, Paperclip, Pencil, Plus, Repeat, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { ActionForm } from "@/components/forms/action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormAlert } from "@/components/forms/form-alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { attachmentUrl, deleteEntry, deleteRecurring, markPaid, saveEntry, saveRecurring, setRecurringActive } from "@/features/finance/actions";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, METHODS } from "@/features/finance/constants";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

export type Entry = { id: string; kind: "income" | "expense"; category: string; amount_millimes: number; occurred_on: string; label: string | null; note: string | null;
  method: string | null; status: "paid" | "unpaid"; due_on: string | null; attachment_path: string | null; source: string; customer: { id: string; name: string } | null };
type Summary = { income: number; expense: number; unpaid: number; by_category: { kind: string; category: string; total: number }[]; by_month: { month: string; income: number | null; expense: number | null }[] };
type Recurring = { id: string; label: string; category: string; amount_millimes: number; day_of_month: number; active: boolean };
const sel = "h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm";

export function FinanceBoard({ merchantId, period, anchor, from, to, prev, next, chart, today, summary, entries, unpaid, recurring }: {
  merchantId: string; period: "day" | "week" | "month"; anchor: string; from: string; to: string; prev: string; next: string; chart: { key: string; income: number; expense: number }[];
  today: string; summary: Summary; entries: Entry[]; unpaid: Entry[]; recurring: Recurring[] }) {
  const t = useTranslations("fin");
  const format = useFormatter();
  const money = (m: number) => format.number(m / 1000, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const [dlg, setDlg] = useState<{ kind: "income" | "expense"; entry?: Entry } | "recurring" | null>(null);
  const [filter, setFilter] = useState<"all" | "income" | "expense">("all");
  const [busy, start] = useTransition();
  const profit = summary.income - summary.expense;
  const d = (v: string) => new Date(`${v}T12:00:00Z`);
  const periodLabel = period === "day" ? format.dateTime(d(anchor), { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" })
    : period === "week" ? `${format.dateTime(d(from), { timeZone: "UTC", day: "numeric", month: "short" })} – ${format.dateTime(d(to), { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" })}`
    : format.dateTime(d(anchor), { timeZone: "UTC", month: "long", year: "numeric" });
  const expenseCats = summary.by_category.filter((c) => c.kind === "expense");
  const maxCat = Math.max(1, ...expenseCats.map((c) => c.total));
  const list = entries.filter((e) => filter === "all" || e.kind === filter);
  const openDoc = (path: string) => start(async () => { const url = await attachmentUrl(path); if (url) window.open(url, "_blank", "noopener"); });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 rounded-xl bg-surface-muted p-1 text-sm" role="tablist" aria-label={t("period.label")}>
            {(["day", "week", "month"] as const).map((p) => <Link key={p} href={`?p=${p}&d=${today}`} role="tab" aria-selected={period === p} className={cn("rounded-lg px-3 py-1.5 font-medium", period === p ? "bg-surface shadow-sm" : "text-fg-muted")}>{t(`period.${p}`)}</Link>)}
          </div>
          <div className="flex items-center gap-1">
            <Button asChild size="icon" variant="ghost"><Link href={`?p=${period}&d=${prev}`} aria-label={t("prev")}><ChevronLeft className="rtl:rotate-180" /></Link></Button>
            <span className="min-w-36 text-center font-semibold capitalize" data-testid="period-label">{periodLabel}</span>
            <Button asChild size="icon" variant="ghost"><Link href={`?p=${period}&d=${next}`} aria-label={t("next")}><ChevronRight className="rtl:rotate-180" /></Link></Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="secondary"><a href={`/dashboard/finance/export?from=${from}&to=${to}`}><Download />{t("export")}</a></Button>
          <Button variant="secondary" onClick={() => setDlg({ kind: "expense" })}><ArrowUpRight />{t("addExpense")}</Button>
          <Button onClick={() => setDlg({ kind: "income" })}><Plus />{t("addIncome")}</Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="finance-kpis">
        {([["income", summary.income, "text-success-700"], ["expense", summary.expense, "text-danger-700"], ["profit", profit, profit >= 0 ? "text-success-700" : "text-danger-700"], ["unpaid", summary.unpaid, "text-warning-700"]] as const).map(([k, v, c]) => (
          <Card key={k}><CardContent className="pt-5"><div className="text-xs font-medium uppercase tracking-[0.12em] text-fg-subtle">{t(`kpi.${k}`)}</div>
            <div className={cn("mt-1 font-display text-3xl tabular", c)} data-testid={`kpi-${k}`}>{money(v)} <span className="text-sm text-fg-muted">TND</span></div></CardContent></Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader><CardTitle>{t(`chart.${period}`)}</CardTitle></CardHeader>
          <CardContent>
            <div className="h-[230px]" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart.map((c) => ({ key: c.key, income: c.income / 1000, expense: c.expense / 1000 }))} margin={{ top: 8, right: 4, left: -8, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="key" tickFormatter={(v: string) => period === "month" ? format.dateTime(d(v), { timeZone: "UTC", month: "short" }) : format.dateTime(d(v), { timeZone: "UTC", weekday: "short", day: "numeric" })} tickLine={false} axisLine={false} tick={{ fill: "var(--fg-subtle)", fontSize: 11 }} />
                  <YAxis tickLine={false} axisLine={false} tick={{ fill: "var(--fg-subtle)", fontSize: 11 }} />
                  <Tooltip cursor={{ fill: "var(--surface-sunken)" }} formatter={(v, name) => [`${format.number(Number(v ?? 0), { maximumFractionDigits: 3 })} TND`, t(`kpi.${String(name) as "income"}`)]} />
                  <Legend formatter={(name: string) => <span className="text-xs text-fg-muted">{t(`kpi.${name as "income"}`)}</span>} />
                  <Bar dataKey="income" fill="#6f9a1b" radius={[4, 4, 0, 0]} maxBarSize={18} />
                  <Bar dataKey="expense" fill="#3e6fd8" radius={[4, 4, 0, 0]} maxBarSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{t("whereMoneyGoes")}</CardTitle></CardHeader>
          <CardContent>
            {expenseCats.length === 0 ? <p className="text-sm text-fg-muted">{t(`noExpenses.${period}`)}</p> : (
              <ul className="space-y-2.5">{expenseCats.map((c) => (
                <li key={c.category}>
                  <div className="flex justify-between text-sm"><span>{t(`cat.${c.category}`)}</span><span className="tabular font-medium">{money(c.total)}</span></div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-sunken"><div className="h-full rounded-full bg-[#3e6fd8]" style={{ width: `${(c.total / maxCat) * 100}%` }} /></div>
                </li>
              ))}</ul>
            )}
          </CardContent>
        </Card>
      </div>

      {unpaid.length > 0 && (
        <Card className="overflow-hidden border-warning-500/40">
          <div className="border-b border-border bg-warning-50 px-4 py-3 text-sm font-semibold text-warning-700">{t("unpaidTitle", { count: unpaid.length })}</div>
          <ul className="divide-y divide-border" data-testid="unpaid-list">{unpaid.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1"><div className="font-medium">{e.label || t(`cat.${e.category}`)}</div>
                <div className={cn("text-xs", e.due_on && e.due_on < today ? "font-semibold text-danger-700" : "text-fg-muted")}>{e.due_on ? t("dueOn", { date: format.dateTime(new Date(`${e.due_on}T12:00:00Z`), { timeZone: "UTC", dateStyle: "medium" }) }) : t("noDue")}</div></div>
              <span className="tabular font-semibold">{money(e.amount_millimes)} TND</span>
              <Button size="sm" disabled={busy} onClick={() => start(async () => { await markPaid(e.id, today); toast.success(t("paidToast")); })}><Check />{t("markPaid")}</Button>
            </li>
          ))}</ul>
        </Card>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <h2 className="font-semibold">{t(`entries.${period}`)}</h2>
          <div className="flex gap-1 rounded-xl bg-surface-muted p-1" role="tablist">
            {(["all", "income", "expense"] as const).map((f) => <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)} className={cn("rounded-lg px-3 py-1.5 text-xs font-medium", filter === f ? "bg-surface shadow-sm" : "text-fg-muted")}>{t(`filter.${f}`)}</button>)}
          </div>
        </div>
        {list.length === 0 ? <p className="px-4 py-6 text-center text-sm text-fg-muted">{t(`empty.${period}`)}</p> : (
          <ul className="divide-y divide-border" data-testid="entries">{list.map((e) => (
            <li key={e.id} className="flex items-center gap-3 px-4 py-3">
              <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", e.kind === "income" ? "bg-success-50 text-success-700" : "bg-surface-sunken text-fg-muted")}>{e.kind === "income" ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5"><span className="truncate font-medium">{e.label || t(`cat.${e.category}`)}</span>
                  {e.status === "unpaid" && <Badge tone="warning">{t("unpaid")}</Badge>}{e.source !== "manual" && <Badge>{t(`source.${e.source as "loyalty"}`)}</Badge>}</div>
                <div className="truncate text-xs text-fg-muted">{format.dateTime(new Date(`${e.occurred_on}T12:00:00Z`), { timeZone: "UTC", day: "numeric", month: "short" })} · {t(`cat.${e.category}`)}{e.customer ? ` · ${e.customer.name}` : ""}{e.method ? ` · ${t(`method.${e.method as "cash"}`)}` : ""}</div>
              </div>
              <span className={cn("tabular font-semibold", e.kind === "income" ? "text-success-700" : "")}>{e.kind === "expense" ? "−" : "+"}{money(e.amount_millimes)}</span>
              <div className="flex">
                {e.attachment_path && <Button size="icon" variant="ghost" onClick={() => openDoc(e.attachment_path!)} aria-label={t("viewInvoice")}><FileText /></Button>}
                <Button size="icon" variant="ghost" onClick={() => setDlg({ kind: e.kind, entry: e })} aria-label={t("edit")}><Pencil /></Button>
                {(e.source === "manual" || e.source === "recurring") && <Button size="icon" variant="ghost" disabled={busy} onClick={() => { if (confirm(t("deleteConfirm"))) start(() => deleteEntry(e.id)); }} aria-label={t("delete")}><Trash2 /></Button>}
              </div>
            </li>
          ))}</ul>
        )}
      </Card>

      <Card>
        <CardHeader className="flex-row items-center justify-between"><div><CardTitle>{t("recurring")}</CardTitle><p className="mt-1 text-sm text-fg-muted">{t("recurringDesc")}</p></div>
          <Button size="sm" variant="secondary" onClick={() => setDlg("recurring")}><Repeat />{t("addRecurring")}</Button></CardHeader>
        <CardContent>
          {recurring.length === 0 ? <p className="text-sm text-fg-muted">{t("noRecurring")}</p> : (
            <ul className="divide-y divide-border">{recurring.map((r) => (
              <li key={r.id} className={cn("flex items-center gap-3 py-2.5", !r.active && "opacity-50")}>
                <div className="min-w-0 flex-1"><div className="font-medium">{r.label}</div><div className="text-xs text-fg-muted">{t(`cat.${r.category}`)} · {t("everyMonth", { day: r.day_of_month })}</div></div>
                <span className="tabular font-semibold">{money(r.amount_millimes)}</span>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => start(() => setRecurringActive(r.id, !r.active))}>{r.active ? t("pause") : t("resume")}</Button>
                <Button size="icon" variant="ghost" disabled={busy} onClick={() => { if (confirm(t("deleteConfirm"))) start(() => deleteRecurring(r.id)); }} aria-label={t("delete")}><Trash2 /></Button>
              </li>
            ))}</ul>
          )}
        </CardContent>
      </Card>

      <Dialog open={dlg !== null} onOpenChange={(o) => !o && setDlg(null)}>
        {dlg && <DialogContent title={dlg === "recurring" ? t("addRecurring") : dlg.entry ? t("edit") : dlg.kind === "income" ? t("addIncome") : t("addExpense")}>
          {dlg === "recurring" ? <RecurringForm onDone={() => setDlg(null)} /> : <EntryForm merchantId={merchantId} kind={dlg.kind} entry={dlg.entry} today={today} onDone={() => setDlg(null)} />}
        </DialogContent>}
      </Dialog>
    </div>
  );
}

function EntryForm({ merchantId, kind, entry, today, onDone }: { merchantId: string; kind: "income" | "expense"; entry?: Entry; today: string; onDone: () => void }) {
  const t = useTranslations("fin");
  const [state, action] = useActionState(saveEntry.bind(null, entry?.id ?? null), null);
  const [unpaid, setUnpaid] = useState(entry?.status === "unpaid");
  const [doc, setDoc] = useState(entry?.attachment_path ?? "");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (state?.ok) { toast.success(t("saved")); onDone(); } }, [state, onDone, t]);
  async function upload(file?: File) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024 || !["image/png", "image/jpeg", "image/webp", "image/heic", "application/pdf"].includes(file.type)) return toast.error(t("invoiceHint"));
    setUploading(true);
    const ext = file.type === "application/pdf" ? "pdf" : file.type.split("/")[1];
    const path = `${merchantId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await createClient().storage.from("finance-docs").upload(path, file, { contentType: file.type });
    setUploading(false);
    if (error) return toast.error(t("errors.generic"));
    setDoc(path);
  }
  const cats = kind === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  return (
    <ActionForm action={action} className="space-y-4">
      <FormAlert>{state?.error ? (t.has(`errors.${state.error}`) ? t(`errors.${state.error}` as "errors.generic") : t("errors.generic")) : null}</FormAlert>
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="attachment_path" value={doc} />
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("form.amount")} htmlFor="f-amount"><div className="relative"><Input id="f-amount" name="amount" inputMode="decimal" required defaultValue={entry ? String(entry.amount_millimes / 1000) : ""} className="h-12 pe-14 text-lg" dir="ltr" autoFocus /><span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-sm text-fg-muted">TND</span></div></Field>
        <Field label={t("form.date")} htmlFor="f-date"><Input id="f-date" name="occurred_on" type="date" required defaultValue={entry?.occurred_on ?? today} className="h-12" /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("form.category")} htmlFor="f-cat"><select id="f-cat" name="category" defaultValue={entry?.category ?? cats[0]} className={sel}>{cats.map((c) => <option key={c} value={c}>{t(`cat.${c}`)}</option>)}</select></Field>
        <Field label={t("form.method")} htmlFor="f-method"><select id="f-method" name="method" defaultValue={entry?.method ?? "cash"} className={sel}><option value="" />{METHODS.map((m) => <option key={m} value={m}>{t(`method.${m}`)}</option>)}</select></Field>
      </div>
      <Field label={t("form.label")} htmlFor="f-label"><Input id="f-label" name="label" maxLength={120} defaultValue={entry?.label ?? ""} placeholder={kind === "income" ? t("form.incomePlaceholder") : t("form.expensePlaceholder")} /></Field>
      {kind === "expense" && (
        <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border p-3">
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="unpaid" checked={unpaid} onChange={(e) => setUnpaid(e.target.checked)} className="size-4 accent-ink-900" />{t("form.unpaid")}</label>
          {unpaid && <Field label={t("form.due")} htmlFor="f-due" className="flex-1"><Input id="f-due" name="due_on" type="date" defaultValue={entry?.due_on ?? ""} /></Field>}
        </div>
      )}
      <div className="flex items-center gap-3 rounded-xl border border-dashed border-border-strong p-3">
        <Paperclip className="size-5 text-fg-subtle" />
        <span className="min-w-0 flex-1 truncate text-sm text-fg-muted">{uploading ? "…" : doc ? t("form.invoiceAttached") : t("form.invoice")}</span>
        <input ref={fileRef} type="file" accept="image/*,application/pdf" capture="environment" className="hidden" onChange={(e) => upload(e.target.files?.[0])} data-testid="invoice-input" />
        {doc && <Button type="button" size="sm" variant="ghost" onClick={() => setDoc("")}>{t("form.remove")}</Button>}
        <Button type="button" size="sm" variant="secondary" onClick={() => fileRef.current?.click()}>{doc ? t("form.replace") : t("form.add")}</Button>
      </div>
      <Field label={t("form.note")} htmlFor="f-note"><Textarea id="f-note" name="note" maxLength={500} defaultValue={entry?.note ?? ""} /></Field>
      <div className="flex justify-end"><SubmitButton disabled={uploading}>{t("form.save")}</SubmitButton></div>
    </ActionForm>
  );
}

function RecurringForm({ onDone }: { onDone: () => void }) {
  const t = useTranslations("fin");
  const [state, action] = useActionState(saveRecurring, null);
  useEffect(() => { if (state?.ok) { toast.success(t("saved")); onDone(); } }, [state, onDone, t]);
  return (
    <ActionForm action={action} className="space-y-4">
      <FormAlert>{state?.error ? t("errors.validation") : null}</FormAlert>
      <Field label={t("form.label")} htmlFor="r-label"><Input id="r-label" name="label" required maxLength={120} placeholder={t("form.recurringPlaceholder")} /></Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t("form.amount")} htmlFor="r-amount"><Input id="r-amount" name="amount" inputMode="decimal" required dir="ltr" /></Field>
        <Field label={t("form.category")} htmlFor="r-cat"><select id="r-cat" name="category" defaultValue="rent" className={sel}>{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{t(`cat.${c}`)}</option>)}</select></Field>
        <Field label={t("form.day")} htmlFor="r-day"><Input id="r-day" name="day_of_month" type="number" min={1} max={28} defaultValue={1} required /></Field>
      </div>
      <p className="flex items-center gap-2 text-xs text-fg-muted"><Wallet className="size-4" />{t("form.recurringHint")}</p>
      <div className="flex justify-end"><SubmitButton>{t("form.save")}</SubmitButton></div>
    </ActionForm>
  );
}
