import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { PrintButton } from "@/components/ui/print-button";
import { requireMerchant } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Facture VAYRO" };

/** Printable VAYRO subscription invoice for the merchant (linked from the invoice email). */
export default async function SubscriptionInvoice({ params }: { params: Promise<{ id: string }> }) {
  const { merchantId } = await requireMerchant("billing.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = await getTranslations("billing.invoiceDoc");
  const tb = await getTranslations("billing");
  const format = await getFormatter();
  const supabase = await createClient();
  const [{ data: inv }, { data: m }, { data: pays }] = await Promise.all([
    supabase.from("invoices").select("number, status, issued_at, paid_at, period_start, period_end, subtotal_millimes, tax_millimes, total_millimes, line_items").eq("id", id).eq("merchant_id", merchantId).maybeSingle(),
    supabase.from("merchants").select("name, legal_name, tax_id, address, city, phone, email").eq("id", merchantId).single(),
    supabase.from("payments").select("amount_millimes, method, reference, received_at").eq("invoice_id", id).order("received_at"),
  ]);
  if (!inv || !m) notFound();
  const money = (v: number) => `${format.number(v / 1000, { minimumFractionDigits: 3, maximumFractionDigits: 3 })} TND`;
  const date = (iso: string | null) => (iso ? format.dateTime(new Date(iso), { dateStyle: "medium" }) : "—");
  const lines = (inv.line_items as { kind?: string; period?: string; interval_months?: number; quantity?: number; unit_amount_millimes?: number }[]) ?? [];
  return (
    <main className="mx-auto max-w-3xl bg-white p-6 text-ink-900 print:p-0 sm:p-10">
      <div className="mb-6 flex justify-end print:hidden"><PrintButton label={t("print")} /></div>
      <header className="flex flex-wrap items-start justify-between gap-6 border-b border-ink-100 pb-6">
        <div><div className="font-display text-3xl tracking-wide">VAYRO</div><div className="mt-1 text-sm text-ink-500">vayrocard.company</div></div>
        <div className="text-end">
          <div className="text-xs uppercase tracking-[0.14em] text-ink-500">{t("invoice")}</div>
          <div className="font-mono text-lg font-semibold">{inv.number}</div>
          <div className="text-sm text-ink-500">{t("issued", { date: date(inv.issued_at) })}</div>
          <div className="mt-1 text-sm font-semibold">{tb(`invoiceStatus.${inv.status}` as "invoiceStatus.paid")}</div>
        </div>
      </header>
      <section className="grid gap-1 py-6 text-sm">
        <div className="text-xs uppercase tracking-[0.14em] text-ink-500">{t("billedTo")}</div>
        <div className="font-semibold">{m.legal_name || m.name}</div>
        {m.tax_id && <div>{t("taxId")} : {m.tax_id}</div>}
        {(m.address || m.city) && <div>{[m.address, m.city].filter(Boolean).join(", ")}</div>}
        {m.email && <div>{m.email}</div>}
      </section>
      <table className="w-full text-sm">
        <thead><tr className="border-b border-ink-100 text-start text-xs uppercase tracking-[0.1em] text-ink-500"><th className="py-2 text-start">{t("item")}</th><th className="py-2 text-end">{t("qty")}</th><th className="py-2 text-end">{t("amount")}</th></tr></thead>
        <tbody>
          {(lines.length ? lines : [{}]).map((li, i) => (
            <tr key={i} className="border-b border-ink-50">
              <td className="py-3">{li.kind === "assistant" ? t("assistant", { months: li.interval_months ?? 1 }) : t("subscription", { months: li.interval_months ?? 1 })}{inv.period_start && inv.period_end && <div className="text-xs text-ink-500">{date(inv.period_start)} → {date(inv.period_end)}</div>}</td>
              <td className="py-3 text-end">{li.quantity ?? 1}</td>
              <td className="py-3 text-end tabular">{money(li.unit_amount_millimes && li.quantity ? li.unit_amount_millimes * li.quantity : inv.subtotal_millimes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ms-auto mt-4 w-full max-w-xs space-y-1 text-sm">
        <div className="flex justify-between"><span>{t("subtotal")}</span><span className="tabular">{money(inv.subtotal_millimes)}</span></div>
        {inv.tax_millimes > 0 && <div className="flex justify-between"><span>{t("tax")}</span><span className="tabular">{money(inv.tax_millimes)}</span></div>}
        <div className="flex justify-between border-t border-ink-100 pt-2 text-base font-semibold"><span>{t("total")}</span><span className="tabular">{money(inv.total_millimes)}</span></div>
      </div>
      {!!pays?.length && (
        <section className="mt-8 text-sm">
          <div className="text-xs uppercase tracking-[0.14em] text-ink-500">{t("payments")}</div>
          {pays.map((p, i) => <div key={i} className="mt-1">{date(p.received_at)} · {money(p.amount_millimes)}{p.reference ? ` · ${p.reference}` : ""}</div>)}
        </section>
      )}
    </main>
  );
}
