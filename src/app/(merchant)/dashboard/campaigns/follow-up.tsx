"use client";
import { useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Cake, HeartHandshake, MessageCircle, Phone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { dayRows, whatsappNumber, type BirthdayCustomer, type FollowUpRow } from "@/lib/automation-followup";

const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-sm font-medium hover:bg-surface-muted";

/** The call list: who got an automatic message lately, and who has not come back since. */
const localDay = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export function FollowUp({ rows, birthdays }: { rows: FollowUpRow[]; birthdays: BirthdayCustomer[] }) {
  const t = useTranslations("auto.follow");
  const format = useFormatter();
  const [all, setAll] = useState(false);
  const [day, setDay] = useState("");
  const scope = day ? dayRows(rows, birthdays, day, localDay) : rows;
  const waiting = scope.filter((r) => !r.cameBackAt);
  const shown = all ? scope : waiting;
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5">
        <div className="min-w-0"><h3 className="font-semibold">{t("title")}</h3><p className="text-sm text-fg-muted">{t("desc")}</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-sm text-fg-muted">{t("day")}
            <input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="h-9 rounded-lg border border-border-strong bg-surface px-2 text-sm text-fg" />
          </label>
          {day && <button type="button" onClick={() => setDay("")} className="text-sm font-medium underline">{t("clearDay")}</button>}
        <div className="flex gap-1 rounded-lg bg-surface-muted p-1 text-sm">
          {[false, true].map((v) => (
            <button key={String(v)} type="button" onClick={() => setAll(v)} aria-pressed={all === v} className={`rounded-md px-3 py-1.5 font-medium ${all === v ? "bg-surface shadow-sm" : "text-fg-muted"}`}>
              {v ? t("all", { count: scope.length }) : t("waiting", { count: waiting.length })}
            </button>
          ))}
        </div>
        </div>
      </div>
      {shown.length === 0 ? <p className="p-5 text-sm text-fg-muted">{scope.length === 0 ? t(day ? "emptyDay" : "empty") : t("allBack")}</p> : (
        <ul className="divide-y divide-border">
          {shown.map((r) => {
            const Icon = r.kind === "birthday" ? Cake : HeartHandshake;
            const wa = whatsappNumber(r.phone);
            return (
              <li key={`${r.customerId}:${r.kind}`} className="flex flex-wrap items-center gap-3 p-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-muted"><Icon className="size-5" aria-hidden /></span>
                <div className="min-w-0 flex-1">
                  <Link href={`/dashboard/customers/${r.customerId}`} className="font-medium hover:underline">{r.name}</Link>
                  <p className="text-xs text-fg-muted">{t(`kind.${r.kind}`)}{r.sentAt ? <> · {format.dateTime(new Date(r.sentAt), { day: "numeric", month: "short" })}</> : null}{r.phone ? <> · <span dir="ltr">{r.phone}</span></> : null}</p>
                </div>
                {!r.delivered && <Badge tone={r.sentAt ? "danger" : "neutral"}>{t(r.sentAt ? "notDelivered" : "noMessage")}</Badge>}
                {r.cameBackAt ? <Badge tone="success" dot>{t("back", { date: format.dateTime(new Date(r.cameBackAt), { day: "numeric", month: "short" }) })}</Badge> : <Badge tone="warning" dot>{t("notBack")}</Badge>}
                {r.phone ? (
                  <div className="flex gap-2">
                    <a href={`tel:${r.phone.replace(/\s/g, "")}`} className={btn}><Phone className="size-4" aria-hidden />{t("call")}</a>
                    {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" className={btn}><MessageCircle className="size-4" aria-hidden />WhatsApp</a>}
                  </div>
                ) : <span className="text-xs text-fg-muted">{t("noPhone")}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
