import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { requireOwner } from "@/lib/auth/owner";
import { createClient } from "@/lib/supabase/server";
import { publicAssetUrl } from "@/lib/storage";
import { PrintButton } from "@/components/ui/print-button";

export const metadata = { title: "Facture" };

/** Printable customer invoice for a sale (number assigned on first opening). No tax lines: the accountant handles taxes. */
export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { merchantId } = await requireOwner();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = await getTranslations("fin.invoice");
  const format = await getFormatter();
  const supabase = await createClient();
  const { data: inv } = await supabase.rpc("invoice_sale", { p_sale_id: id });
  if (!(inv as { ok: boolean } | null)?.ok) notFound();
  const [{ data: s }, { data: m }] = await Promise.all([
    supabase.from("sales").select("number, sold_on, customer_name, total_millimes, method, invoice_number, invoiced_at, customer:customers(phone, email), sale_items(name, qty, unit_price_millimes)").eq("id", id).eq("merchant_id", merchantId).single(),
    supabase.from("merchants").select("name, legal_name, tax_id, address, city, phone, email, logo_path").eq("id", merchantId).single(),
  ]);
  if (!s || !m) notFound();
  const money = (v: number) => format.number(v / 1000, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  const logo = publicAssetUrl(m.logo_path);
  return (
    <main className="mx-auto max-w-3xl bg-white p-6 text-ink-900 print:p-0 sm:p-10">
      <div className="mb-6 flex justify-end print:hidden"><PrintButton label={t("print")} /></div>
      <header className="flex flex-wrap items-start justify-between gap-6 border-b border-ink-100 pb-6">
        <div className="flex items-start gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {logo && <img src={logo} alt="" className="size-16 rounded-xl object-cover" />}
          <div className="text-sm leading-relaxed">
            <div className="text-lg font-semibold">{m.legal_name || m.name}</div>
            {m.legal_name && m.legal_name !== m.name && <div>{m.name}</div>}
            {m.address && <div>{m.address}</div>}{m.city && <div>{m.city}</div>}
            {m.phone && <div dir="ltr">{m.phone}</div>}{m.email && <div>{m.email}</div>}
            {m.tax_id && <div>{t("taxId")} : {m.tax_id}</div>}
          </div>
        </div>
        <div className="text-end">
          <div className="text-2xl font-semibold uppercase tracking-wide">{t("title")}</div>
          <div className="mt-1 font-mono text-sm" data-testid="invoice-number">{s.invoice_number}</div>
          <div className="text-sm text-ink-500">{t("date")} : {format.dateTime(new Date(`${s.sold_on}T12:00:00Z`), { timeZone: "UTC", dateStyle: "long" })}</div>
          <div className="text-xs text-ink-400">{t("sale")} {s.number}</div>
        </div>
      </header>
      {(s.customer_name || s.customer) && (
        <section className="mt-6 text-sm"><div className="text-xs uppercase tracking-[0.12em] text-ink-400">{t("billedTo")}</div>
          <div className="mt-1 font-medium">{s.customer_name}</div>{s.customer?.phone && <div dir="ltr">{s.customer.phone}</div>}{s.customer?.email && <div>{s.customer.email}</div>}</section>
      )}
      <table className="mt-8 w-full text-sm">
        <thead><tr className="border-b border-ink-200 text-start text-xs uppercase tracking-[0.08em] text-ink-500"><th className="py-2 text-start">{t("item")}</th><th className="py-2 text-end">{t("qty")}</th><th className="py-2 text-end">{t("unit")}</th><th className="py-2 text-end">{t("amount")}</th></tr></thead>
        <tbody>{s.sale_items.map((i, k) => (
          <tr key={k} className="border-b border-ink-100"><td className="py-2.5">{i.name}</td><td className="py-2.5 text-end tabular">{i.qty}</td><td className="py-2.5 text-end tabular">{money(i.unit_price_millimes)}</td><td className="py-2.5 text-end tabular">{money(i.qty * i.unit_price_millimes)}</td></tr>
        ))}</tbody>
        <tfoot><tr><td colSpan={3} className="pt-4 text-end font-semibold">{t("total")}</td><td className="pt-4 text-end text-lg font-semibold tabular" data-testid="invoice-total">{money(s.total_millimes)} TND</td></tr></tfoot>
      </table>
      <p className="mt-8 text-xs text-ink-500">{t("paidBy", { method: t(`method.${s.method as "cash"}`) })}</p>
      <p className="mt-1 text-xs text-ink-400">{t("footer")}</p>
    </main>
  );
}
