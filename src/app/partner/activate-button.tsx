"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, Zap } from "lucide-react";
import { toast } from "sonner";
import { activateMerchant } from "@/features/partners/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { formatTND } from "@/lib/utils";

type Plan = { id: string; label: string; months: number; reference: number };

export function ActivateButton({ merchant, plans, sharePercent, disabled }: { merchant: { id: string; name: string; locations: number }; plans: Plan[]; sharePercent: number; disabled?: boolean }) {
  const t = useTranslations("partner");
  const [open, setOpen] = useState(false);
  const [planId, setPlanId] = useState(plans[plans.length - 1]?.id ?? "");
  const plan = plans.find((p) => p.id === planId);
  const [count, setCount] = useState(String(Math.max(1, merchant.locations)));
  const n = Math.min(100, Math.max(1, Math.floor(Number(count)) || 1));
  const [price, setPrice] = useState(plan ? String((plan.reference * Math.max(1, merchant.locations)) / 1000) : "");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const sale = Number(price.replace(",", "."));
  const below = !!plan && sale > 0 && sale * 1000 < plan.reference;
  return (
    <>
      <Button size="sm" variant="secondary" disabled={disabled || !plans.length} onClick={() => setOpen(true)}><Zap className="size-4" />{t("activate")}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {open && (
          <DialogContent title={t("dialogTitle", { name: merchant.name })}>
            <div className="space-y-4">
              <Field label={t("plan")} htmlFor="pa-plan">
                <select id="pa-plan" value={planId} onChange={(e) => { setPlanId(e.target.value); const p = plans.find((x) => x.id === e.target.value); if (p) setPrice(String((p.reference * n) / 1000)); }} className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm">
                  {plans.map((p) => <option key={p.id} value={p.id}>{p.label} · {formatTND(p.reference)}</option>)}
                </select>
              </Field>
              <Field label={t("locations")} htmlFor="pa-locations" hint={t("locationsHint")}>
                <Input id="pa-locations" type="number" min={1} max={100} value={count} dir="ltr"
                  onChange={(e) => { setCount(e.target.value); const k = Math.min(100, Math.max(1, Math.floor(Number(e.target.value)) || 1)); if (plan) setPrice(String((plan.reference * k) / 1000)); }} />
              </Field>
              {plan && <p className="text-xs text-fg-muted" data-testid="pa-share">{t("reference", { price: formatTND(plan.reference * n) })}{n > 1 ? ` (${n} × ${formatTND(plan.reference)})` : ""} · {t("share", { share: formatTND(Math.round((plan.reference * n * sharePercent) / 100)) })}</p>}
              <Field label={t("salePrice")} htmlFor="pa-price" hint={t("salePriceHint")}>
                <Input id="pa-price" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.,]/g, ""))} inputMode="decimal" dir="ltr" />
              </Field>
              {below && (
                <>
                  <p className="flex items-center gap-2 rounded-xl bg-warning-50 p-3 text-sm text-warning-700"><AlertTriangle className="size-4 shrink-0" />{t("belowWarning")}</p>
                  <Field label={t("note")} htmlFor="pa-note"><Input id="pa-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></Field>
                </>
              )}
              <Button className="w-full" variant="accent" loading={pending} disabled={!plan || !(sale > 0)} onClick={() => start(async () => {
                const r = await activateMerchant(merchant.id, planId, sale, note, n);
                if (!r.ok) { toast.error(t.has(`errors.${r.error}`) ? t(`errors.${r.error}` as "errors.generic") : t("errors.generic")); return; }
                toast.success(r.pending ? t("requested") : t("activated"));
                setOpen(false);
              })}>{t("confirm")}</Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
