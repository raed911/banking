"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft, Bike, Check, LocateFixed, LogOut, MapPin, Navigation, Phone, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LiveMap, type MapPin as Pin } from "@/components/maps";
import { driverClaim, driverSetStatus } from "@/features/menu/online-actions";
import { signOut } from "@/features/auth/actions";
import { formatTnd, pickText, type I18nText } from "@/lib/menu/core";
import { FAIL_REASONS, navLinks, type FailReason } from "@/lib/menu/delivery";
import { cn } from "@/lib/utils";

type Item = { name: I18nText; qty: number; options: { name: I18nText }[] };
type Delivery = {
  id: string; number: number; status: string; mine: boolean; created_at: string; customer_name: string; customer_phone: string; address: string | null;
  address_notes: string | null; notes: string | null; lat: number; lng: number; km: number | null; food: number; fee: number; total: number; driver_fee: number; half_fee: number; compensation: number;
  fail_reason: string | null; closed_at: string | null; driver_refund: number; refunded: boolean; items: Item[];
};
type Board = { ok: boolean; error?: string; merchant: { name: string; phone: string | null }; store: { lat: number; lng: number } | null; orders: Delivery[] };

const SHARE_EVERY_MS = 10_000;
const ACTIVE = ["accepted", "preparing", "ready", "out_for_delivery"];

export function DriverApp({ merchantId, merchantName, driverOnly }: { merchantId: string; merchantName: string; driverOnly: boolean }) {
  const t = useTranslations("driver");
  const locale = useLocale();
  const [board, setBoard] = useState<Board | null>(null);
  const [pending, start] = useTransition();
  const [failing, setFailing] = useState<string | null>(null);
  const [reason, setReason] = useState<FailReason>("no_answer");
  const [note, setNote] = useState("");
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const [share, setShare] = useState<"off" | "on" | "denied">("off");
  const lastSent = useRef(0);

  const load = useCallback(async () => {
    const { data } = await createClient().rpc("menu_driver_board", { p_merchant_id: merchantId });
    if (data) setBoard(data as unknown as Board);
  }, [merchantId]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const poll = setInterval(() => { if (document.visibilityState === "visible") load(); }, 10_000);
    const vis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearTimeout(first); clearInterval(poll); document.removeEventListener("visibilitychange", vis); };
  }, [load]);

  const orders = useMemo(() => board?.orders ?? [], [board]);
  const mine = orders.filter((o) => o.mine && ACTIVE.includes(o.status));
  const open = orders.filter((o) => !o.mine && ACTIVE.includes(o.status));
  const done = orders.filter((o) => o.mine && !ACTIVE.includes(o.status));
  const onTheWay = mine.filter((o) => o.status === "out_for_delivery");
  const activeIds = onTheWay.map((o) => o.id).join(",");

  // live location: only while one of my deliveries is on the way, at most every 10 s, stopped right after
  useEffect(() => {
    if (!activeIds || !navigator.geolocation) return;
    const ids = activeIds.split(",");
    const supabase = createClient();
    const send = (p: GeolocationPosition, force = false) => {
      const pos = { lat: p.coords.latitude, lng: p.coords.longitude };
      setMe(pos); setShare("on");
      if (!force && Date.now() - lastSent.current < SHARE_EVERY_MS) return;
      lastSent.current = Date.now();
      for (const id of ids) void supabase.rpc("menu_driver_position", { p_order_id: id, p_lat: pos.lat, p_lng: pos.lng, p_accuracy: Math.round(p.coords.accuracy || 0) });
    };
    let firstFix = true;
    const watch = navigator.geolocation.watchPosition((p) => { send(p, firstFix); firstFix = false; },
      (e) => { if (e.code === e.PERMISSION_DENIED) setShare("denied"); }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
    return () => { navigator.geolocation.clearWatch(watch); setShare("off"); };
  }, [activeIds]);

  const act = (p: Promise<{ ok: boolean; error?: string }>, okMsg?: string) => start(async () => {
    const r = await p;
    if (r.ok) { if (okMsg) toast.success(okMsg); setFailing(null); setNote(""); }
    else toast.error(t(`errors.${r.error}` as "errors.generic"));
    await load();
  });
  const money = (m: number) => `${formatTnd(m)} DT`;
  const L = (x: I18nText) => pickText(x, locale);

  const card = (o: Delivery) => {
    const nav = navLinks(o);
    const pins: Pin[] = [
      ...(board?.store ? [{ id: "store", kind: "store" as const, ...board.store, label: merchantName }] : []),
      { id: "home", kind: "home", lat: o.lat, lng: o.lng, label: o.customer_name },
      ...(me && o.status === "out_for_delivery" ? [{ id: "me", kind: "driver" as const, ...me, label: t("you") }] : []),
    ];
    const isActive = o.mine && ACTIVE.includes(o.status);
    return (
      <article key={o.id} data-testid="driver-order" className={cn("rounded-3xl border bg-surface p-4 shadow-xs", o.status === "out_for_delivery" ? "border-info-500 ring-2 ring-info-500/20" : "border-border")}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-lg font-semibold" dir="ltr">#{o.number}</span>
          <Badge tone={o.status === "failed" ? "danger" : o.status === "delivered" ? "success" : o.status === "out_for_delivery" ? "info" : "neutral"}>{t(`statuses.${o.status}` as "statuses.ready")}</Badge>
        </div>
        <div className="mt-2">
          <div className="font-medium">{o.customer_name}</div>
          <p className="text-sm text-fg-muted">{[o.address, o.address_notes].filter(Boolean).join(" · ") || t("pinOnly")}{o.km != null ? ` · ${o.km} km` : ""}</p>
          {o.notes && <p className="mt-1 text-xs text-warning-700">📝 {o.notes}</p>}
        </div>
        <ul className="mt-2 text-sm text-fg-muted">{o.items.map((i, k) => <li key={k}>{i.qty} × {L(i.name)}{i.options?.length ? ` (${i.options.map((x) => L(x.name)).join(", ")})` : ""}</li>)}</ul>
        <div className="mt-3 grid grid-cols-3 gap-2 rounded-2xl bg-surface-muted p-3 text-center text-xs">
          <div><span className="block text-fg-muted">{t("payRestaurant")}</span><b className="text-sm" dir="ltr">{money(o.food)}</b></div>
          <div><span className="block text-fg-muted">{t("collect")}</span><b className="text-sm" dir="ltr">{money(o.total)}</b></div>
          <div><span className="block text-fg-muted">{t("yourFee")}</span><b className="text-sm" dir="ltr" data-testid="driver-share">{money(o.status === "failed" ? o.compensation : o.driver_fee)}</b></div>
        </div>
        {o.status !== "failed" && <p className="mt-2 text-xs text-fg-muted" data-testid="hand-restaurant">{t("handRestaurant", { food: money(o.food), fee: money(o.driver_fee) })}</p>}

        {isActive && (
          <>
            <div className="mt-3 h-56 overflow-hidden rounded-2xl border border-border"><LiveMap center={{ lat: o.lat, lng: o.lng }} pins={pins} fitKey={`${o.id}-${o.status}-${me ? 1 : 0}`} /></div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <Button asChild variant="secondary" size="sm"><a href={`tel:${o.customer_phone}`} data-testid="call-customer"><Phone />{t("call")}</a></Button>
              <Button asChild variant="secondary" size="sm"><a href={nav.google} target="_blank" rel="noopener"><Navigation />Maps</a></Button>
              <Button asChild variant="secondary" size="sm"><a href={nav.waze} target="_blank" rel="noopener"><MapPin />Waze</a></Button>
            </div>
          </>
        )}

        <div className="mt-3 space-y-2">
          {!o.mine && ACTIVE.includes(o.status) && <Button className="w-full" disabled={pending} onClick={() => act(driverClaim(o.id), t("claimed"))}><Bike />{t("claim")}</Button>}
          {o.mine && ["accepted", "preparing", "ready"].includes(o.status) && (
            <>
              {o.status !== "ready" && <p className="text-xs text-fg-muted">{t("waitReady")}</p>}
              <Button className="w-full" disabled={pending} data-testid="pickup-btn"
                onClick={() => { if (confirm(t("pickupConfirm", { food: money(o.food) }))) act(driverSetStatus(o.id, "out_for_delivery"), t("onTheWay")); }}>
                <Bike />{t("pickup", { food: money(o.food) })}
              </Button>
            </>
          )}
          {o.mine && o.status === "out_for_delivery" && failing !== o.id && (
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <Button disabled={pending} data-testid="delivered-btn" onClick={() => { if (confirm(t("deliveredConfirm", { total: money(o.total), mine: money(o.driver_fee) }))) act(driverSetStatus(o.id, "delivered"), t("deliveredDone")); }}><Check />{t("delivered", { total: money(o.total) })}</Button>
              <Button variant="secondary" disabled={pending} data-testid="failed-btn" onClick={() => setFailing(o.id)}><X />{t("failed")}</Button>
            </div>
          )}
          {failing === o.id && (
            <div className="space-y-2 rounded-2xl border border-danger-500/30 bg-danger-50 p-3 dark:bg-danger-500/10">
              <p className="text-sm font-medium">{t("failTitle")}</p>
              {FAIL_REASONS.map((r) => (
                <label key={r} className="flex items-center gap-2 text-sm"><input type="radio" name={`r-${o.id}`} checked={reason === r} onChange={() => setReason(r)} />{t(`reasons.${r}`)}</label>
              ))}
              <input className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm" placeholder={t("failNote")} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
              <p className="text-xs text-fg-muted">{t("failMoney", { food: money(o.food), half: money(o.half_fee) })}</p>
              <div className="flex gap-2">
                <Button variant="danger" className="flex-1" disabled={pending} data-testid="confirm-failed" onClick={() => act(driverSetStatus(o.id, "failed", reason, note), t("failedDone"))}>{t("confirmFailed")}</Button>
                <Button variant="ghost" onClick={() => setFailing(null)}>{t("back")}</Button>
              </div>
            </div>
          )}
          {o.status === "failed" && <p className="text-xs text-fg-muted">{o.refunded ? t("refunded", { food: money(o.driver_refund + o.compensation) }) : t("refundDue", { food: money(o.driver_refund), half: money(o.compensation), total: money(o.driver_refund + o.compensation) })}</p>}
        </div>
      </article>
    );
  };

  return (
    <div className="mx-auto min-h-dvh max-w-lg space-y-5 px-4 pb-16 pt-5">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {!driverOnly && <Link href="/dashboard/menu" aria-label={t("back")} className="grid size-9 place-items-center rounded-full border border-border"><ArrowLeft className="size-4 rtl:rotate-180" /></Link>}
          <div><h1 className="text-xl font-semibold">{t("title")}</h1><p className="text-sm text-fg-muted">{merchantName}</p></div>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" aria-label={t("refresh")} onClick={() => start(load)}><RefreshCw /></Button>
          {driverOnly && <Button variant="ghost" size="sm" aria-label={t("signOut")} onClick={() => start(() => signOut())}><LogOut /></Button>}
        </div>
      </header>

      {onTheWay.length > 0 && (
        <p data-testid="share-status" className={cn("flex items-center gap-2 rounded-2xl p-3 text-sm", share === "denied" ? "bg-danger-50 text-danger-700" : "bg-info-50 text-info-700")}>
          <LocateFixed className="size-4" />{share === "denied" ? t("shareDenied") : share === "on" ? t("sharing") : t("shareStarting")}
        </p>
      )}

      {!board ? <div className="skeleton h-40 rounded-3xl" /> : !board.ok ? <p className="text-sm text-fg-muted">{t("errors.forbidden")}</p> : (
        <>
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-fg-muted">{t("mine")} {mine.length ? `(${mine.length})` : ""}</h2>
            {mine.length ? mine.map(card) : <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-fg-muted">{t("noneMine")}</p>}
          </section>
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-fg-muted">{t("available")} {open.length ? `(${open.length})` : ""}</h2>
            {open.length ? open.map(card) : <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-fg-muted">{t("noneAvailable")}</p>}
          </section>
          {done.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-fg-muted">{t("today")}</h2>
              {done.map(card)}
            </section>
          )}
          {board.merchant.phone && <Button asChild variant="secondary" className="w-full"><a href={`tel:${board.merchant.phone}`}><Phone />{t("callRestaurant")}</a></Button>}
        </>
      )}
    </div>
  );
}
