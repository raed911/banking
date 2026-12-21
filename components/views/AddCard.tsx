"use client";

import { useState } from "react";
import { CreditCard, Lock } from "lucide-react";
import { money, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Btn, DemoNote, Header, Panel } from "../ui";

const FEE = 0.025;
const saved = [
  { id: "v", label: "Visa •• 4821" },
  { id: "m", label: "Mastercard •• 1190" },
];
const quick = [50, 100, 250, 500];

export default function AddCard() {
  const s = useStore();
  const [amt, setAmt] = useState("100");
  const [card, setCard] = useState("v");
  const [done, setDone] = useState("");
  const n = parseFloat(amt) || 0;
  const fee = +(n * FEE).toFixed(2);

  const pay = () => {
    if (!(n > 0)) return;
    const label = saved.find((c) => c.id === card)!.label;
    s.addMoney(n, "Card top-up", "card-topup", label, fee);
    setDone(`${money(n - fee)} added from ${label}.`);
  };

  return (
    <>
      <Header title="Top up with a card" back="add" />
      <div className="space-y-4 px-5">
        <Panel className="space-y-3">
          <label className="block">
            <span className="text-[14px] text-mist">Amount (USD)</span>
            <input id="card-amount" inputMode="decimal" value={amt} onChange={(e) => { setAmt(e.target.value); setDone(""); }} className="mt-1 h-14 w-full rounded-2xl bg-navy-3 px-4 font-display text-xl font-extrabold" />
          </label>
          <div className="grid grid-cols-4 gap-2">
            {quick.map((q) => (
              <button key={q} onClick={() => setAmt(String(q))} className="h-11 rounded-full bg-navy-3 text-[14px] font-medium">${q}</button>
            ))}
          </div>
        </Panel>

        <Panel className="space-y-2">
          <h2 className="mb-1 font-display text-base font-bold">Pay with</h2>
          {saved.map((c) => (
            <button key={c.id} onClick={() => setCard(c.id)} className={cn("flex h-14 w-full items-center gap-3 rounded-2xl px-4", card === c.id ? "bg-sun text-navy" : "bg-navy-3")}>
              <CreditCard className="size-5" /> {c.label}
            </button>
          ))}
          <p className="flex items-center gap-2 pt-1 text-[13px] text-mist">
            <Lock className="size-4" /> New cards will be added on the payment partner&apos;s secure page.
          </p>
        </Panel>

        <Panel className="space-y-1 text-[15px]">
          <Row k="You pay" v={money(n)} />
          <Row k="Fee (2.5%)" v={money(fee)} />
          <Row k="You get" v={money(Math.max(0, n - fee))} strong />
        </Panel>

        <Btn onClick={pay} disabled={!(n > 0)}>Top up {money(n)}</Btn>
        {done && <p className="text-center text-teal">{done}</p>}
        <DemoNote />
      </div>
    </>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between", strong && "pt-2 font-display text-base font-bold")}>
      <span className={strong ? "" : "text-mist"}>{k}</span>
      <span className="tabular-nums">{v}</span>
    </div>
  );
}
