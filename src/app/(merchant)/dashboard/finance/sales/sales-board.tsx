"use client";
import Link from "next/link";
import { useActionState, useEffect, useMemo, useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Ban, Boxes, FileText, Minus, PackagePlus, Pencil, Plus, ShoppingBag, SlidersHorizontal, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { ActionForm } from "@/components/forms/action-form";
import { SubmitButton } from "@/components/forms/submit-button";
import { FormAlert } from "@/components/forms/form-alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/states";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cancelSale, recordSale, restock, saveProduct, setProductActive, setStock } from "@/features/finance/actions";
import { METHODS } from "@/features/finance/constants";
import { cn } from "@/lib/utils";

type Product = { id: string; name: string; reference: string | null; buy_price_millimes: number; sell_price_millimes: number; stock_qty: number; low_stock_threshold: number; active: boolean };
type Sale = { id: string; number: string; sold_on: string; customer_name: string | null; total_millimes: number; method: string; status: string; invoice_number: string | null; items: { name: string; qty: number }[] };
type Dlg = { kind: "sale" } | { kind: "product"; p?: Product } | { kind: "restock" | "adjust"; p: Product } | null;
const sel = "h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm";

export function SalesBoard({ view, products, sales }: { view: "sales" | "products"; products: Product[]; sales: Sale[] }) {
  const t = useTranslations("fin.sales");
  const format = useFormatter();
  const money = (m: number) => format.number(m / 1000, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const [dlg, setDlg] = useState<Dlg>(null);
  const [busy, start] = useTransition();
  const low = products.filter((p) => p.active && p.stock_qty <= p.low_stock_threshold);
  const stockValue = products.filter((p) => p.active).reduce((s, p) => s + Math.max(0, p.stock_qty) * p.buy_price_millimes, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-xl bg-surface-muted p-1 text-sm" role="tablist">
          {(["sales", "products"] as const).map((v) => <Link key={v} href={v === "sales" ? "?" : "?view=products"} role="tab" aria-selected={view === v} className={cn("rounded-lg px-3 py-1.5 font-medium", view === v ? "bg-surface shadow-sm" : "text-fg-muted")}>{t(`view.${v}`)}</Link>)}
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setDlg({ kind: "product" })}><PackagePlus />{t("addProduct")}</Button>
          <Button onClick={() => setDlg({ kind: "sale" })} disabled={!products.some((p) => p.active)}><ShoppingBag />{t("newSale")}</Button>
        </div>
      </div>

      {low.length > 0 && (
        <div className="flex items-start gap-3 rounded-2xl bg-warning-50 p-4 text-sm text-warning-700" data-testid="low-stock">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" /><p><span className="font-semibold">{t("lowStock")}</span> {low.map((p) => `${p.name} (${p.stock_qty})`).join(", ")}</p>
        </div>
      )}

      {view === "sales" ? (
        sales.length === 0 ? <EmptyState icon={<ShoppingBag />} title={t("emptySales")} description={products.length ? t("emptySalesDesc") : t("emptyProductsFirst")} /> : (
          <Card className="overflow-hidden"><ul className="divide-y divide-border" data-testid="sales-list">{sales.map((s) => (
            <li key={s.id} className={cn("flex flex-wrap items-center gap-3 px-4 py-3", s.status === "canceled" && "opacity-50")}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs font-semibold">{s.number}</span>{s.status === "canceled" && <Badge>{t("canceled")}</Badge>}{s.invoice_number && <Badge tone="success">{s.invoice_number}</Badge>}</div>
                <div className="truncate text-sm">{s.items.map((i) => `${i.qty} × ${i.name}`).join(", ")}</div>
                <div className="text-xs text-fg-muted">{format.dateTime(new Date(`${s.sold_on}T12:00:00Z`), { timeZone: "UTC", dateStyle: "medium" })}{s.customer_name ? ` · ${s.customer_name}` : ""}</div>
              </div>
              <span className="tabular font-semibold">{money(s.total_millimes)} TND</span>
              {s.status !== "canceled" && <>
                <Button asChild size="sm" variant="secondary"><Link href={`/dashboard/finance/sales/${s.id}/invoice`} target="_blank"><FileText />{t("invoice")}</Link></Button>
                <Button size="icon" variant="ghost" disabled={busy} onClick={() => { if (confirm(t("cancelConfirm"))) start(async () => { await cancelSale(s.id); toast.success(t("canceledToast")); }); }} aria-label={t("cancel")}><Ban /></Button>
              </>}
            </li>
          ))}</ul></Card>
        )
      ) : (
        products.length === 0 ? <EmptyState icon={<Boxes />} title={t("emptyProducts")} description={t("emptyProductsDesc")} /> : (
          <>
            <p className="text-sm text-fg-muted">{t("stockValue", { value: money(stockValue) })}</p>
            <Card className="overflow-hidden"><ul className="divide-y divide-border" data-testid="products-list">{products.map((p) => {
              const margin = p.sell_price_millimes - p.buy_price_millimes;
              return (
                <li key={p.id} className={cn("flex flex-wrap items-center gap-3 px-4 py-3", !p.active && "opacity-50")}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2"><span className="font-medium">{p.name}</span>{p.reference && <span className="font-mono text-xs text-fg-subtle">{p.reference}</span>}</div>
                    <div className="text-xs text-fg-muted">{t("prices", { buy: money(p.buy_price_millimes), sell: money(p.sell_price_millimes) })}{p.buy_price_millimes > 0 && ` · ${t("margin", { value: money(margin) })}`}</div>
                  </div>
                  <span className={cn("rounded-lg px-2.5 py-1 text-sm font-semibold tabular", p.stock_qty <= p.low_stock_threshold ? "bg-warning-50 text-warning-700" : "bg-surface-muted")} data-testid="stock">{t("inStock", { count: p.stock_qty })}</span>
                  <div className="flex">
                    <Button size="sm" variant="secondary" onClick={() => setDlg({ kind: "restock", p })}><Plus />{t("restock")}</Button>
                    <Button size="icon" variant="ghost" onClick={() => setDlg({ kind: "adjust", p })} aria-label={t("adjust")}><SlidersHorizontal /></Button>
                    <Button size="icon" variant="ghost" onClick={() => setDlg({ kind: "product", p })} aria-label={t("edit")}><Pencil /></Button>
                  </div>
                </li>
              );
            })}</ul></Card>
          </>
        )
      )}

      <Dialog open={dlg !== null} onOpenChange={(o) => !o && setDlg(null)}>
        {dlg && <DialogContent className={dlg.kind === "sale" ? "sm:max-w-xl" : undefined} title={dlg.kind === "sale" ? t("newSale") : dlg.kind === "product" ? (dlg.p ? dlg.p.name : t("addProduct")) : dlg.kind === "restock" ? t("restockTitle", { name: dlg.p.name }) : t("adjustTitle", { name: dlg.p.name })}>
          {dlg.kind === "sale" && <SaleForm products={products.filter((p) => p.active)} onDone={() => setDlg(null)} />}
          {dlg.kind === "product" && <ProductForm p={dlg.p} onDone={() => setDlg(null)} onToggle={dlg.p ? () => start(async () => { await setProductActive(dlg.p!.id, !dlg.p!.active); setDlg(null); }) : undefined} />}
          {dlg.kind === "restock" && <RestockForm p={dlg.p} onDone={() => setDlg(null)} />}
          {dlg.kind === "adjust" && <AdjustForm p={dlg.p} onDone={() => setDlg(null)} />}
        </DialogContent>}
      </Dialog>
    </div>
  );
}

function SaleForm({ products, onDone }: { products: Product[]; onDone: () => void }) {
  const t = useTranslations("fin.sales");
  const tm = useTranslations("fin.method");
  const format = useFormatter();
  const [lines, setLines] = useState<Record<string, { qty: number; price: string }>>({});
  const [method, setMethod] = useState("cash");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  const total = useMemo(() => Object.values(lines).reduce((s, l) => s + l.qty * (Number(l.price.replace(",", ".")) || 0), 0), [lines]);
  const set = (p: Product, qty: number) => setLines((ls) => {
    const next = { ...ls };
    if (qty <= 0) delete next[p.id]; else next[p.id] = { qty: Math.min(qty, Math.max(p.stock_qty, 0)), price: ls[p.id]?.price ?? String(p.sell_price_millimes / 1000) };
    return next;
  });
  function submit() {
    const items = Object.entries(lines).map(([productId, l]) => ({ productId, qty: l.qty, price: Number(l.price.replace(",", ".")) || 0 }));
    if (!items.length) return;
    start(async () => {
      const r = await recordSale({ items, method, phone: phone || undefined, customerName: name || undefined });
      if (r.ok) { toast.success(t("saleToast", { number: r.number })); onDone(); }
      else toast.error(r.error === "insufficient_stock" ? t("errors.insufficient_stock", { product: r.product ?? "", stock: r.stock ?? 0 }) : t.has(`errors.${r.error}`) ? t(`errors.${r.error}` as "errors.generic") : t("errors.generic"));
    });
  }
  return (
    <div className="space-y-4">
      <ul className="max-h-72 space-y-1.5 overflow-y-auto">{products.map((p) => {
        const l = lines[p.id];
        return (
          <li key={p.id} className={cn("flex items-center gap-2 rounded-xl border p-2.5", l ? "border-lime-500 bg-lime-50" : "border-border")}>
            <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{p.name}</div><div className="text-xs text-fg-muted">{t("inStock", { count: p.stock_qty })}</div></div>
            {l && <Input aria-label={t("unitPrice", { name: p.name })} value={l.price} onChange={(e) => setLines((ls) => ({ ...ls, [p.id]: { ...l, price: e.target.value.replace(/[^\d.,]/g, "") } }))} className="h-9 w-20 text-end" dir="ltr" inputMode="decimal" />}
            <div className="flex items-center gap-1" dir="ltr">
              <Button type="button" size="icon" variant="ghost" disabled={!l} onClick={() => set(p, (l?.qty ?? 0) - 1)} aria-label={t("less", { name: p.name })}><Minus /></Button>
              <span className="w-6 text-center tabular font-semibold">{l?.qty ?? 0}</span>
              <Button type="button" size="icon" variant="secondary" disabled={p.stock_qty <= (l?.qty ?? 0)} onClick={() => set(p, (l?.qty ?? 0) + 1)} aria-label={t("more", { name: p.name })}><Plus /></Button>
            </div>
          </li>
        );
      })}</ul>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("customerPhone")} htmlFor="sale-phone" hint={t("customerPhoneHint")}><Input id="sale-phone" value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" dir="ltr" /></Field>
        <Field label={t("customerName")} htmlFor="sale-name"><Input id="sale-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} /></Field>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl bg-ink-900 p-4 text-white">
        <Field label={<span className="text-ink-300">{t("method")}</span>} htmlFor="sale-method" className="w-40"><select id="sale-method" value={method} onChange={(e) => setMethod(e.target.value)} className={cn(sel, "text-fg")}>{METHODS.map((m) => <option key={m} value={m}>{tm(m)}</option>)}</select></Field>
        <div className="text-end"><div className="text-xs text-ink-300">{t("total")}</div><div className="font-display text-3xl tabular" data-testid="sale-total">{format.number(total, { minimumFractionDigits: 3, maximumFractionDigits: 3 })} <span className="text-sm">TND</span></div></div>
      </div>
      <div className="flex justify-end"><Button size="lg" loading={pending} disabled={!Object.keys(lines).length} onClick={submit}><ShoppingBag />{t("confirmSale")}</Button></div>
    </div>
  );
}

function useDone(state: { ok?: boolean } | null, msg: string, onDone: () => void) {
  useEffect(() => { if (state?.ok) { toast.success(msg); onDone(); } }, [state, msg, onDone]);
}

function ProductForm({ p, onDone, onToggle }: { p?: Product; onDone: () => void; onToggle?: () => void }) {
  const t = useTranslations("fin.sales");
  const [state, action] = useActionState(saveProduct.bind(null, p?.id ?? null), null);
  useDone(state, t("saved"), onDone);
  return (
    <ActionForm action={action} className="space-y-4">
      <FormAlert>{state?.error ? t("errors.validation") : null}</FormAlert>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t("form.name")} htmlFor="pr-name" className="col-span-2"><Input id="pr-name" name="name" required maxLength={120} defaultValue={p?.name} autoFocus /></Field>
        <Field label={t("form.reference")} htmlFor="pr-ref"><Input id="pr-ref" name="reference" maxLength={60} defaultValue={p?.reference ?? ""} /></Field>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t("form.buy")} htmlFor="pr-buy"><Input id="pr-buy" name="buy" inputMode="decimal" defaultValue={p ? String(p.buy_price_millimes / 1000) : ""} dir="ltr" /></Field>
        <Field label={t("form.sell")} htmlFor="pr-sell"><Input id="pr-sell" name="sell" inputMode="decimal" required defaultValue={p ? String(p.sell_price_millimes / 1000) : ""} dir="ltr" /></Field>
        <Field label={t("form.low")} htmlFor="pr-low" hint={t("form.lowHint")}><Input id="pr-low" name="low" type="number" min={0} defaultValue={p?.low_stock_threshold ?? 3} /></Field>
      </div>
      {!p && <Field label={t("form.initial")} htmlFor="pr-initial" hint={t("form.initialHint")}><Input id="pr-initial" name="initial" type="number" min={0} defaultValue={0} /></Field>}
      <div className="flex justify-between gap-2">
        {onToggle ? <Button type="button" variant="ghost" onClick={onToggle}>{p?.active ? t("archive") : t("unarchive")}</Button> : <span />}
        <SubmitButton>{t("form.save")}</SubmitButton>
      </div>
    </ActionForm>
  );
}

function RestockForm({ p, onDone }: { p: Product; onDone: () => void }) {
  const t = useTranslations("fin.sales");
  const tm = useTranslations("fin.method");
  const [state, action] = useActionState(restock.bind(null, p.id), null);
  const [unpaid, setUnpaid] = useState(false);
  useDone(state, t("restockToast"), onDone);
  return (
    <ActionForm action={action} className="space-y-4">
      <FormAlert>{state?.error ? t("errors.validation") : null}</FormAlert>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t("form.qty")} htmlFor="rs-qty"><Input id="rs-qty" name="qty" type="number" min={1} required autoFocus /></Field>
        <Field label={t("form.unitCost")} htmlFor="rs-cost"><Input id="rs-cost" name="cost" inputMode="decimal" required defaultValue={String(p.buy_price_millimes / 1000)} dir="ltr" /></Field>
        <Field label={t("form.method")} htmlFor="rs-method"><select id="rs-method" name="method" defaultValue="cash" className={sel}>{METHODS.map((m) => <option key={m} value={m}>{tm(m)}</option>)}</select></Field>
      </div>
      <Field label={t("form.supplier")} htmlFor="rs-sup"><Input id="rs-sup" name="supplier" maxLength={120} /></Field>
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border p-3">
        <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="unpaid" checked={unpaid} onChange={(e) => setUnpaid(e.target.checked)} className="size-4 accent-ink-900" />{t("form.unpaid")}</label>
        {unpaid && <Field label={t("form.due")} htmlFor="rs-due" className="flex-1"><Input id="rs-due" name="due_on" type="date" /></Field>}
      </div>
      <p className="text-xs text-fg-muted">{t("restockHint")}</p>
      <div className="flex justify-end"><SubmitButton><Plus />{t("restock")}</SubmitButton></div>
    </ActionForm>
  );
}

function AdjustForm({ p, onDone }: { p: Product; onDone: () => void }) {
  const t = useTranslations("fin.sales");
  const [state, action] = useActionState(setStock.bind(null, p.id), null);
  useDone(state, t("saved"), onDone);
  return (
    <ActionForm action={action} className="space-y-4">
      <FormAlert>{state?.error ? t("errors.validation") : null}</FormAlert>
      <p className="text-sm text-fg-muted">{t("adjustHint")}</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("form.realQty")} htmlFor="ad-qty"><Input id="ad-qty" name="qty" type="number" min={0} required defaultValue={p.stock_qty} autoFocus /></Field>
        <Field label={t("form.reason")} htmlFor="ad-note"><Input id="ad-note" name="note" maxLength={200} placeholder={t("form.reasonPlaceholder")} /></Field>
      </div>
      <div className="flex justify-end"><SubmitButton>{t("form.save")}</SubmitButton></div>
    </ActionForm>
  );
}
