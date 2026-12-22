"use client";

import { ArrowDownLeft, ArrowLeftRight, Bitcoin, CreditCard, ShoppingBag, Percent } from "lucide-react";
import { money, type Tx } from "@/lib/store";
import { cn } from "@/lib/utils";

const icons = { crypto: Bitcoin, "card-topup": CreditCard, purchase: ShoppingBag, fee: Percent, p2p: ArrowLeftRight };

const when = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export default function TxList({ txs }: { txs: Tx[] }) {
  if (!txs.length) return <p className="py-6 text-center text-mist">No activity yet.</p>;
  return (
    <ul className="divide-y divide-white/5">
      {txs.map((t) => {
        const I = icons[t.kind];
        const inflow = t.amount > 0;
        return (
          <li key={t.id} className="flex items-center gap-3 py-3">
            <span className={cn("grid size-11 shrink-0 place-items-center rounded-full", inflow ? "bg-teal/15 text-teal" : "bg-white/5 text-mist")}>
              {inflow && t.kind !== "crypto" && t.kind !== "p2p" ? <ArrowDownLeft className="size-5" /> : <I className="size-5" />}
            </span>
            <div className="flex-1">
              <p className="font-medium">{t.title}</p>
              <p className="text-[13px] text-mist" suppressHydrationWarning>{when(t.date)}{t.note ? ` · ${t.note}` : ""}</p>
            </div>
            <span className={cn("font-display font-bold tabular-nums", inflow ? "text-teal" : "text-white")}>
              {inflow ? "+" : "−"}{money(Math.abs(t.amount))}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
