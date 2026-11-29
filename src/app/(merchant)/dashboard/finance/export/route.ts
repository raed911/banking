import { NextResponse, type NextRequest } from "next/server";
import { requireOwner } from "@/lib/auth/owner";
import { createClient } from "@/lib/supabase/server";

const LABELS: Record<string, string> = {
  income: "Recette", expense: "Dépense", services: "Prestations", products: "Produits", suppliers: "Fournisseurs", rent: "Loyer", utilities: "Électricité / eau",
  internet: "Internet / téléphone", salaries: "Salaires", equipment: "Matériel", marketing: "Publicité", supplies: "Consommables", other: "Autre",
  cash: "Espèces", card: "Carte", cheque: "Chèque", transfer: "Virement", paid: "Payée", unpaid: "À payer",
};

/** Excel-compatible CSV of the month's entries, for the accountant (owner only). */
export async function GET(req: NextRequest) {
  const { merchantId, membership } = await requireOwner();
  const sp = req.nextUrl.searchParams;
  const isDay = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
  let from: string, to: string, tag: string;
  if (isDay(sp.get("from")) && isDay(sp.get("to")) && sp.get("from")! <= sp.get("to")!) { from = sp.get("from")!; to = sp.get("to")!; tag = from === to ? from : `${from}_${to}`; }
  else {
    const month = /^\d{4}-\d{2}$/.test(sp.get("m") ?? "") ? sp.get("m")! : new Date().toISOString().slice(0, 7);
    const [y, mo] = month.split("-").map(Number) as [number, number];
    from = `${month}-01`; to = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); tag = month;
  }
  const supabase = await createClient();
  const { data } = await supabase.from("finance_entries").select("occurred_on, kind, category, label, amount_millimes, method, status, due_on, note, customer:customers(first_name, last_name)")
    .eq("merchant_id", merchantId).gte("occurred_on", from).lte("occurred_on", to).order("occurred_on");
  const esc = (v: unknown) => { let s = v == null ? "" : String(v); if (/^[=+\-@]/.test(s)) s = `'${s}`; return `"${s.replaceAll('"', '""')}"`; };
  const head = ["Date", "Type", "Catégorie", "Libellé", "Client", "Montant (TND)", "Paiement", "Statut", "Échéance", "Note"];
  const rows = (data ?? []).map((e) => [e.occurred_on, LABELS[e.kind], LABELS[e.category], e.label, e.customer ? `${e.customer.first_name} ${e.customer.last_name ?? ""}`.trim() : "",
    ((e.kind === "expense" ? -1 : 1) * e.amount_millimes / 1000).toFixed(3).replace(".", ","), e.method ? LABELS[e.method] : "", LABELS[e.status], e.due_on ?? "", e.note ?? ""]);
  const csv = "﻿" + [head, ...rows].map((r) => r.map(esc).join(";")).join("\r\n");
  const name = membership.merchant.slug.replace(/[^a-z0-9-]/g, "");
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="vayro-${name}-comptabilite-${tag}.csv"`, "Cache-Control": "no-store" } });
}
