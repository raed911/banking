"use client";

import { ChevronLeft, X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Header({ title, back }: { title: string; back?: string }) {
  return (
    <header className="flex items-center gap-3 px-5 pt-6 pb-4">
      {back && (
        <a href={`#${back}`} aria-label="Back" className="grid size-11 place-items-center rounded-full bg-navy-2 hover:bg-navy-3">
          <ChevronLeft className="size-5" />
        </a>
      )}
      <h1 className="font-display text-2xl font-extrabold">{title}</h1>
    </header>
  );
}

export function Btn({ children, className, variant = "sun", ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "sun" | "ghost" | "danger" }) {
  return (
    <button
      {...p}
      className={cn(
        "flex h-13 w-full items-center justify-center gap-2 rounded-2xl px-5 font-display text-base font-bold transition active:scale-[.98] disabled:opacity-40",
        variant === "sun" && "bg-sun text-navy hover:brightness-105",
        variant === "ghost" && "bg-navy-2 text-white hover:bg-navy-3",
        variant === "danger" && "bg-coral/15 text-coral hover:bg-coral/25",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("rounded-3xl bg-navy-2 p-5", className)}>{children}</section>;
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" onClick={onClose}>
      <div role="dialog" aria-label={title} className="w-full max-w-md rounded-t-3xl bg-navy-2 p-6 pb-10" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-xl font-bold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="grid size-11 place-items-center rounded-full bg-navy-3">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function DemoNote({ children }: { children?: ReactNode }) {
  return <p className="text-center text-[13px] text-mist/70">{children ?? "Demo mode – no real money moves."}</p>;
}
