"use client";
import Link from "next/link";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Ban, Check, ChevronLeft, ChevronRight, CircleSlash, Clock, Lock, Pencil, Plus, Trash2, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { ActionForm } from "@/components/forms/action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormAlert } from "@/components/forms/form-alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { addTimeBlock, completeAppointment, createManualAppointment, decideAppointment, deleteTimeBlock, setAppointmentStatus } from "@/features/appointments/actions";
import { addDays } from "@/lib/appointments/time";
import { cn } from "@/lib/utils";

export type AgendaItem = {
  id: string; status: "pending" | "confirmed" | "declined" | "canceled" | "completed" | "no_show"; day: string; from: string; to: string; minutes: number;
  note: string | null; merchantNote: string | null; source: string; customer: { id: string; name: string; phone: string | null; noShows: number } | null;
};
type Block = { id: string; day: string; from: string; to: string; reason: string | null };
const TONE = { pending: "warning", confirmed: "success", completed: "neutral", canceled: "neutral", declined: "neutral", no_show: "danger" } as const;
type Dlg = { kind: "edit" | "decline" | "complete"; item: AgendaItem } | { kind: "new" } | { kind: "block" } | null;

export function Agenda({ from, today, days, items, pending, blocks, defaultMinutes, canManageCustomers }: { from: string; today: string; days: string[]; items: AgendaItem[]; pending: AgendaItem[]; blocks: Block[]; defaultMinutes: number; canManageCustomers: boolean }) {
  const t = useTranslations("appt");
  const format = useFormatter();
  const [dlg, setDlg] = useState<Dlg>(null);
  const [busy, start] = useTransition();
  const dayLabel = (d: string) => format.dateTime(new Date(`${d}T12:00:00Z`), { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
  const fail = (e: string) => toast.error(t.has(`errors.${e}`) ? t(`errors.${e}` as "errors.generic") : t("errors.generic"));
  const act = (p: Promise<{ ok: boolean; error?: string }>, msg: string) => start(async () => { const r = await p; if (r.ok) toast.success(msg); else fail(r.error!); });

  const Row = ({ a, showDay }: { a: AgendaItem; showDay?: boolean }) => (
    <li className={cn("flex flex-wrap items-start gap-3 px-4 py-3", (a.status === "canceled" || a.status === "declined") && "opacity-50")} data-testid="appointment">
      <div className="w-24 shrink-0 tabular" dir="ltr">
        {showDay && <div className="text-xs text-fg-muted">{format.dateTime(new Date(`${a.day}T12:00:00Z`), { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" })}</div>}
        <div className="font-semibold">{a.from}</div><div className="text-xs text-fg-muted">{a.to}</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {a.customer && (canManageCustomers ? <Link href={`/dashboard/customers/${a.customer.id}`} className="font-medium hover:underline">{a.customer.name}</Link> : <span className="font-medium">{a.customer.name}</span>)}
          <Badge tone={TONE[a.status]} dot>{t(`status.${a.status}`)}</Badge>
          {a.customer && a.customer.noShows >= 2 && <Badge tone="danger"><TriangleAlert className="size-3" />{t("noShows", { count: a.customer.noShows })}</Badge>}
          {a.source === "manual" && <span className="text-xs text-fg-subtle">{t("manual")}</span>}
        </div>
        {a.note && <p className="mt-1 whitespace-pre-wrap text-sm">{a.note}</p>}
        {a.merchantNote && <p className="mt-1 text-xs text-fg-muted">💬 {a.merchantNote}</p>}
        {a.customer?.phone && <a href={`tel:${a.customer.phone}`} className="mt-1 inline-block text-xs text-fg-muted" dir="ltr">{a.customer.phone}</a>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {a.status === "pending" && <>
          <Button size="sm" disabled={busy} onClick={() => act(decideAppointment(a.id, true), t("toast.confirmed"))}><Check />{t("actions.confirm")}</Button>
          <Button size="sm" variant="secondary" onClick={() => setDlg({ kind: "edit", item: a })}><Pencil />{t("actions.change")}</Button>
          <Button size="sm" variant="ghost" onClick={() => setDlg({ kind: "decline", item: a })}><X />{t("actions.decline")}</Button>
        </>}
        {a.status === "confirmed" && <>
          <Button size="sm" onClick={() => setDlg({ kind: "complete", item: a })}><Check />{t("actions.complete")}</Button>
          <Button size="sm" variant="secondary" onClick={() => setDlg({ kind: "edit", item: a })} aria-label={t("actions.change")}><Pencil /></Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(setAppointmentStatus(a.id, "no_show"), t("toast.noShow"))}><CircleSlash />{t("actions.noShow")}</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => { if (confirm(t("cancelConfirm"))) act(setAppointmentStatus(a.id, "canceled"), t("toast.canceled")); }} aria-label={t("actions.cancel")}><Ban /></Button>
        </>}
      </div>
    </li>
  );

  return (
    <div className="space-y-6">
      {pending.length > 0 && (
        <Card className="overflow-hidden border-warning-500/40">
          <div className="flex items-center gap-2 border-b border-border bg-warning-50 px-4 py-3 text-sm font-semibold text-warning-700"><Clock className="size-4" />{t("pendingTitle", { count: pending.length })}</div>
          <ul className="divide-y divide-border" data-testid="pending-list">{pending.map((a) => <Row key={a.id} a={a} showDay />)}</ul>
        </Card>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button asChild size="icon" variant="ghost"><Link href={`?from=${addDays(from, -7)}`} aria-label={t("prevWeek")}><ChevronLeft className="rtl:rotate-180" /></Link></Button>
          <Button asChild size="sm" variant="secondary"><Link href={`?from=${today}`}>{t("today")}</Link></Button>
          <Button asChild size="icon" variant="ghost"><Link href={`?from=${addDays(from, 7)}`} aria-label={t("nextWeek")}><ChevronRight className="rtl:rotate-180" /></Link></Button>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setDlg({ kind: "block" })}><Lock />{t("block")}</Button>
          <Button onClick={() => setDlg({ kind: "new" })}><Plus />{t("new")}</Button>
        </div>
      </div>

      <div className="space-y-4">
        {days.map((d) => {
          const list = items.filter((a) => a.day === d);
          const dayBlocks = blocks.filter((b) => b.day === d);
          return (
            <Card key={d} className="overflow-hidden">
              <div className={cn("flex items-center justify-between border-b border-border px-4 py-2.5 text-sm font-semibold capitalize", d === today ? "bg-lime-100 text-ink-900" : "bg-surface-muted")}>
                <span>{dayLabel(d)}</span><span className="text-xs font-normal text-fg-muted">{list.filter((a) => a.status === "confirmed" || a.status === "pending").length || ""}</span>
              </div>
              {list.length === 0 && dayBlocks.length === 0 ? <p className="px-4 py-3 text-sm text-fg-subtle">{t("emptyDay")}</p> : (
                <ul className="divide-y divide-border">
                  {dayBlocks.map((b) => (
                    <li key={b.id} className="flex items-center gap-3 bg-surface-muted/60 px-4 py-2.5 text-sm text-fg-muted">
                      <Lock className="size-4" /><span className="tabular" dir="ltr">{b.from} – {b.to}</span><span className="flex-1 truncate">{b.reason ?? t("blocked")}</span>
                      <Button size="icon" variant="ghost" disabled={busy} onClick={() => start(() => deleteTimeBlock(b.id))} aria-label={t("unblock")}><Trash2 /></Button>
                    </li>
                  ))}
                  {list.map((a) => <Row key={a.id} a={a} />)}
                </ul>
              )}
            </Card>
          );
        })}
      </div>

      <Dialog open={dlg !== null} onOpenChange={(o) => !o && setDlg(null)}>
        {dlg && <DialogContent title={dlg.kind === "new" ? t("new") : dlg.kind === "block" ? t("block") : dlg.kind === "decline" ? t("actions.decline") : dlg.kind === "complete" ? t("actions.complete") : t("actions.change")}>
          {dlg.kind === "edit" && <EditForm item={dlg.item} onDone={() => setDlg(null)} />}
          {dlg.kind === "decline" && <DeclineForm item={dlg.item} onDone={() => setDlg(null)} />}
          {dlg.kind === "complete" && <CompleteForm item={dlg.item} onDone={() => setDlg(null)} />}
          {dlg.kind === "new" && <NewForm day={from < today ? today : from} minutes={defaultMinutes} onDone={() => setDlg(null)} />}
          {dlg.kind === "block" && <BlockForm day={from < today ? today : from} onDone={() => setDlg(null)} />}
        </DialogContent>}
      </Dialog>
    </div>
  );
}

function useResult() {
  const t = useTranslations("appt");
  return (r: { ok: boolean; error?: string }, msg: string, done: () => void) => {
    if (r.ok) { toast.success(msg); done(); } else toast.error(t.has(`errors.${r.error}`) ? t(`errors.${r.error}` as "errors.generic") : t("errors.generic"));
  };
}

function EditForm({ item, onDone }: { item: AgendaItem; onDone: () => void }) {
  const t = useTranslations("appt");
  const result = useResult();
  const [pending, start] = useTransition();
  const [v, setV] = useState({ day: item.day, time: item.from, minutes: item.minutes, message: "", force: false });
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => result(await decideAppointment(item.id, true, {
      ...(v.day !== item.day || v.time !== item.from ? { day: v.day, time: v.time } : {}), ...(v.minutes !== item.minutes ? { minutes: v.minutes } : {}), message: v.message || undefined, force: v.force,
    }), t("toast.confirmed"), onDone)); }}>
      {item.note && <p className="rounded-xl bg-surface-muted p-3 text-sm">{item.note}</p>}
      <div className="grid grid-cols-3 gap-3">
        <Field label={t("form.day")} htmlFor="e-day"><Input id="e-day" type="date" value={v.day} onChange={(e) => setV({ ...v, day: e.target.value })} required /></Field>
        <Field label={t("form.time")} htmlFor="e-time"><Input id="e-time" type="time" value={v.time} onChange={(e) => setV({ ...v, time: e.target.value })} required /></Field>
        <Field label={t("form.minutes")} htmlFor="e-min"><Input id="e-min" type="number" min={5} max={720} step={5} value={v.minutes} onChange={(e) => setV({ ...v, minutes: Number(e.target.value) })} required /></Field>
      </div>
      <Field label={t("form.message")} htmlFor="e-msg" hint={t("form.messageHint")}><Textarea id="e-msg" maxLength={300} value={v.message} onChange={(e) => setV({ ...v, message: e.target.value })} /></Field>
      <label className="flex items-center gap-2 text-sm text-fg-muted"><input type="checkbox" checked={v.force} onChange={(e) => setV({ ...v, force: e.target.checked })} className="size-4 accent-ink-900" />{t("form.force")}</label>
      <div className="flex justify-end"><Button type="submit" loading={pending}><Check />{t("actions.confirm")}</Button></div>
    </form>
  );
}

function DeclineForm({ item, onDone }: { item: AgendaItem; onDone: () => void }) {
  const t = useTranslations("appt");
  const result = useResult();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState("");
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => result(await decideAppointment(item.id, false, { message: msg || undefined }), t("toast.declined"), onDone)); }}>
      <Field label={t("form.message")} htmlFor="d-msg" hint={t("form.declineHint")}><Textarea id="d-msg" maxLength={300} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={t("form.declinePlaceholder")} /></Field>
      <div className="flex justify-end"><Button type="submit" variant="danger" loading={pending}><X />{t("actions.decline")}</Button></div>
    </form>
  );
}

function CompleteForm({ item, onDone }: { item: AgendaItem; onDone: () => void }) {
  const t = useTranslations("appt");
  const result = useResult();
  const [pending, start] = useTransition();
  const [amount, setAmount] = useState("");
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const n = Number(amount.replace(",", ".")); start(async () => result(await completeAppointment(item.id, n > 0 ? n : null), t("toast.completed"), onDone)); }}>
      <p className="text-sm text-fg-muted">{t("form.completeHint")}</p>
      <Field label={t("form.amount")} htmlFor="c-amount"><div className="relative"><Input id="c-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))} className="h-12 pe-14 text-lg" dir="ltr" autoFocus /><span className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-sm text-fg-muted">TND</span></div></Field>
      <div className="flex justify-end"><Button type="submit" loading={pending}><Check />{t("actions.complete")}</Button></div>
    </form>
  );
}

function NewForm({ day, minutes, onDone }: { day: string; minutes: number; onDone: () => void }) {
  const t = useTranslations("appt");
  const [state, action] = useActionState(createManualAppointment, null);
  useEffect(() => { if (state?.ok) { toast.success(t("toast.created")); onDone(); } }, [state, onDone, t]);
  return (
    <ActionForm action={action} className="space-y-4">
      <FormAlert>{state?.error ? (t.has(`errors.${state.error}`) ? t(`errors.${state.error}` as "errors.generic") : t("errors.generic")) : null}</FormAlert>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("form.phone")} htmlFor="n-phone"><Input id="n-phone" name="phone" type="tel" required dir="ltr" placeholder="20 123 456" /></Field>
        <Field label={t("form.firstName")} htmlFor="n-name" hint={t("form.firstNameHint")}><Input id="n-name" name="first_name" maxLength={60} /></Field>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t("form.day")} htmlFor="n-day"><Input id="n-day" name="day" type="date" defaultValue={day} required /></Field>
        <Field label={t("form.time")} htmlFor="n-time"><Input id="n-time" name="time" type="time" defaultValue="10:00" required /></Field>
        <Field label={t("form.minutes")} htmlFor="n-min"><Input id="n-min" name="minutes" type="number" min={5} max={720} step={5} defaultValue={minutes} required /></Field>
      </div>
      <Field label={t("form.note")} htmlFor="n-note"><Textarea id="n-note" name="note" maxLength={500} /></Field>
      <label className="flex items-center gap-2 text-sm text-fg-muted"><input type="checkbox" name="force" className="size-4 accent-ink-900" />{t("form.force")}</label>
      <div className="flex justify-end"><SubmitButton>{t("form.create")}</SubmitButton></div>
    </ActionForm>
  );
}

function BlockForm({ day, onDone }: { day: string; onDone: () => void }) {
  const t = useTranslations("appt");
  const [state, action] = useActionState(addTimeBlock, null);
  useEffect(() => { if (state?.ok) { toast.success(t("toast.blocked")); onDone(); } }, [state, onDone, t]);
  return (
    <ActionForm action={action} className="space-y-4">
      <FormAlert>{state?.error ? t("errors.validation") : null}</FormAlert>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t("form.day")} htmlFor="b-day"><Input id="b-day" name="day" type="date" defaultValue={day} required /></Field>
        <Field label={t("form.from")} htmlFor="b-from"><Input id="b-from" name="from" type="time" defaultValue="13:00" required /></Field>
        <Field label={t("form.to")} htmlFor="b-to"><Input id="b-to" name="to" type="time" defaultValue="14:00" required /></Field>
      </div>
      <Field label={t("form.reason")} htmlFor="b-reason"><Input id="b-reason" name="reason" maxLength={120} placeholder={t("form.reasonPlaceholder")} /></Field>
      <div className="flex justify-end"><SubmitButton>{t("block")}</SubmitButton></div>
    </ActionForm>
  );
}
