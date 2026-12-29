"use client";
import Link from "next/link";
import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, Clock, LogIn, LogOut } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { clockStaff } from "@/features/finance/actions";

export type PointageWorker = { id: string; name: string; job: string | null; since: string | null };

/** Clock workers in and out straight from the first page (owner only). */
export function PointageCard({ workers }: { workers: PointageWorker[] }) {
  const t = useTranslations("fin.staff");
  const [busy, start] = useTransition();
  const clock = (id: string, a: "in" | "out") => start(async () => {
    const r = await clockStaff(id, a);
    if (r?.error) toast.error(t.has(`errors.${r.error}`) ? t(`errors.${r.error}` as "errors.generic") : t("errors.generic"));
    else toast.success(t(a === "in" ? "point.inToast" : "point.outToast"));
  });
  return (
    <Card data-testid="pointage-home">
      <CardHeader className="flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2"><Clock className="size-4" />{t("point.homeTitle")}</CardTitle>
        <Link href="/dashboard/finance/staff" className="flex items-center gap-1 text-sm font-medium text-fg-muted hover:text-fg">{t("point.manage")}<ArrowRight className="size-4 rtl:rotate-180" /></Link>
      </CardHeader>
      <CardContent>
        {workers.length === 0 ? <p className="text-sm text-fg-muted">{t("point.homeEmpty")}</p> : (
          <ul className="divide-y divide-border">{workers.map((w) => (
            <li key={w.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0" data-testid="pointage-home-row">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink-900 font-semibold text-lime-300">{w.name.slice(0, 1).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{w.name}</div>
                <div className={w.since ? "text-xs text-success-700" : "text-xs text-fg-muted"}>{w.since ? t("point.present", { time: w.since }) : t("point.absent")}</div>
              </div>
              {w.since
                ? <Button size="sm" variant="secondary" disabled={busy} onClick={() => clock(w.id, "out")}><LogOut />{t("point.out")}</Button>
                : <Button size="sm" disabled={busy} onClick={() => clock(w.id, "in")}><LogIn />{t("point.in")}</Button>}
            </li>))}</ul>
        )}
      </CardContent>
    </Card>
  );
}
