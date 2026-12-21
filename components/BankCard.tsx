"use client";

import { useRef } from "react";
import { Snowflake, Wifi } from "lucide-react";
import { cn } from "@/lib/utils";

// Sample card details for the demo only
export const DEMO_CARD = { number: "4000 0012 3456 7390", exp: "12/29", cvv: "381", name: "DEMO USER" };

// Holographic card that tilts toward the finger or pointer
// `live` shows a real (sandbox) card: only last 4 digits and expiry, never the full number
export default function BankCard({ show = false, frozen = false, live }: { show?: boolean; frozen?: boolean; live?: { last4: string; exp: string; name: string } }) {
  const ref = useRef<HTMLDivElement>(null);

  const move = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty("--rx", `${(0.5 - y) * 18}deg`);
    el.style.setProperty("--ry", `${(x - 0.5) * 22}deg`);
    el.style.setProperty("--gx", `${x * 100}%`);
    el.style.setProperty("--gy", `${y * 100}%`);
  };
  const leave = () => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
  };

  return (
    <div className="animate-float [perspective:1000px]">
      <div
        ref={ref}
        onPointerMove={move}
        onPointerLeave={leave}
        onPointerUp={leave}
        style={{ transform: "rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg))", touchAction: "pan-y" }}
        className={cn(
          "relative aspect-[1.586] w-full overflow-hidden rounded-[26px] p-5 text-white transition-transform duration-200 ease-out [transform-style:preserve-3d]",
          "bg-[linear-gradient(135deg,#2a1670_0%,#4b2bd6_35%,#1b7fd1_65%,#0d0631_100%)] shadow-[0_25px_60px_-15px_rgb(123_92_255/0.8)]",
          frozen && "grayscale",
        )}
      >
        {/* holographic foil */}
        <div className="absolute inset-0 opacity-60 mix-blend-color-dodge bg-[conic-gradient(from_200deg_at_70%_30%,#ff4fd8,#2de2ff,#c4ff4d,#7b5cff,#ff4fd8)]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_var(--gx,30%)_var(--gy,20%),rgb(255_255_255/0.55),transparent_45%)] mix-blend-overlay" />
        {/* planet + ring */}
        <div className="absolute -right-10 -bottom-12 size-44 rounded-full bg-[radial-gradient(circle_at_30%_30%,#c4ff4d,#2de2ff_40%,#7b5cff_75%)] opacity-80" />
        <div className="absolute -right-24 bottom-4 h-14 w-80 -rotate-[18deg] rounded-[50%] border-2 border-white/40" />

        <div className="relative flex h-full flex-col justify-between [transform:translateZ(40px)]">
          <div className="flex items-start justify-between">
            <span className="font-display text-base font-bold">Bank App</span>
            <Wifi className="size-5 rotate-90 opacity-80" />
          </div>
          <div className="h-9 w-12 rounded-lg bg-[linear-gradient(135deg,#f5f0c8,#b9a75a,#f5f0c8)] opacity-90" />
          <div>
            <p className="font-display text-[19px] font-bold tracking-[0.12em] drop-shadow">{live ? `••••  ••••  ••••  ${live.last4}` : show ? DEMO_CARD.number : "••••  ••••  ••••  7390"}</p>
            <div className="mt-2 flex items-end justify-between text-[13px]">
              <div className="flex gap-4 opacity-90">
                <span>{live ? live.name : DEMO_CARD.name}</span>
                <span>{live ? live.exp : show ? DEMO_CARD.exp : "••/••"}</span>
                {show && !live && <span>CVV {DEMO_CARD.cvv}</span>}
              </div>
              <span className="font-display text-xl font-extrabold italic">VISA</span>
            </div>
          </div>
        </div>

        {frozen && (
          <div className="absolute inset-0 grid place-items-center bg-[#9fdcff]/25 backdrop-blur-[3px]">
            <span className="glass flex items-center gap-2 rounded-full px-4 py-2 font-display font-bold">
              <Snowflake className="size-4" /> Frozen
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
