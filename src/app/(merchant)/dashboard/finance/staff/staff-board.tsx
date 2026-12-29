"use client";
import Link from "next/link";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Banknote, Check, ChevronLeft, ChevronRight, Clock, HandCoins, LogIn, LogOut, Pencil, Phone, Plus, Trash2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { ActionForm } from "@/components/forms/action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormAlert } from "@/components/forms/form-alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/states";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { addShift, clockStaff, deleteShift, deleteStaff, giveAdvance, paySalary, saveStaff } from "@/features/finance/actions";
import { METHODS } from "@/features/finance/constants";
import { cn } from "@/lib/utils";

export type StaffRow = {
  id: string; full_name: string; job_title: string | null; phone: string | null; monthly_salary_millimes: number; pay_day: number; start_date: string; end_date: string | null; notes: string | null;
  pointage: boolean; daily_hours: number; rest_weekday: number | null;
  att: null | { hourlyMillimes: number; dailyMillimes: number; minutes: number; daysPresent: number; restDays: number; workMillimes: number; restMillimes: number; earnedMillimes: number; openSince: string | null; openDay: string | null;
    shifts: { id: string; day: string; in: string; out: string | null; minutes: number }[] };
  due: { base: number; advances: number; due: number; paid: number | null; worked_days: number; month_days: number };
  moves: { id: string; kind: "advance" | "salary"; amount: number; on: string; note: string | null }[];
};
const sel = "h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm";
const shiftMonth = (m: string, n: number) => { const [y, mo] = m.split("-").map(Number) as [number, number]; return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7); };
type Dlg = { kind: "staff"; row?: StaffRow } | { kind: "advance" | "pay" | "shifts"; row: StaffRow } | null;
const hm = (min: number) => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;

export function StaffBoard({ month, today, rows }: { month: string; today: string; rows: StaffRow[] }) {
  const t = useTranslations("fin.staff");
  const format = useFormatter();
  const money = (m: number) => format.number(m / 1000, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const date = (d: string) => format.dateTime(new Date(`${d}T12:00:00Z`), { timeZone: "UTC", dateStyle: "medium" });
  const [dlg, setDlg] = useState<Dlg>(null);
  const [busy, start] = useTransition();
  const monthLabel = format.dateTime(new Date(`${month}-15T12:00:00Z`), { timeZone: "UTC", month: "long", year: "numeric" });
  const employed = rows.filter((r) => r.due.worked_days > 0);
  const total = employed.reduce((s, r) => s + (r.att ? r.att.earnedMillimes : r.due.base), 0);
  const clock = (id: string, a: "in" | "out") => start(async () => { const r = await clockStaff(id, a); if (r?.error) toast.error(t.has(`errors.${r.error}`) ? t(`errors.${r.error}` as "errors.generic") : t("errors.generic")); else toast.success(t(a === "in" ? "point.inToast" : "point.outToast")); });
  const left = employed.filter((r) => r.due.paid == null).reduce((s, r) => s + r.due.due, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button asChild size="icon" variant="ghost"><Link href={`?m=${shiftMonth(month, -1)}`} aria-label={t("prevMonth")}><ChevronLeft className="rtl:rotate-180" /></Link></Button>
          <span className="min-w-36 text-center font-semibold capitalize">{monthLabel}</span>
          <Button asChild size="icon" variant="ghost"><Link href={`?m=${shiftMonth(month, 1)}`} aria-label={t("nextMonth")}><ChevronRight className="rtl:rotate-180" /></Link></Button>
        </div>
        <Button onClick={() => setDlg({ kind: "staff" })}><Plus />{t("add")}</Button>
      </div>

      {rows.length === 0 ? <EmptyState icon={<UserRound />} title={t("emptyTitle")} description={t("emptyDesc")} /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Card><CardContent className="pt-5"><div className="text-xs font-medium uppercase tracking-[0.12em] text-fg-subtle">{t("totalMonth")}</div><div className="mt-1 font-display text-3xl tabular">{money(total)} <span className="text-sm text-fg-muted">TND</span></div></CardContent></Card>
            <Card><CardContent className="pt-5"><div className="text-xs font-medium uppercase tracking-[0.12em] text-fg-subtle">{t("leftToPay")}</div><div className={cn("mt-1 font-display text-3xl tabular", left > 0 ? "text-warning-700" : "text-success-700")} data-testid="left-to-pay">{money(left)} <span className="text-sm text-fg-muted">TND</span></div></CardContent></Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {rows.map((r) => {
              const active = r.due.worked_days > 0;
              const paid = r.due.paid != null;
              return (
                <Card key={r.id} className={cn(!active && "opacity-60")} data-testid="staff-card">
                  <CardContent className="space-y-4 pt-5">
                    <div className="flex items-start gap-3">
                      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-ink-900 font-semibold text-lime-300">{r.full_name.slice(0, 1).toUpperCase()}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{r.full_name}</span>
                          {!active ? <Badge>{r.end_date && r.end_date < `${month}-01` ? t("left") : t("notStarted")}</Badge> : paid ? <Badge tone="success" dot>{t("paid")}</Badge> : <Badge tone="warning" dot>{t("toPay")}</Badge>}</div>
                        <div className="text-sm text-fg-muted">{[r.job_title, t("since", { date: date(r.start_date) })].filter(Boolean).join(" · ")}</div>
                        {r.phone && <a href={`tel:${r.phone}`} className="mt-0.5 inline-flex items-center gap-1 text-xs text-fg-muted" dir="ltr"><Phone className="size-3" />{r.phone}</a>}
                      </div>
                      <Button size="icon" variant="ghost" onClick={() => setDlg({ kind: "staff", row: r })} aria-label={t("edit")}><Pencil /></Button>
                    </div>
                    {r.att && active && (
                      <div className="space-y-3 rounded-xl border border-border p-3" data-testid="pointage">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-sm font-medium"><Clock className="size-4" />{r.att.openSince ? t("point.present", { time: r.att.openSince }) : t("point.absent")}</span>
                          {month === today.slice(0, 7) && (r.att.openSince
                            ? <Button size="sm" variant="secondary" disabled={busy} onClick={() => clock(r.id, "out")} data-testid="clock-out"><LogOut />{t("point.out")}</Button>
                            : <Button size="sm" disabled={busy} onClick={() => clock(r.id, "in")} data-testid="clock-in"><LogIn />{t("point.in")}</Button>)}
                        </div>
                        {r.att.openSince && r.att.openDay !== today && <p className="text-xs text-warning-700">{t("point.forgotten")}</p>}
                        <dl className="grid grid-cols-3 gap-2 text-center text-sm">
                          <div><dt className="text-xs text-fg-muted">{t("point.hours")}</dt><dd className="tabular font-semibold" data-testid="hours">{hm(r.att.minutes)}</dd><dd className="text-[11px] text-fg-subtle">{t("point.days", { n: r.att.daysPresent })}</dd></div>
                          <div><dt className="text-xs text-fg-muted">{t("point.rate")}</dt><dd className="tabular font-semibold">{money(r.att.hourlyMillimes)}</dd><dd className="text-[11px] text-fg-subtle">{t("point.perHour")}</dd></div>
                          <div><dt className="text-xs text-fg-muted">{t("point.rest")}</dt><dd className="tabular font-semibold">{money(r.att.restMillimes)}</dd><dd className="text-[11px] text-fg-subtle">{t("point.restDays", { n: r.att.restDays })}</dd></div>
                        </dl>
                        <button type="button" className="text-xs font-medium underline underline-offset-2" onClick={() => setDlg({ kind: "shifts", row: r })}>{t("point.details")}</button>
                      </div>
                    )}
                    <dl className="grid grid-cols-3 gap-2 rounded-xl bg-surface-muted p-3 text-center text-sm">
                      <div><dt className="text-xs text-fg-muted">{r.att ? t("point.earned") : t("salary")}</dt><dd className="tabular font-semibold" data-testid="earned">{money(r.att ? r.att.earnedMillimes : r.due.base)}</dd>{!r.att && r.due.base !== r.monthly_salary_millimes && active && <dd className="text-[11px] text-fg-subtle">{t("prorated", { days: r.due.worked_days, total: r.due.month_days })}</dd>}</div>
                      <div><dt className="text-xs text-fg-muted">{t("advances")}</dt><dd className="tabular font-semibold">{money(r.due.advances)}</dd></div>
                      <div><dt className="text-xs text-fg-muted">{paid ? t("paidAmount") : t("due")}</dt><dd className={cn("tabular font-semibold", paid ? "text-success-700" : "text-warning-700")}>{money(paid ? r.due.paid! : r.due.due)}</dd></div>
                    </dl>
                    <p className="text-xs text-fg-muted">{t("payDay", { day: r.pay_day })}</p>
                    {r.moves.length > 0 && (
                      <ul className="space-y-1 text-xs">{r.moves.map((m) => (
                        <li key={m.id} className="flex justify-between gap-2"><span className="text-fg-muted">{date(m.on)} · {m.kind === "advance" ? t("advance") : t("salaryPayment")}{m.note ? ` · ${m.note}` : ""}</span><span className="tabular">{money(m.amount)}</span></li>
                      ))}</ul>
                    )}
                    {active && !paid && (
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" onClick={() => setDlg({ kind: "pay", row: r })}><Banknote />{t("pay")}</Button>
                        <Button size="sm" variant="secondary" onClick={() => setDlg({ kind: "advance", row: r })}><HandCoins />{t("giveAdvance")}</Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}

      <Dialog open={dlg !== null} onOpenChange={(o) => !o && setDlg(null)}>
        {dlg && <DialogContent title={dlg.kind === "staff" ? (dlg.row ? dlg.row.full_name : t("add")) : dlg.kind === "pay" ? t("payTitle", { name: dlg.row.full_name }) : dlg.kind === "shifts" ? t("point.title", { name: dlg.row.full_name }) : t("advanceTitle", { name: dlg.row.full_name })}>
          {dlg.kind === "staff" && <StaffForm row={dlg.row} today={today} onDone={() => setDlg(null)} onDelete={dlg.row ? () => { if (confirm(t("deleteConfirm"))) start(async () => { await deleteStaff(dlg.row!.id); setDlg(null); }); } : undefined} busy={busy} />}
          {dlg.kind === "shifts" && <ShiftsPanel row={rows.find((x) => x.id === dlg.row.id) ?? dlg.row} today={today} date={date} busy={busy} onDelete={(id) => start(async () => { await deleteShift(id); })} />}
          {dlg.kind === "pay" && <PayForm row={dlg.row} month={month} today={today} onDone={() => setDlg(null)} />}
          {dlg.kind === "advance" && <AdvanceForm row={dlg.row} month={month} today={today} onDone={() => setDlg(null)} />}
        </DialogContent>}
      </Dialog>
    </div>
  );
}

function useDone(state: { ok?: boolean } | null, msg: string, onDone: () => void) {
  useEffect(() => { if (state?.ok) { toast.success(msg); onDone(); } }, [state, msg, onDone]);
}
function ErrorAlert({ error }: { error?: string }) {
  const t = useTranslations("fin.staff");
  return <FormAlert>{error ? (t.has(`errors.${error}`) ? t(`errors.${error}` as "errors.generic") : t("errors.generic")) : null}</FormAlert>;
}

function StaffForm({ row, today, onDone, onDelete, busy }: { row?: StaffRow; today: string; onDone: () => void; onDelete?: () => void; busy: boolean }) {
  const t = useTranslations("fin.staff");
  const [state, action] = useActionState(saveStaff.bind(null, row?.id ?? null), null);
  useDone(state, t("saved"), onDone);
  return (
    <ActionForm action={action} className="space-y-4">
      <ErrorAlert error={state?.error} />
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("form.name")} htmlFor="s-name"><Input id="s-name" name="full_name" required maxLength={120} defaultValue={row?.full_name} autoFocus /></Field>
        <Field label={t("form.job")} htmlFor="s-job"><Input id="s-job" name="job_title" maxLength={80} defaultValue={row?.job_title ?? ""} placeholder={t("form.jobPlaceholder")} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("form.salary")} htmlFor="s-salary"><div className="relative"><Input id="s-salary" name="salary" inputMode="decimal" required defaultValue={row ? String(row.monthly_salary_millimes / 1000) : ""} className="pe-12" dir="ltr" /><span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-sm text-fg-muted">TND</span></div></Field>
        <Field label={t("form.payDay")} htmlFor="s-payday" hint={t("form.payDayHint")}><Input id="s-payday" name="pay_day" type="number" min={1} max={28} required defaultValue={row?.pay_day ?? 1} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("form.start")} htmlFor="s-start" hint={t("form.startHint")}><Input id="s-start" name="start_date" type="date" required defaultValue={row?.start_date ?? today} /></Field>
        <Field label={t("form.end")} htmlFor="s-end" hint={t("form.endHint")}><Input id="s-end" name="end_date" type="date" defaultValue={row?.end_date ?? ""} /></Field>
      </div>
      <div className="space-y-3 rounded-xl border border-border p-3">
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="pointage" defaultChecked={row?.pointage ?? false} className="mt-0.5 size-4" /><span><span className="font-medium">{t("form.pointage")}</span><span className="block text-xs text-fg-muted">{t("form.pointageHint")}</span></span></label>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("form.dailyHours")} htmlFor="s-hours"><Input id="s-hours" name="daily_hours" type="number" min={1} max={24} step="0.5" defaultValue={row?.daily_hours ?? 8} /></Field>
          <Field label={t("form.restDay")} htmlFor="s-rest"><select id="s-rest" name="rest_weekday" defaultValue={row ? (row.rest_weekday ?? "") : 0} className={sel}><option value="">{t("form.noRest")}</option>{[1, 2, 3, 4, 5, 6, 0].map((d) => <option key={d} value={d}>{t(`weekday.${d}` as "weekday.0")}</option>)}</select></Field>
        </div>
      </div>
      <Field label={t("form.phone")} htmlFor="s-phone"><Input id="s-phone" name="phone" type="tel" maxLength={30} defaultValue={row?.phone ?? ""} dir="ltr" /></Field>
      <Field label={t("form.notes")} htmlFor="s-notes"><Textarea id="s-notes" name="notes" maxLength={500} defaultValue={row?.notes ?? ""} /></Field>
      <div className="flex justify-between gap-2">
        {onDelete ? <Button type="button" variant="ghost" disabled={busy} onClick={onDelete}><Trash2 />{t("delete")}</Button> : <span />}
        <SubmitButton>{t("form.save")}</SubmitButton>
      </div>
    </ActionForm>
  );
}

function PayForm({ row, month, today, onDone }: { row: StaffRow; month: string; today: string; onDone: () => void }) {
  const t = useTranslations("fin.staff");
  const tm = useTranslations("fin.method");
  const format = useFormatter();
  const [state, action] = useActionState(paySalary.bind(null, row.id, month), null);
  useDone(state, t("paidToast"), onDone);
  return (
    <ActionForm action={action} className="space-y-4">
      <ErrorAlert error={state?.error} />
      <p className="rounded-xl bg-surface-muted p-3 text-sm">{t(row.att ? "point.payCalc" : "payCalc", { salary: format.number((row.att ? row.att.earnedMillimes : row.due.base) / 1000, { maximumFractionDigits: 3 }), advances: format.number(row.due.advances / 1000, { maximumFractionDigits: 3 }) })}</p>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t("form.amount")} htmlFor="p-amount" className="col-span-3 sm:col-span-1"><Input id="p-amount" name="amount" inputMode="decimal" required defaultValue={String(row.due.due / 1000)} className="h-12 text-lg" dir="ltr" /></Field>
        <Field label={t("form.date")} htmlFor="p-date"><Input id="p-date" name="paid_on" type="date" required defaultValue={today} className="h-12" /></Field>
        <Field label={t("form.method")} htmlFor="p-method"><select id="p-method" name="method" defaultValue="cash" className={cn(sel, "h-12")}>{METHODS.map((m) => <option key={m} value={m}>{tm(m)}</option>)}</select></Field>
      </div>
      <div className="flex justify-end"><SubmitButton><Check />{t("pay")}</SubmitButton></div>
    </ActionForm>
  );
}

function AdvanceForm({ row, month, today, onDone }: { row: StaffRow; month: string; today: string; onDone: () => void }) {
  const t = useTranslations("fin.staff");
  const tm = useTranslations("fin.method");
  const [state, action] = useActionState(giveAdvance.bind(null, row.id, month), null);
  useDone(state, t("advanceToast"), onDone);
  return (
    <ActionForm action={action} className="space-y-4">
      <ErrorAlert error={state?.error} />
      <p className="text-sm text-fg-muted">{t("advanceHint")}</p>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t("form.amount")} htmlFor="a-amount"><Input id="a-amount" name="amount" inputMode="decimal" required className="h-12 text-lg" dir="ltr" autoFocus /></Field>
        <Field label={t("form.date")} htmlFor="a-date"><Input id="a-date" name="given_on" type="date" required defaultValue={today} className="h-12" /></Field>
        <Field label={t("form.method")} htmlFor="a-method"><select id="a-method" name="method" defaultValue="cash" className={cn(sel, "h-12")}>{METHODS.map((m) => <option key={m} value={m}>{tm(m)}</option>)}</select></Field>
      </div>
      <Field label={t("form.notes")} htmlFor="a-note"><Input id="a-note" name="note" maxLength={200} /></Field>
      <div className="flex justify-end"><SubmitButton>{t("giveAdvance")}</SubmitButton></div>
    </ActionForm>
  );
}

function ShiftsPanel({ row, today, date, busy, onDelete }: { row: StaffRow; today: string; date: (d: string) => string; busy: boolean; onDelete: (id: string) => void }) {
  const t = useTranslations("fin.staff");
  const [state, action] = useActionState(addShift.bind(null, row.id), null);
  useEffect(() => { if (state?.ok) toast.success(t("point.added")); }, [state, t]);
  const shifts = row.att?.shifts ?? [];
  return (
    <div className="space-y-4">
      {shifts.length === 0 ? <p className="text-sm text-fg-muted">{t("point.none")}</p> : (
        <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">{shifts.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg bg-surface-muted px-3 py-2" data-testid="shift">
            <span>{date(s.day)} · <span dir="ltr">{s.in} → {s.out ?? "…"}</span></span>
            <span className="flex items-center gap-2"><span className="tabular font-medium">{s.out ? hm(s.minutes) : t("point.running")}</span>
              <Button size="icon" variant="ghost" disabled={busy} onClick={() => { if (confirm(t("point.deleteConfirm"))) onDelete(s.id); }} aria-label={t("delete")}><Trash2 /></Button></span>
          </li>))}</ul>
      )}
      <ActionForm action={action} className="space-y-3 border-t border-border pt-4">
        <p className="text-sm font-medium">{t("point.addTitle")}</p>
        <ErrorAlert error={state?.error} />
        <div className="grid grid-cols-3 gap-3">
          <Field label={t("form.date")} htmlFor="sh-date"><Input id="sh-date" name="work_date" type="date" required max={today} defaultValue={today} /></Field>
          <Field label={t("point.in")} htmlFor="sh-in"><Input id="sh-in" name="time_in" type="time" required defaultValue="09:00" /></Field>
          <Field label={t("point.out")} htmlFor="sh-out"><Input id="sh-out" name="time_out" type="time" required defaultValue="17:00" /></Field>
        </div>
        <div className="flex justify-end"><SubmitButton><Plus />{t("point.add")}</SubmitButton></div>
      </ActionForm>
    </div>
  );
}
