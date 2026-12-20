"use client";

import { Snowflake, Wifi } from "lucide-react";
import { cn } from "@/lib/utils";

// Sample card details for the demo only
export const DEMO_CARD = { number: "4000 0012 3456 7390", exp: "12/29", cvv: "381", name: "DEMO USER" };

export default function BankCard({ show = false, frozen = false, small = false }: { show?: boolean; frozen?: boolean; small?: boolean }) {
  return (
    <div
      className={cn(
        "relative aspect-[1.586] w-full overflow-hidden rounded-3xl p-5 text-white shadow-2xl shadow-blue/30",
        "bg-[radial-gradient(120%_120%_at_0%_0%,#4fc1c6_0%,#3b4fd8_45%,#1e2b5e_100%)]",
        frozen && "grayscale",
        small && "rounded-2xl p-4",
      )}
    >
      <div className="absolute -right-10 -bottom-16 size-56 rounded-full bg-sun/20 blur-2xl" />
      <div className="relative flex h-full flex-col justify-between">
        <div className="flex items-start justify-between">
          <span className="font-display text-lg font-extrabold tracking-tight">Bank App</span>
          <Wifi className="size-5 rotate-90 opacity-80" />
        </div>
        <div className="h-8 w-11 rounded-md bg-gradient-to-br from-sun to-[#c9b23d] opacity-90" />
        <div>
          <p className={cn("font-display font-bold tracking-widest", small ? "text-base" : "text-xl")}>
            {show ? DEMO_CARD.number : "••••  ••••  ••••  7390"}
          </p>
          <div className="mt-2 flex items-end justify-between text-[13px]">
            <div className="flex gap-5 opacity-90">
              <span>{DEMO_CARD.name}</span>
              <span>{show ? DEMO_CARD.exp : "••/••"}</span>
              {show && <span>CVV {DEMO_CARD.cvv}</span>}
            </div>
            <span className="font-display text-xl font-extrabold italic">VISA</span>
          </div>
        </div>
      </div>
      {frozen && (
        <div className="absolute inset-0 grid place-items-center bg-navy/40">
          <span className="flex items-center gap-2 rounded-full bg-navy/80 px-4 py-2 font-display font-bold">
            <Snowflake className="size-4" /> Frozen
          </span>
        </div>
      )}
    </div>
  );
}
