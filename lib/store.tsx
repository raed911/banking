"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Tx = {
  id: string;
  title: string;
  kind: "crypto" | "card-topup" | "purchase" | "fee" | "p2p";
  amount: number; // positive = money in, negative = money out
  date: string; // ISO
  note?: string;
};

export type State = {
  balance: number;
  txs: Tx[];
  cardFrozen: boolean;
  cardIssued: boolean;
  kyc: "none" | "pending" | "verified";
  limit: number;
};

const day = (d: number) => new Date(Date.now() - d * 86400000).toISOString();

// Sample data for the demo
const initial: State = {
  balance: 1248.6,
  cardFrozen: false,
  cardIssued: true,
  kyc: "pending",
  limit: 2000,
  txs: [
    { id: "t1", title: "USDT deposit", kind: "crypto", amount: 500, date: day(0.2), note: "TRC20" },
    { id: "t2", title: "Online store", kind: "purchase", amount: -42.9, date: day(1) },
    { id: "t3", title: "Streaming subscription", kind: "purchase", amount: -9.99, date: day(2) },
    { id: "t4", title: "Card top-up", kind: "card-topup", amount: 300, date: day(4), note: "Visa •• 4821" },
    { id: "t5", title: "Flight booking", kind: "purchase", amount: -318.5, date: day(6) },
    { id: "t6", title: "USDC deposit", kind: "crypto", amount: 850, date: day(9), note: "Polygon" },
  ],
};

const KEY = "bank-app-demo-v1";

type Ctx = State & {
  addMoney: (amount: number, title: string, kind: Tx["kind"], note?: string, fee?: number) => void;
  move: (amount: number, title: string, kind: Tx["kind"], note?: string) => void;
  set: (p: Partial<State>) => void;
  reset: () => void;
};

const C = createContext<Ctx | null>(null);

export function Store({ children }: { children: ReactNode }) {
  const [s, setS] = useState<State>(initial);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setS({ ...initial, ...JSON.parse(raw) });
    } catch {}
  }, []);

  const save = (n: State) => {
    setS(n);
    try { localStorage.setItem(KEY, JSON.stringify(n)); } catch {}
  };

  const value: Ctx = {
    ...s,
    addMoney: (amount, title, kind, note, fee = 0) => {
      const now = new Date().toISOString();
      const txs: Tx[] = [{ id: crypto.randomUUID(), title, kind, amount, date: now, note }];
      if (fee > 0) txs.unshift({ id: crypto.randomUUID(), title: "Top-up fee", kind: "fee", amount: -fee, date: now });
      save({ ...s, balance: +(s.balance + amount - fee).toFixed(2), txs: [...txs, ...s.txs] });
    },
    move: (amount, title, kind, note) => {
      const tx: Tx = { id: crypto.randomUUID(), title, kind, amount, date: new Date().toISOString(), note };
      save({ ...s, balance: +(s.balance + amount).toFixed(2), txs: [tx, ...s.txs] });
    },
    set: (p) => save({ ...s, ...p }),
    reset: () => save(initial),
  };

  return <C.Provider value={value}>{children}</C.Provider>;
}

export const useStore = () => {
  const c = useContext(C);
  if (!c) throw new Error("useStore outside Store");
  return c;
};

export const money = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
