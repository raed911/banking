"use client";

import { ArrowRight, Bitcoin, CreditCard } from "lucide-react";
import { DemoNote, Header } from "../ui";

const ways = [
  { href: "add-crypto", icon: Bitcoin, title: "Crypto deposit", text: "USDT, USDC, BTC, ETH · arrives in minutes", fee: "Free" },
  { href: "add-card", icon: CreditCard, title: "Debit or credit card", text: "Visa or Mastercard · instant", fee: "2.5% fee" },
];

export default function AddMoney() {
  return (
    <>
      <Header title="Add money" />
      <div className="space-y-3 px-5">
        {ways.map((w) => (
          <a key={w.href} href={`#${w.href}`} className="flex items-center gap-4 rounded-3xl bg-navy-2 p-5 hover:bg-navy-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-sun text-navy">
              <w.icon className="size-6" />
            </span>
            <span className="flex-1">
              <b className="block font-display text-lg">{w.title}</b>
              <span className="text-[14px] text-mist">{w.text}</span>
            </span>
            <span className="text-[13px] text-teal">{w.fee}</span>
            <ArrowRight className="size-5 text-mist" />
          </a>
        ))}
        <div className="pt-3"><DemoNote /></div>
      </div>
    </>
  );
}
