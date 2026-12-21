"use client";

import { ArrowLeftRight, ArrowRight, Bitcoin, CreditCard, Plus, ShieldCheck } from "lucide-react";
import { money, useStore } from "@/lib/store";
import BankCard from "../BankCard";
import TxList from "../TxList";
import { DemoNote, Panel } from "../ui";

export default function Home() {
  const s = useStore();
  const actions = [
    { href: "add-crypto", label: "Crypto", icon: Bitcoin },
    { href: "add-card", label: "Top up", icon: Plus },
    { href: "p2p", label: "P2P", icon: ArrowLeftRight },
    { href: "cards", label: "Card", icon: CreditCard },
  ];
  return (
    <div className="space-y-5 px-5 pt-6">
      <div className="flex items-center justify-between">
        <span className="font-display text-xl font-extrabold">Bank App</span>
        <span className="grid size-11 place-items-center rounded-full bg-navy-2 font-display font-bold">DU</span>
      </div>

      <div className="pt-4">
        <p className="text-mist">Total balance</p>
        <p className="font-display text-5xl leading-tight font-extrabold tabular-nums">{money(s.balance)}</p>
        <p className="text-[13px] text-mist">USD · held as USDC</p>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {actions.map((a) => (
          <a key={a.href} href={`#${a.href}`} className="flex flex-col items-center gap-2 rounded-3xl bg-navy-2 py-4 text-[13px] font-medium hover:bg-navy-3">
            <span className="grid size-11 place-items-center rounded-full bg-sun text-navy">
              <a.icon className="size-5" />
            </span>
            {a.label}
          </a>
        ))}
      </div>

      {s.kyc !== "verified" && (
        <a href="#verify" className="flex items-center gap-3 rounded-3xl bg-teal/15 p-4 text-teal">
          <ShieldCheck className="size-6 shrink-0" />
          <span className="flex-1 text-[15px]">
            <b className="block text-white">Verify your identity</b>
            Needed to unlock your card and higher limits.
          </span>
          <ArrowRight className="size-5" />
        </a>
      )}

      <a href="#cards" className="block">
        <BankCard frozen={s.cardFrozen} />
      </a>

      <Panel>
        <div className="mb-1 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">Recent activity</h2>
          <a href="#activity" className="text-[14px] text-sun">See all</a>
        </div>
        <TxList txs={s.txs.slice(0, 4)} />
      </Panel>
      <DemoNote>Demo mode with sample data – no real money moves.</DemoNote>
    </div>
  );
}
