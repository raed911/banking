"use client";

import { ChevronLeft, X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Header({ title, back }: { title: string; back?: string }) {
  return (
    <header className="flex items-center gap-3 px-5 pt-7 pb-5">
      {back && (
        <a href={`#${back}`} aria-label="Back" className="glass press grid size-11 place-items-center rounded-full">
          <ChevronLeft className="size-5" />
        </a>
      )}
      <h1 className="glow-text font-display text-[26px] leading-tight font-bold">{title}</h1>
    </header>
  );
}

export function Btn({ children, className, variant = "sun", ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "sun" | "ghost" | "danger" }) {
  return (
    <button
      {...p}
      className={cn(
        "press relative flex h-14 w-full items-center justify-center gap-2 overflow-hidden rounded-full px-5 text-[16px] font-bold disabled:opacity-40",
        variant === "sun" && "bg-sun text-navy shadow-[0_0_28px_rgb(196_255_77/0.45)] hover:brightness-105",
        variant === "ghost" && "glass text-white hover:bg-white/10",
        variant === "danger" && "border border-coral/40 bg-coral/10 text-coral hover:bg-coral/20",
        className,
      )}
    >
      {variant === "sun" && <span aria-hidden className="absolute inset-y-0 left-0 w-1/3 animate-sheen bg-white/40 blur-md" />}
      <span className="relative flex items-center gap-2">{children}</span>
    </button>
  );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("glass rounded-[28px] p-5", className)}>{children}</section>;
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-label={title} className="w-full max-w-md animate-rise rounded-t-[32px] border-t border-white/15 bg-void p-6 pb-10 shadow-[0_-20px_60px_rgb(123_92_255/0.35)]" onClick={(e) => e.stopPropagation()}>
        <div className="mx-auto mb-5 h-1.5 w-12 rounded-full bg-white/20" />
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="glass press grid size-11 place-items-center rounded-full">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function DemoNote({ children }: { children?: ReactNode }) {
  return <p className="pb-4 text-center text-[13px] text-mist/70">{children ?? "Demo mode – no real money moves."}</p>;
}

// Icon inside a glowing orb with a spinning halo
export function Orb({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn("relative grid size-14 place-items-center", className)}>
      <span aria-hidden className="absolute inset-0 animate-spin-slow rounded-full bg-[conic-gradient(from_0deg,#7b5cff,#2de2ff,#c4ff4d,#ff4fd8,#7b5cff)] opacity-90" />
      <span className="absolute inset-[2px] rounded-full bg-void" />
      <span className="relative text-sun">{children}</span>
    </span>
  );
}
