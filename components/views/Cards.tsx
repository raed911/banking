"use client";

import { useState } from "react";
import { Eye, EyeOff, Globe, Package, Smartphone, Snowflake, Wallet } from "lucide-react";
import { money, useStore } from "@/lib/store";
import BankCard from "../BankCard";
import { Btn, DemoNote, Header, Orb, Panel, Sheet } from "../ui";

export default function Cards() {
  const s = useStore();
  const [show, setShow] = useState(false);
  const [sheet, setSheet] = useState<"" | "apple" | "google" | "physical">("");
  const spent = s.txs.filter((t) => t.kind === "purchase").reduce((a, t) => a - t.amount, 0);
  const pct = Math.min(100, (spent / s.limit) * 100);

  const sheets = {
    apple: { title: "Add to Apple Wallet", text: "Once Bank App is connected to its card-issuing partner, this button adds your card to Apple Wallet in one tap so you can pay with your iPhone and Apple Watch." },
    google: { title: "Add to Google Wallet", text: "Once Bank App is connected to its card-issuing partner, this button adds your card to Google Wallet so you can pay with your Android phone." },
    physical: { title: "Order a physical card", text: "A Visa card delivered to your address. Pricing and delivery times depend on the card partner." },
  };

  return (
    <>
      <Header title="My card" />
      <div className="space-y-4 px-5">
        <BankCard show={show && !s.cardFrozen} frozen={s.cardFrozen} />
        <p className="text-center text-[13px] text-mist">Virtual Visa · works online worldwide · sample card details</p>

        <div className="grid grid-cols-2 gap-3">
          <Btn variant="ghost" onClick={() => setShow(!show)} disabled={s.cardFrozen}>
            {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />} {show ? "Hide" : "Show"} details
          </Btn>
          <Btn variant={s.cardFrozen ? "sun" : "ghost"} onClick={() => s.set({ cardFrozen: !s.cardFrozen })}>
            <Snowflake className="size-5" /> {s.cardFrozen ? "Unfreeze" : "Freeze"}
          </Btn>
        </div>

        <Panel className="space-y-3">
          <h2 className="font-display text-base font-bold">Pay with your phone</h2>
          <button onClick={() => setSheet("apple")} className="press flex h-14 w-full items-center justify-center gap-2 rounded-full border border-white/15 bg-black font-semibold">
            <Wallet className="size-5" /> Add to Apple Wallet
          </button>
          <button onClick={() => setSheet("google")} className="press flex h-14 w-full items-center justify-center gap-2 rounded-full bg-white font-semibold text-navy">
            <Smartphone className="size-5" /> Add to Google Wallet
          </button>
        </Panel>

        <Panel>
          <div className="flex justify-between text-[15px]">
            <span className="text-mist">Monthly spending</span>
            <span className="tabular-nums">{money(spent)} / {money(s.limit)}</span>
          </div>
          <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-navy-3">
            <div className="h-full rounded-full bg-[linear-gradient(90deg,#2de2ff,#c4ff4d)] shadow-[0_0_12px_#2de2ff]" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-4 flex items-center gap-3 text-[15px]">
            <Globe className="size-5 text-teal" /> <span className="flex-1">Online payments</span> <span className="text-teal">On</span>
          </div>
        </Panel>

        <button onClick={() => setSheet("physical")} className="glass press flex w-full items-center gap-4 rounded-[28px] p-5 text-left">
          <Orb className="shrink-0"><Package className="size-6" /></Orb>
          <span className="flex-1"><b className="block font-display text-base">Order a physical card</b><span className="text-[14px] text-mist">Pay in shops and withdraw cash</span></span>
        </button>
        <DemoNote />
      </div>

      <Sheet open={!!sheet} onClose={() => setSheet("")} title={sheet ? sheets[sheet].title : ""}>
        <p className="mb-5 text-mist">{sheet && sheets[sheet].text}</p>
        <p className="mb-5 text-[13px] text-sun">Not available yet in the demo.</p>
        <Btn onClick={() => setSheet("")}>Got it</Btn>
      </Sheet>
    </>
  );
}
