"use client";

import { useEffect, useState } from "react";
import { BadgeCheck, Clock, Lock, MessageCircle, ShieldAlert, Star, Store } from "lucide-react";
import { money, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Btn, DemoNote, Header, Panel, Sheet } from "../ui";

// Sample market data for the demo. Real prices and offers will come from users' ads.
const fiats: Record<string, { rate: number; methods: string[] }> = {
  AED: { rate: 3.67, methods: ["Bank transfer", "Cash deposit"] },
  EGP: { rate: 50.5, methods: ["InstaPay", "Vodafone Cash", "Bank transfer"] },
  INR: { rate: 86.2, methods: ["UPI", "IMPS"] },
  NGN: { rate: 1540, methods: ["Bank transfer", "OPay"] },
  TRY: { rate: 41.3, methods: ["Papara", "Bank transfer"] },
  PHP: { rate: 58.1, methods: ["GCash", "Maya"] },
};

const merchants = [
  { name: "NomadTrader", trades: 2841, rate: 99.2, verified: true },
  { name: "SwiftUSDT", trades: 1310, rate: 98.7, verified: true },
  { name: "Layla_Exchange", trades: 612, rate: 97.9, verified: false },
  { name: "BlueDesk", trades: 4105, rate: 99.6, verified: true },
  { name: "QuickCoin24", trades: 233, rate: 96.4, verified: false },
];

type Side = "buy" | "sell";
type Ad = { id: string; m: (typeof merchants)[number]; price: number; min: number; max: number; methods: string[] };
type Stage = "list" | "order" | "pay" | "waiting" | "escrow" | "release" | "done";

const adsFor = (cur: string, side: Side): Ad[] => {
  const f = fiats[cur];
  return merchants.map((m, i) => {
    const spread = side === "buy" ? 1.004 + i * 0.004 : 0.996 - i * 0.004;
    return {
      id: `${cur}-${side}-${i}`,
      m,
      price: +(f.rate * spread).toFixed(f.rate > 100 ? 1 : 3),
      min: 10,
      max: [500, 1500, 300, 5000, 200][i],
      methods: f.methods.filter((_, j) => (i + j) % 2 === 0 || f.methods.length < 3).slice(0, 2),
    };
  });
};

const usdt = (n: number) => `${n.toFixed(2)} USDT`;
const fiat = (n: number, cur: string) => `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${cur}`;

export default function P2P() {
  const s = useStore();
  const [side, setSide] = useState<Side>("buy");
  const [cur, setCur] = useState("EGP");
  const [method, setMethod] = useState("All");
  const [ad, setAd] = useState<Ad | null>(null);
  const [amt, setAmt] = useState("50");
  const [stage, setStage] = useState<Stage>("list");
  const [secs, setSecs] = useState(900);
  const [checked, setChecked] = useState(false);
  const [sheet, setSheet] = useState<"" | "dispute" | "merchant" | "safety">("");

  const ads = adsFor(cur, side).filter((a) => method === "All" || a.methods.includes(method));
  const n = parseFloat(amt) || 0;
  const total = ad ? n * ad.price : 0;
  const busy = stage !== "list" && stage !== "order";

  // Payment countdown while the buyer pays
  useEffect(() => {
    if (stage !== "pay") return;
    const t = setInterval(() => setSecs((x) => Math.max(0, x - 1)), 1000);
    return () => clearInterval(t);
  }, [stage]);

  // Simulated counterparty actions
  useEffect(() => {
    if (stage === "waiting") {
      const t = setTimeout(() => {
        s.move(n, "P2P buy", "p2p", `${ad?.m.name} · ${fiat(total, cur)}`);
        setStage("done");
      }, 2500);
      return () => clearTimeout(t);
    }
    if (stage === "escrow") {
      const t = setTimeout(() => setStage("release"), 2500);
      return () => clearTimeout(t);
    }
  }, [stage]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = (a: Ad) => {
    setAd(a);
    setAmt("50");
    setStage("order");
  };

  const confirm = () => {
    if (!ad || !(n >= ad.min && n <= ad.max)) return;
    if (side === "buy") {
      setSecs(900);
      setStage("pay");
    } else {
      if (n > s.balance) return;
      s.move(-n, "P2P sell – in escrow", "p2p", `${ad.m.name} · ${fiat(total, cur)}`);
      setChecked(false);
      setStage("escrow");
    }
  };

  const cancel = () => {
    if (side === "sell" && (stage === "escrow" || stage === "release")) s.move(n, "P2P sell cancelled – refund", "p2p", ad?.m.name);
    setStage("list");
    setAd(null);
  };

  const release = () => {
    s.move(0, "P2P sell completed", "p2p", `${usdt(n)} released to ${ad?.m.name}`);
    setStage("done");
  };

  const reset = () => {
    setStage("list");
    setAd(null);
  };

  const tooLow = ad && n < ad.min;
  const tooHigh = ad && n > ad.max;
  const noFunds = side === "sell" && n > s.balance;

  return (
    <>
      <Header title="P2P market" />
      <div className="space-y-4 px-5">
        {stage === "list" && (
          <>
            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-navy-2 p-1">
              {(["buy", "sell"] as Side[]).map((x) => (
                <button key={x} onClick={() => setSide(x)} className={cn("h-11 rounded-xl font-display font-bold capitalize", side === x ? (x === "buy" ? "bg-teal text-navy" : "bg-coral text-white") : "text-mist")}>
                  {x} USDT
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <select id="p2p-currency" value={cur} onChange={(e) => { setCur(e.target.value); setMethod("All"); }} aria-label="Currency" className="h-11 rounded-full bg-navy-2 px-4 text-[15px]">
                {Object.keys(fiats).map((c) => <option key={c}>{c}</option>)}
              </select>
              <select id="p2p-method" value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Payment method" className="h-11 flex-1 rounded-full bg-navy-2 px-4 text-[15px]">
                <option>All</option>
                {fiats[cur].methods.map((m) => <option key={m}>{m}</option>)}
              </select>
            </div>

            <ul className="space-y-3">
              {ads.map((a) => (
                <li key={a.id}>
                  <Panel className="space-y-3">
                    <div className="flex items-center gap-2">
                      <span className="grid size-9 place-items-center rounded-full bg-navy-3 font-display font-bold">{a.m.name[0]}</span>
                      <b className="font-display">{a.m.name}</b>
                      {a.m.verified && <BadgeCheck className="size-4 text-sun" aria-label="Verified merchant" />}
                      <span className="ml-auto flex items-center gap-1 text-[13px] text-mist"><Star className="size-3.5" />{a.m.rate}% · {a.m.trades.toLocaleString()} trades</span>
                    </div>
                    <div className="flex items-end justify-between">
                      <div>
                        <p className="font-display text-2xl font-extrabold tabular-nums">{a.price} <span className="text-[14px] font-medium text-mist">{cur}</span></p>
                        <p className="text-[13px] text-mist">Limit {usdt(a.min)} – {usdt(a.max)}</p>
                      </div>
                      <button onClick={() => open(a)} className={cn("h-11 rounded-xl px-5 font-display font-bold", side === "buy" ? "bg-teal text-navy" : "bg-coral text-white")}>
                        {side === "buy" ? "Buy" : "Sell"}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {a.methods.map((m) => <span key={m} className="rounded-full bg-navy-3 px-3 py-1 text-[13px]">{m}</span>)}
                    </div>
                  </Panel>
                </li>
              ))}
            </ul>

            <div className="grid grid-cols-2 gap-3">
              <Btn variant="ghost" onClick={() => setSheet("merchant")}><Store className="size-5" /> Post an ad</Btn>
              <Btn variant="ghost" onClick={() => setSheet("safety")}><ShieldAlert className="size-5" /> Safety tips</Btn>
            </div>
          </>
        )}

        {ad && stage === "order" && (
          <Panel className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold">{side === "buy" ? "Buy" : "Sell"} USDT</h2>
              <button onClick={reset} className="text-[14px] text-sun">Back to market</button>
            </div>
            <p className="text-mist">{ad.m.name} · price {ad.price} {cur} · {ad.methods.join(", ")}</p>
            <label className="block">
              <span className="text-[14px] text-mist">Amount (USDT)</span>
              <input id="p2p-amount" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} className="mt-1 h-14 w-full rounded-2xl bg-navy-3 px-4 font-display text-2xl font-extrabold" />
            </label>
            <div className="flex justify-between font-display text-lg font-bold">
              <span>{side === "buy" ? "You pay" : "You receive"}</span>
              <span className="tabular-nums">{fiat(total, cur)}</span>
            </div>
            {(tooLow || tooHigh) && <p className="text-[14px] text-coral">Amount must be between {usdt(ad.min)} and {usdt(ad.max)}.</p>}
            {noFunds && <p className="text-[14px] text-coral">Not enough balance ({money(s.balance)}).</p>}
            <p className="flex gap-2 text-[13px] text-mist"><Lock className="size-4 shrink-0" />{side === "buy" ? "The seller's USDT is locked in escrow until they confirm your payment." : "Your USDT is locked in escrow and only released when you confirm the payment arrived."}</p>
            <Btn onClick={confirm} disabled={!!tooLow || !!tooHigh || noFunds || !(n > 0)}>{side === "buy" ? "Buy" : "Sell"} {usdt(n)}</Btn>
          </Panel>
        )}

        {ad && busy && (
          <Panel className="space-y-4">
            <Steps side={side} stage={stage} />

            {stage === "pay" && (
              <>
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-xl font-bold">Pay the seller</h2>
                  <span className="flex items-center gap-1 font-display font-bold text-sun tabular-nums"><Clock className="size-4" />{String(Math.floor(secs / 60)).padStart(2, "0")}:{String(secs % 60).padStart(2, "0")}</span>
                </div>
                <div className="space-y-2 rounded-2xl bg-navy-3 p-4 text-[15px]">
                  <Row k="Amount to send" v={fiat(total, cur)} />
                  <Row k="Method" v={ad.methods[0]} />
                  <Row k="Account name" v="Sample Seller" />
                  <Row k="Account / ID" v="DEMO-0000-1234" />
                  <Row k="Reference" v="BA-P2P-7731" />
                </div>
                <p className="text-[13px] text-sun">Sample payment details – do not send real money.</p>
                <Chat name={ad.m.name} />
                <Btn onClick={() => setStage("waiting")}>I have paid</Btn>
                <Btn variant="danger" onClick={cancel}>Cancel order</Btn>
              </>
            )}

            {stage === "waiting" && (
              <>
                <h2 className="font-display text-xl font-bold">Waiting for the seller to release</h2>
                <p className="text-mist">{ad.m.name} is checking your payment of {fiat(total, cur)}. Your {usdt(n)} is safe in escrow.</p>
                <Btn variant="ghost" onClick={() => setSheet("dispute")}>Open a dispute</Btn>
              </>
            )}

            {stage === "escrow" && (
              <>
                <h2 className="font-display text-xl font-bold">{usdt(n)} locked in escrow</h2>
                <p className="text-mist">Waiting for {ad.m.name} to send you {fiat(total, cur)} by {ad.methods[0]}.</p>
                <Chat name={ad.m.name} />
                <Btn variant="danger" onClick={cancel}>Cancel order</Btn>
              </>
            )}

            {stage === "release" && (
              <>
                <h2 className="font-display text-xl font-bold">Buyer says they paid</h2>
                <p className="text-mist">Open your {ad.methods[0]} account and check that {fiat(total, cur)} has arrived before releasing.</p>
                <label className="flex items-start gap-3 rounded-2xl bg-navy-3 p-4">
                  <input id="p2p-received" type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-1 size-5 accent-[#f7e463]" />
                  <span>I confirm I received {fiat(total, cur)} in my own account.</span>
                </label>
                <Btn onClick={release} disabled={!checked}>Release {usdt(n)}</Btn>
                <Btn variant="ghost" onClick={() => setSheet("dispute")}>Payment not received – open dispute</Btn>
              </>
            )}

            {stage === "done" && (
              <>
                <h2 className="font-display text-xl font-bold text-teal">Trade completed ✓</h2>
                <p className="text-mist">{side === "buy" ? `${usdt(n)} added to your balance.` : `You sold ${usdt(n)} for ${fiat(total, cur)}.`}</p>
                <Btn onClick={reset}>Back to market</Btn>
              </>
            )}
          </Panel>
        )}

        <DemoNote>Demo with sample offers and prices – no real trades happen.</DemoNote>
      </div>

      <Sheet open={sheet === "dispute"} onClose={() => setSheet("")} title="Open a dispute">
        <p className="mb-5 text-mist">The escrow stays locked. Our support team reviews the chat and payment proof from both sides and decides who gets the USDT.</p>
        <Btn onClick={() => setSheet("")}>Got it</Btn>
      </Sheet>
      <Sheet open={sheet === "merchant"} onClose={() => setSheet("")} title="Become a P2P merchant">
        <ul className="mb-5 list-disc space-y-2 pl-5 text-mist">
          <li>Full identity verification</li>
          <li>Security deposit held while you have active ads</li>
          <li>At least 30 completed trades and a 95% completion rate</li>
          <li>Set your price, limits and payment methods</li>
        </ul>
        <Btn onClick={() => setSheet("")}>Got it</Btn>
      </Sheet>
      <Sheet open={sheet === "safety"} onClose={() => setSheet("")} title="Trade safely">
        <ul className="mb-5 list-disc space-y-2 pl-5 text-mist">
          <li>Only release USDT after the money is in your own account.</li>
          <li>Never trade or talk outside the app.</li>
          <li>The payer&apos;s name must match the verified name on the order.</li>
          <li>Screenshots can be fake – always check your bank app.</li>
        </ul>
        <Btn onClick={() => setSheet("")}>Got it</Btn>
      </Sheet>
    </>
  );
}

function Steps({ side, stage }: { side: Side; stage: Stage }) {
  const steps = side === "buy" ? ["Pay", "Seller releases", "Done"] : ["Escrow", "Confirm payment", "Done"];
  const at = side === "buy" ? { pay: 0, waiting: 1, done: 2 }[stage as "pay"] ?? 0 : { escrow: 0, release: 1, done: 2 }[stage as "escrow"] ?? 0;
  return (
    <ol className="flex gap-2">
      {steps.map((t, i) => (
        <li key={t} className="flex-1">
          <div className={cn("h-1.5 rounded-full", i <= at ? "bg-sun" : "bg-navy-3")} />
          <p className={cn("mt-1 text-[13px]", i <= at ? "text-white" : "text-mist")}>{t}</p>
        </li>
      ))}
    </ol>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-mist">{k}</span>
      <span className="text-right font-medium">{v}</span>
    </div>
  );
}

function Chat({ name }: { name: string }) {
  return (
    <div className="space-y-2 rounded-2xl bg-navy-3 p-4 text-[14px]">
      <p className="flex items-center gap-2 text-mist"><MessageCircle className="size-4" /> Chat with {name}</p>
      <p className="w-fit max-w-[85%] rounded-2xl bg-navy-2 px-3 py-2">Hi! Please use the reference number in your transfer 🙏</p>
    </div>
  );
}
