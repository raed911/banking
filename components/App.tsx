"use client";

import { useEffect, useState } from "react";
import { ArrowLeftRight, CreditCard, Home as HomeIcon, ListOrdered, Plus } from "lucide-react";
import { Store } from "@/lib/store";
import { cn } from "@/lib/utils";
import Home from "./views/Home";
import AddMoney from "./views/AddMoney";
import AddCrypto from "./views/AddCrypto";
import AddCard from "./views/AddCard";
import Cards from "./views/Cards";
import Activity from "./views/Activity";
import Verify from "./views/Verify";
import P2P from "./views/P2P";

const views: Record<string, () => React.JSX.Element> = {
  home: Home,
  add: AddMoney,
  "add-crypto": AddCrypto,
  "add-card": AddCard,
  cards: Cards,
  activity: Activity,
  verify: Verify,
  p2p: P2P,
};

const tabs = [
  { id: "home", label: "Home", icon: HomeIcon, match: ["home", "verify"] },
  { id: "add", label: "Add", icon: Plus, match: ["add", "add-crypto", "add-card"] },
  { id: "p2p", label: "P2P", icon: ArrowLeftRight, match: ["p2p"] },
  { id: "cards", label: "Card", icon: CreditCard, match: ["cards"] },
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
      <div className="mx-auto min-h-dvh max-w-md pb-28">
        <View />
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-navy/95 backdrop-blur" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <ul className="mx-auto grid max-w-md grid-cols-5">
          {tabs.map((t) => {
            const on = t.match.includes(view);
            return (
              <li key={t.id}>
                <a href={`#${t.id}`} className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[13px]", on ? "text-sun" : "text-mist")}>
                  <t.icon className="size-5" />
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
