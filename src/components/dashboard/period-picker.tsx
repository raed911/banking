"use client";
import Link from "next/link";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CalendarRange, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ResolvedPeriod } from "@/lib/period";
import { cn } from "@/lib/utils";

/** Jour / Semaine / Mois tabs, prev/next arrows and a custom from → to range (all via the URL). */
export function PeriodPicker({ p, today, extra = "" }: { p: ResolvedPeriod; today: string; extra?: string }) {
  const t = useTranslations("period");
  const format = useFormatter();
  const [custom, setCustom] = useState(p.period === "custom");
  const d = (v: string) => new Date(`${v}T12:00:00Z`);
  const short = (v: string, year = false) => format.dateTime(d(v), { timeZone: "UTC", day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) });
  const label = p.period === "day" ? format.dateTime(d(p.anchor), { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" })
    : p.period === "month" ? format.dateTime(d(p.anchor), { timeZone: "UTC", month: "long", year: "numeric" })
    : p.from === p.to ? short(p.from, true) : `${short(p.from)} – ${short(p.to, true)}`;
  const q = (s: string) => `?${s}${extra}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex gap-1 rounded-xl bg-surface-sunken p-1 text-sm" role="tablist" aria-label={t("label")}>
        {(["day", "week", "month"] as const).map((k) => (
          <Link key={k} href={q(`p=${k}&d=${today}`)} role="tab" aria-selected={p.period === k && !custom} onClick={() => setCustom(false)}
            className={cn("rounded-lg px-3 py-1.5 font-medium", p.period === k && !custom ? "bg-surface shadow-sm" : "text-fg-muted hover:text-fg")}>{t(k)}</Link>
        ))}
        <button type="button" role="tab" aria-selected={custom} onClick={() => setCustom(true)} className={cn("flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium", custom ? "bg-surface shadow-sm" : "text-fg-muted hover:text-fg")}>
          <CalendarRange className="size-4" />{t("custom")}
        </button>
      </div>
      {custom ? (
        <form method="get" className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="p" value="custom" />
          {extra.split("&").filter(Boolean).map((kv) => { const [k, v] = kv.split("="); return <input key={k} type="hidden" name={k} value={decodeURIComponent(v ?? "")} />; })}
          <Input type="date" name="from" defaultValue={p.from} max={today} aria-label={t("from")} className="h-9 w-40" required />
          <span className="text-fg-subtle">→</span>
          <Input type="date" name="to" defaultValue={p.to} aria-label={t("to")} className="h-9 w-40" required />
          <Button type="submit" size="sm">{t("apply")}</Button>
        </form>
      ) : (
        <div className="flex items-center gap-1">
          <Button asChild size="icon" variant="ghost"><Link href={q(p.prev)} aria-label={t("prev")}><ChevronLeft className="rtl:rotate-180" /></Link></Button>
          <span className="min-w-32 text-center text-sm font-semibold capitalize" data-testid="period-label">{label}</span>
          <Button asChild size="icon" variant="ghost"><Link href={q(p.next)} aria-label={t("next")}><ChevronRight className="rtl:rotate-180" /></Link></Button>
        </div>
      )}
      {custom && p.period === "custom" && <span className="text-sm font-semibold" data-testid="period-label">{label}</span>}
    </div>
  );
}
