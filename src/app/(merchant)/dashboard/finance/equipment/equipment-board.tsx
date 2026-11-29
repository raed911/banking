"use client";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Armchair, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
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
import { deleteEquipment, saveEquipment } from "@/features/finance/actions";
import { cn } from "@/lib/utils";

type Item = { id: string; name: string; purchase_price_millimes: number; purchased_on: string | null; supplier: string | null; serial_number: string | null; warranty_until: string | null; status: string; notes: string | null; expense_entry_id: string | null };
const TONE = { in_use: "success", repair: "warning", retired: "neutral" } as const;
const sel = "h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm";

export function EquipmentBoard({ items, today }: { items: Item[]; today: string }) {
  const t = useTranslations("fin.equipment");
  const format = useFormatter();
  const money = (m: number) => format.number(m / 1000, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const date = (d: string) => format.dateTime(new Date(`${d}T12:00:00Z`), { timeZone: "UTC", dateStyle: "medium" });
  const [dlg, setDlg] = useState<{ item?: Item } | null>(null);
  const [busy, start] = useTransition();
  const value = items.filter((i) => i.status !== "retired").reduce((s, i) => s + i.purchase_price_millimes, 0);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-fg-muted">{t("total", { count: items.filter((i) => i.status !== "retired").length, value: money(value) })}</p>
        <Button onClick={() => setDlg({})}><Plus />{t("add")}</Button>
      </div>
      {items.length === 0 ? <EmptyState icon={<Armchair />} title={t("emptyTitle")} description={t("emptyDesc")} /> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="equipment-list">
          {items.map((i) => {
            const warranty = i.warranty_until && i.warranty_until >= today;
            return (
              <Card key={i.id} className={cn(i.status === "retired" && "opacity-60")}>
                <CardContent className="space-y-2 pt-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><div className="font-semibold">{i.name}</div><Badge tone={TONE[i.status as "in_use"]} dot>{t(`status.${i.status as "in_use"}`)}</Badge></div>
                    <div className="flex">
                      <Button size="icon" variant="ghost" onClick={() => setDlg({ item: i })} aria-label={t("edit")}><Pencil /></Button>
                      <Button size="icon" variant="ghost" disabled={busy} onClick={() => { if (confirm(t("deleteConfirm"))) start(() => deleteEquipment(i.id)); }} aria-label={t("delete")}><Trash2 /></Button>
                    </div>
                  </div>
                  <div className="font-display text-2xl tabular">{money(i.purchase_price_millimes)} <span className="text-sm text-fg-muted">TND</span></div>
                  <div className="space-y-0.5 text-xs text-fg-muted">
                    {i.purchased_on && <div>{t("boughtOn", { date: date(i.purchased_on) })}{i.supplier ? ` · ${i.supplier}` : ""}</div>}
                    {i.serial_number && <div className="font-mono" dir="ltr">{i.serial_number}</div>}
                    {i.warranty_until && <div className={cn("flex items-center gap-1", warranty ? "text-success-700" : "")}><ShieldCheck className="size-3.5" />{warranty ? t("warrantyUntil", { date: date(i.warranty_until) }) : t("warrantyEnded")}</div>}
                    {i.expense_entry_id && <div>{t("booked")}</div>}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
      <Dialog open={dlg !== null} onOpenChange={(o) => !o && setDlg(null)}>
        {dlg && <DialogContent title={dlg.item ? dlg.item.name : t("add")}><EquipmentForm item={dlg.item} today={today} onDone={() => setDlg(null)} /></DialogContent>}
      </Dialog>
    </div>
  );
}

function EquipmentForm({ item, today, onDone }: { item?: Item; today: string; onDone: () => void }) {
  const t = useTranslations("fin.equipment");
  const [state, action] = useActionState(saveEquipment.bind(null, item?.id ?? null), null);
  useEffect(() => { if (state?.ok) { toast.success(t("saved")); onDone(); } }, [state, onDone, t]);
  return (
    <ActionForm action={action} className="space-y-4">
      <FormAlert>{state?.error ? t("errors.validation") : null}</FormAlert>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("form.name")} htmlFor="eq-name"><Input id="eq-name" name="name" required maxLength={120} defaultValue={item?.name} placeholder={t("form.namePlaceholder")} autoFocus /></Field>
        <Field label={t("form.price")} htmlFor="eq-price"><Input id="eq-price" name="price" inputMode="decimal" defaultValue={item ? String(item.purchase_price_millimes / 1000) : ""} dir="ltr" /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("form.date")} htmlFor="eq-date"><Input id="eq-date" name="purchased_on" type="date" defaultValue={item?.purchased_on ?? today} /></Field>
        <Field label={t("form.status")} htmlFor="eq-status"><select id="eq-status" name="status" defaultValue={item?.status ?? "in_use"} className={sel}>{(["in_use", "repair", "retired"] as const).map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}</select></Field>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t("form.supplier")} htmlFor="eq-sup"><Input id="eq-sup" name="supplier" maxLength={120} defaultValue={item?.supplier ?? ""} /></Field>
        <Field label={t("form.serial")} htmlFor="eq-serial"><Input id="eq-serial" name="serial_number" maxLength={80} defaultValue={item?.serial_number ?? ""} dir="ltr" /></Field>
        <Field label={t("form.warranty")} htmlFor="eq-war"><Input id="eq-war" name="warranty_until" type="date" defaultValue={item?.warranty_until ?? ""} /></Field>
      </div>
      <Field label={t("form.notes")} htmlFor="eq-notes"><Textarea id="eq-notes" name="notes" maxLength={500} defaultValue={item?.notes ?? ""} /></Field>
      {!item && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="book" defaultChecked className="size-4 accent-ink-900" />{t("form.book")}</label>}
      <div className="flex justify-end"><SubmitButton>{t("form.save")}</SubmitButton></div>
    </ActionForm>
  );
}
