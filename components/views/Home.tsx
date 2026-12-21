"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, ArrowRight, Bitcoin, CreditCard, Plus, ShieldCheck, Sparkles } from "lucide-react";
import { money, useStore } from "@/lib/store";
import BankCard from "../BankCard";
import TxList from "../TxList";
import { DemoNote, Orb, Panel } from "../ui";

// Counts up to the balance whenever it changes
function useCount(target: number) {
  const [v, setV] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 900);
      const e = 1 - (1 - k) ** 3;
      setV(a + (target - a) * e);
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}

const hello = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
};

export default function Home() {
  const s = useStore();
  const shown = useCount(s.balance);
  const [greet, setGreet] = useState("Welcome");
  useEffect(() => setGreet(hello()), []);

  const actions = [
    { href: "add-crypto", label: "Crypto", icon: Bitcoin },
    { href: "add-card", label: "Top up", icon: Plus },
    { href: "p2p", label: "P2P", icon: ArrowLeftRight },
    { href: "cards", label: "Card", icon: CreditCard },
  ];

  return (
    <div className="space-y-6 px-5 pt-7">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[14px] text-mist">{greet}</p>
          <p className="font-display text-base font-bold">Bank App</p>
        </div>
        <span className="grid size-12 place-items-center rounded-full bg-[conic-gradient(#7b5cff,#2de2ff,#c4ff4d,#7b5cff)] p-[2px]">
          <span className="grid size-full place-items-center rounded-full bg-void font-display text-[13px] font-bold">DU</span>
        </span>
      </div>

      {/* Balance with a ringed planet behind it */}
      <div className="relative py-6 text-center">
        <div aria-hidden className="absolute top-1/2 left-1/2 size-44 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle_at_35%_30%,#9d86ff,#4b2bd6_45%,#14093d_80%)] opacity-70 shadow-[0_0_80px_rgb(123_92_255/0.6)]" />
        <div aria-hidden className="absolute top-1/2 left-1/2 h-16 w-80 -translate-x-1/2 -translate-y-1/2 -rotate-12 rounded-[50%] border border-teal/50 shadow-[0_0_20px_rgb(45_226_255/0.4)]" />
        <div className="relative">
          <p className="text-[14px] text-mist">Total balance</p>
          <p className="glow-text font-display text-[44px] leading-tight font-extrabold tabular-nums">{money(shown)}</p>
          <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-sun/15 px-3 py-1 text-[13px] text-sun">
            <Sparkles className="size-3.5" /> USD · held as USDC
          </p>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {actions.map((a, i) => (
          <a key={a.href} href={`#${a.href}`} className="press flex animate-rise flex-col items-center gap-2 text-[13px] font-semibold" style={{ animationDelay: `${80 + i * 60}ms` }}>
            <Orb><a.icon className="size-5" /></Orb>
            {a.label}
          </a>
        ))}
      </div>

      {s.kyc !== "verified" && (
        <a href="#verify" className="glass press flex items-center gap-3 rounded-[24px] border-teal/30 p-4">
          <ShieldCheck className="size-6 shrink-0 text-teal" />
          <span className="flex-1 text-[14px] text-mist">
            <b className="block text-white">Verify your identity</b>
            Unlock your card and higher limits.
          </span>
          <ArrowRight className="size-5 text-teal" />
        </a>
      )}

      <a href="#live" className="glass press flex items-center gap-3 rounded-[24px] border-sun/40 p-4 shadow-[0_0_24px_rgb(196_255_77/0.15)]">
        <Sparkles className="size-6 shrink-0 text-sun" />
        <span className="flex-1 text-[14px] text-mist">
          <b className="block text-white">Get a live Visa card</b>
          Real card from Lightspark sandbox, with test money.
        </span>
        <ArrowRight className="size-5 text-sun" />
      </a>

      <a href="#cards" className="block">
        <BankCard frozen={s.cardFrozen} />
      </a>

      <Panel>
        <div className="mb-1 flex items-center justify-between">
          <h2 className="font-display text-base font-bold">Recent activity</h2>
          <a href="#activity" className="text-[14px] font-semibold text-sun">See all</a>
        </div>
        <TxList txs={s.txs.slice(0, 4)} />
      </Panel>
      <DemoNote>Demo mode with sample data – no real money moves.</DemoNote>
    </div>
  );
}
