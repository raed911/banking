"use client";

import { useState } from "react";
import { money, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import TxList from "../TxList";
import { Btn, DemoNote, Header, Panel } from "../ui";

const filters = [
  { id: "all", label: "All" },
  { id: "in", label: "Money in" },
  { id: "out", label: "Money out" },
];

export default function Activity() {
  const s = useStore();
  const [f, setF] = useState("all");
  const txs = s.txs.filter((t) => (f === "all" ? true : f === "in" ? t.amount > 0 : t.amount < 0));
  const inflow = s.txs.filter((t) => t.amount > 0).reduce((a, t) => a + t.amount, 0);
  const outflow = s.txs.filter((t) => t.amount < 0).reduce((a, t) => a - t.amount, 0);
  return (
    <>
      <Header title="Activity" />
      <div className="space-y-4 px-5">
        <div className="grid grid-cols-2 gap-3">
          <Panel><p className="text-[14px] text-mist">Money in</p><p className="font-display text-2xl font-extrabold text-teal tabular-nums">{money(inflow)}</p></Panel>
          <Panel><p className="text-[14px] text-mist">Money out</p><p className="font-display text-2xl font-extrabold tabular-nums">{money(outflow)}</p></Panel>
        </div>
        <div className="flex gap-2">
          {filters.map((x) => (
            <button key={x.id} onClick={() => setF(x.id)} className={cn("h-11 rounded-full px-4 text-[14px] font-medium", f === x.id ? "bg-sun text-navy" : "bg-navy-2 text-mist")}>{x.label}</button>
          ))}
        </div>
        <Panel><TxList txs={txs} /></Panel>
        <Btn variant="ghost" onClick={s.reset}>Reset demo data</Btn>
        <DemoNote />
      </div>
    </>
  );
}
