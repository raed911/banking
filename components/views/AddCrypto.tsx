"use client";

import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, TriangleAlert } from "lucide-react";
import { money, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Btn, DemoNote, Header, Panel } from "../ui";

const coins: Record<string, { name: string; networks: string[]; usd: number }> = {
  USDT: { name: "Tether", networks: ["TRC20", "ERC20", "BEP20", "Solana"], usd: 1 },
  USDC: { name: "USD Coin", networks: ["Polygon", "ERC20", "Solana", "Base"], usd: 1 },
  BTC: { name: "Bitcoin", networks: ["Bitcoin"], usd: 97000 },
  ETH: { name: "Ethereum", networks: ["ERC20", "Base"], usd: 3400 },
};

// Made-up addresses for the demo. Real ones will come from the custody partner.
const demoAddress = (net: string) => {
  if (net === "TRC20") return "TDemo1BankApp00000000000000000000x";
  if (net === "Bitcoin") return "bc1qdemobankapp000000000000000000000";
  if (net === "Solana") return "DemoBankApp1111111111111111111111111111";
  return "0xDEM0000000000000000000000000000BankApp";
};

export default function AddCrypto() {
  const s = useStore();
  const [coin, setCoin] = useState("USDT");
  const [net, setNet] = useState("TRC20");
  const [copied, setCopied] = useState(false);
  const [amt, setAmt] = useState("100");
  const [done, setDone] = useState("");
  const c = coins[coin];
  const addr = demoAddress(net);

  const pick = (k: string) => {
    setCoin(k);
    setNet(coins[k].networks[0]);
    setDone("");
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(addr);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  const simulate = () => {
    const n = parseFloat(amt);
    if (!(n > 0)) return;
    const usd = +(n * c.usd).toFixed(2);
    s.addMoney(usd, `${coin} deposit`, "crypto", net);
    setDone(`${n} ${coin} received – ${money(usd)} added to your balance.`);
  };

  return (
    <>
      <Header title="Deposit crypto" back="add" />
      <div className="space-y-4 px-5">
        <div className="grid grid-cols-4 gap-2">
          {Object.keys(coins).map((k) => (
            <button key={k} onClick={() => pick(k)} className={cn("h-12 rounded-2xl font-display font-bold", k === coin ? "bg-sun text-navy" : "bg-navy-2 text-white")}>
              {k}
            </button>
          ))}
        </div>

        <div>
          <p className="mb-2 text-[14px] text-mist">Network</p>
          <div className="no-scrollbar flex gap-2 overflow-x-auto">
            {c.networks.map((n) => (
              <button key={n} onClick={() => setNet(n)} className={cn("h-11 shrink-0 rounded-full px-4 text-[14px] font-medium", n === net ? "bg-teal text-navy" : "bg-navy-2 text-mist")}>
                {n}
              </button>
            ))}
          </div>
        </div>

        <Panel className="flex flex-col items-center gap-4 text-center">
          <div className="rounded-2xl bg-white p-3">
            <QRCodeSVG value={addr} size={168} />
          </div>
          <p className="text-[14px] text-mist">Your {c.name} address ({net})</p>
          <p className="font-mono text-[14px] break-all">{addr}</p>
          <Btn variant="ghost" onClick={copy}>
            {copied ? <Check className="size-5" /> : <Copy className="size-5" />} {copied ? "Copied" : "Copy address"}
          </Btn>
          <p className="flex gap-2 text-left text-[13px] text-sun">
            <TriangleAlert className="size-4 shrink-0" /> Demo address – do not send real funds. Only send {coin} on {net}.
          </p>
        </Panel>

        <Panel className="space-y-3">
          <h2 className="font-display text-base font-bold">Try it: simulate a deposit</h2>
          <label className="block">
            <span className="text-[14px] text-mist">Amount in {coin}</span>
            <input id="crypto-amount" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} className="mt-1 h-13 w-full rounded-2xl bg-navy-3 px-4 font-display text-base font-bold" />
          </label>
          <Btn onClick={simulate}>Simulate deposit</Btn>
          {done && <p className="text-center text-teal">{done}</p>}
        </Panel>
        <DemoNote />
      </div>
    </>
  );
}
