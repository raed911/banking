"use client";

import { useEffect, useState } from "react";
import { ArrowLeftRight, CreditCard, Home as HomeIcon, ListOrdered, Plus } from "lucide-react";
import { Store } from "@/lib/store";
import Cosmos from "./Cosmos";
import { cn } from "@/lib/utils";
import Home from "./views/Home";
import AddMoney from "./views/AddMoney";
import AddCrypto from "./views/AddCrypto";
import AddCard from "./views/AddCard";
import Cards from "./views/Cards";
import Activity from "./views/Activity";
import Verify from "./views/Verify";
import P2P from "./views/P2P";
import Live from "./views/Live";

const views: Record<string, () => React.JSX.Element> = {
  home: Home,
  add: AddMoney,
  "add-crypto": AddCrypto,
  "add-card": AddCard,
  cards: Cards,
  activity: Activity,
  verify: Verify,
  p2p: P2P,
  live: Live,
};

const tabs = [
  { id: "home", label: "Home", icon: HomeIcon, match: ["home", "verify"] },
  { id: "add", label: "Add", icon: Plus, match: ["add", "add-crypto", "add-card"] },
  { id: "p2p", label: "P2P", icon: ArrowLeftRight, match: ["p2p"] },
  { id: "cards", label: "Card", icon: CreditCard, match: ["cards", "live"] },
  { id: "activity", label: "Activity", icon: ListOrdered, match: ["activity"] },
];

const read = () => {
  const h = typeof location === "undefined" ? "" : location.hash.slice(1);
  return h in views ? h : "home";
};

export default function App() {
  const [view, setView] = useState("home");

  useEffect(() => {
    const on = () => {
      setView(read());
      window.scrollTo(0, 0);
    };
    on();
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);

  const View = views[view];

  return (
    <Store>
      <Cosmos />
      <div className="mx-auto min-h-dvh max-w-md pb-32">
        <div key={view} className="animate-rise">
          <View />
        </div>
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-40 px-4" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
        <ul className="mx-auto grid max-w-md grid-cols-5 rounded-full border border-white/12 bg-[#120a2e]/92 p-1.5 shadow-[0_10px_40px_rgb(0_0_0/0.6),0_0_30px_rgb(123_92_255/0.25)] backdrop-blur-xl">
          {tabs.map((t) => {
            const on = t.match.includes(view);
            return (
              <li key={t.id}>
                <a href={`#${t.id}`} aria-current={on ? "page" : undefined} className={cn("press relative flex h-14 flex-col items-center justify-center gap-0.5 rounded-full text-[12px] font-semibold transition-colors", on ? "bg-white/10 text-sun" : "text-mist")}>
                  <t.icon className={cn("size-5", on && "drop-shadow-[0_0_8px_#c4ff4d]")} />
                  {t.label}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
    </Store>
  );
}
