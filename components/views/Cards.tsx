"use client";

import { useState } from "react";
import { Eye, EyeOff, Globe, Package, Smartphone, Snowflake, Wallet } from "lucide-react";
import { money, useStore } from "@/lib/store";
import BankCard from "../BankCard";
import { Btn, DemoNote, Header, Panel, Sheet } from "../ui";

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
          <h2 className="font-display text-lg font-bold">Pay with your phone</h2>
          <button onClick={() => setSheet("apple")} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-black font-semibold">
            <Wallet className="size-5" /> Add to Apple Wallet
          </button>
          <button onClick={() => setSheet("google")} className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-white font-semibold text-navy">
            <Smartphone className="size-5" /> Add to Google Wallet
          </button>
        </Panel>

        <Panel>
          <div className="flex justify-between text-[15px]">
            <span className="text-mist">Monthly spending</span>
            <span className="tabular-nums">{money(spent)} / {money(s.limit)}</span>
          </div>
          <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-navy-3">
            <div className="h-full rounded-full bg-teal" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-4 flex items-center gap-3 text-[15px]">
            <Globe className="size-5 text-teal" /> <span className="flex-1">Online payments</span> <span className="text-teal">On</span>
          </div>
        </Panel>

        <button onClick={() => setSheet("physical")} className="flex w-full items-center gap-4 rounded-3xl bg-navy-2 p-5 text-left hover:bg-navy-3">
          <span className="grid size-12 place-items-center rounded-2xl bg-sun text-navy"><Package className="size-6" /></span>
          <span className="flex-1"><b className="block font-display text-lg">Order a physical card</b><span className="text-[14px] text-mist">Pay in shops and withdraw cash</span></span>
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
