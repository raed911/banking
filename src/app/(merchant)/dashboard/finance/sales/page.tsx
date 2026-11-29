import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/ui/page-header";
import { requireOwner } from "@/lib/auth/owner";
import { createClient } from "@/lib/supabase/server";
import { FinanceTabs } from "../finance-tabs";
import { SalesBoard } from "./sales-board";

export default async function SalesPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { merchantId } = await requireOwner();
  const t = await getTranslations("fin");
  const view = (await searchParams).view === "products" ? "products" : "sales";
  const supabase = await createClient();
  const [{ data: products }, { data: sales }] = await Promise.all([
    supabase.from("products").select("id, name, reference, buy_price_millimes, sell_price_millimes, stock_qty, low_stock_threshold, active").eq("merchant_id", merchantId).order("active", { ascending: false }).order("name"),
    supabase.from("sales").select("id, number, sold_on, customer_name, total_millimes, method, status, invoice_number, sale_items(name, qty)").eq("merchant_id", merchantId).order("created_at", { ascending: false }).limit(100),
  ]);
  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("sales.subtitle")} />
      <FinanceTabs active="sales" />
      <SalesBoard view={view} products={products ?? []} sales={(sales ?? []).map((s) => ({ ...s, items: s.sale_items }))} />
    </div>
  );
}
