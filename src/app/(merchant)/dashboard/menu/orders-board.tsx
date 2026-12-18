"use client";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Bell, BellRing, Bike, Check, Phone, Receipt, ShoppingBag, Volume2, X } from "lucide-react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatCard } from "@/components/ui/stat-card";
import { cn } from "@/lib/utils";
import { closeCall, payTable, setOrderStatus } from "@/features/menu/actions";
import { assignDriver, setOnlineStatus } from "@/features/menu/online-actions";
import { formatTnd, nextStatus, openTables, pickText, tableBill, type I18nText, type OrderStatus } from "@/lib/menu/core";
import { FAIL_REASONS, ONLINE_OPEN, feeShares, nextOnlineStatus, type OnlineKind, type OnlineStatus, type OrderKind } from "@/lib/menu/delivery";
import { LiveMap, type MapPin } from "@/components/maps";

type Item = { dish_key: string; name: I18nText; qty: number; unit_price_millimes: number; options: { name: I18nText }[]; position: number };
type Order = {
  id: string; number: number; table_no: number; notes: string | null; total_millimes: number; status: OrderStatus; created_at: string; items: Item[];
  kind: OrderKind; customer_name: string | null; customer_phone: string | null; address: string | null; address_notes: string | null;
  lat: number | null; lng: number | null; distance_km: number | null; food_millimes: number | null; delivery_fee_millimes: number; driver_id: string | null;
};
type Driver = { user_id: string; name: string; active_orders: number };
type Position = { order_id: string; driver_id: string; lat: number; lng: number; updated_at: string };
const anyStatus = (s: string) => s as OrderStatus;
type Call = { id: string; table_no: number; kind: "waiter" | "bill"; created_at: string };

const OPEN: string[] = ["new", "confirmed", "preparing", "served", ...ONLINE_OPEN];
const SOUND_KEY = "vayro:menu-sound";

/** Two short chimes for a new order, a double tap for a table call (Web Audio: no file to load). */
function chime(ctx: AudioContext, kind: "order" | "call") {
  const notes = kind === "order" ? [880, 1175, 1568] : [660, 660];
  notes.forEach((f, i) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = f; o.type = "sine"; o.connect(g); g.connect(ctx.destination);
    const t = ctx.currentTime + i * 0.18;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.start(t); o.stop(t + 0.17);
  });
}

/** The live service board: orders (new → confirmed at the table → kitchen → served), table calls and bills. */
export function OrdersBoard({ merchantId, orderingEnabled, online, store }: { merchantId: string; orderingEnabled: boolean; online: boolean; store: { lat: number; lng: number } | null }) {
  const t = useTranslations("tableMenu");
  const locale = useLocale();
  const [orders, setOrders] = useState<Order[]>([]);
  const [calls, setCalls] = useState<Call[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [kpi, setKpi] = useState({ count: 0, paid: 0 });
  const [live, setLive] = useState(false);
  const [view, setView] = useState<"orders" | "bills">("orders");
  const [soundOn, setSoundOn] = useState(false);
  const [, setTick] = useState(0);
  const [pending, start] = useTransition();
  const known = useRef<{ orders: Set<string>; calls: Set<string>; first: boolean }>({ orders: new Set(), calls: new Set(), first: true });
  const audio = useRef<AudioContext | null>(null);
  const soundRef = useRef(false);

  const load = useCallback(async () => {
    const supabase = createClient();
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const [o, c, k] = await Promise.all([
      supabase.from("menu_orders").select("id, number, table_no, notes, total_millimes, status, created_at, kind, customer_name, customer_phone, address, address_notes, lat, lng, distance_km, food_millimes, delivery_fee_millimes, driver_id, items:menu_order_items(dish_key, name, qty, unit_price_millimes, options, position)")
        .eq("merchant_id", merchantId).in("status", OPEN).order("created_at").limit(300),
      supabase.from("menu_calls").select("id, table_no, kind, created_at").eq("merchant_id", merchantId).eq("done", false).order("created_at"),
      supabase.from("menu_orders").select("status, total_millimes").eq("merchant_id", merchantId).gte("created_at", since).limit(2000),
    ]);
    if (o.error || c.error) return;
    const [d, p] = await Promise.all([
      supabase.rpc("menu_drivers", { p_merchant_id: merchantId }),
      supabase.from("menu_driver_positions").select("order_id, driver_id, lat, lng, updated_at").eq("merchant_id", merchantId),
    ]);
    if (!d.error) setDrivers((d.data ?? []) as Driver[]);
    if (!p.error) setPositions((p.data ?? []) as Position[]);
    const os = (o.data as unknown as Order[]).map((x) => ({ ...x, items: [...(x.items ?? [])].sort((a, b) => a.position - b.position) }));
    const cs = c.data as Call[];
    // a sound for what arrived since the last look (not for what was already there when the page opened)
    let ding: "order" | "call" | null = null;
    for (const x of os) if (!known.current.orders.has(x.id)) { known.current.orders.add(x.id); if (!known.current.first && x.status === "new") ding = "order"; }
    for (const x of cs) if (!known.current.calls.has(x.id)) { known.current.calls.add(x.id); if (!known.current.first) ding = ding ?? "call"; }
    known.current.first = false;
    if (ding) {
      navigator.vibrate?.([80, 60, 80]);
      if (soundRef.current && audio.current) { try { chime(audio.current, ding); } catch { /* audio blocked */ } }
    }
    setOrders(os); setCalls(cs);
    const day = (k.data ?? []) as { status: string; total_millimes: number }[];
    setKpi({ count: day.filter((x) => !["cancelled", "rejected"].includes(x.status)).length, paid: day.filter((x) => ["paid", "delivered", "picked_up"].includes(x.status)).reduce((s, x) => s + Number(x.total_millimes), 0) });
  }, [merchantId]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(timer); timer = setTimeout(load, 250); };
    const supabase = createClient();
    const channel = supabase.channel(`menu:${merchantId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "menu_orders", filter: `merchant_id=eq.${merchantId}` }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "menu_calls", filter: `merchant_id=eq.${merchantId}` }, soon)
      // the drivers move on the map without reloading the whole board
      .on("postgres_changes", { event: "*", schema: "public", table: "menu_driver_positions", filter: `merchant_id=eq.${merchantId}` }, (e) => {
        const row = (e.new ?? {}) as Partial<Position>, old = (e.old ?? {}) as Partial<Position>;
        setPositions((ps) => e.eventType === "DELETE" ? ps.filter((x) => x.order_id !== old.order_id)
          : [...ps.filter((x) => x.order_id !== row.order_id), row as Position]);
      })
      .subscribe((status) => setLive(status === "SUBSCRIBED"));
    const first = setTimeout(load, 0);
    // safety net if the live connection drops
    const poll = setInterval(() => { if (document.visibilityState === "visible") load(); }, 15_000);
    const clock = setInterval(() => setTick((n) => n + 1), 30_000);
    return () => { clearTimeout(timer); clearTimeout(first); clearInterval(poll); clearInterval(clock); supabase.removeChannel(channel); };
  }, [merchantId, load]);

  useEffect(() => {
    const n = orders.filter((o) => o.status === "new").length + calls.length;
    const base = document.title.replace(/^\(\d+\) /, "");
    document.title = n ? `(${n}) ${base}` : base;
  }, [orders, calls]);

  useEffect(() => {
    let saved = false;
    try { saved = localStorage.getItem(SOUND_KEY) === "1"; } catch { /* private mode */ }
    if (!saved) return;
    // browsers only start audio after a tap: arm it on the first one
    const arm = () => { enableSound(false); window.removeEventListener("pointerdown", arm); };
    window.addEventListener("pointerdown", arm);
    return () => window.removeEventListener("pointerdown", arm);
  }, []);

  function enableSound(test = true) {
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audio.current = audio.current ?? new Ctx();
      void audio.current.resume();
      if (test) chime(audio.current, "order");
      soundRef.current = true; setSoundOn(true);
      localStorage.setItem(SOUND_KEY, "1");
    } catch { /* no audio on this device */ }
  }

  const run = (p: Promise<{ ok: boolean; error?: string }>, okMsg?: string) => start(async () => {
    const r = await p;
    if (r.ok) { if (okMsg) toast.success(okMsg); } else toast.error(t(`errors.${r.error}` as "errors.generic"));
    await load();
  });

  const money = (m: number) => `${formatTnd(m)} TND`;
  const ago = (iso: string) => { const m = Math.floor((Date.now() - Date.parse(iso)) / 60_000); return m < 1 ? t("board.justNow") : t("board.minutesAgo", { n: m }); };
  const L = (x: I18nText) => pickText(x, locale);
  const cols = {
    new: orders.filter((o) => o.status === "new"),
    kitchen: orders.filter((o) => ["confirmed", "preparing", "accepted"].includes(o.status)),
    served: orders.filter((o) => ["served", "ready", "out_for_delivery"].includes(o.status)),
  };
  const tables = openTables(orders.filter((o) => o.kind === "table"));
  const onTheWay = orders.filter((o) => o.kind === "delivery" && o.status === anyStatus("out_for_delivery"));
  const driverName = (id: string | null) => drivers.find((d) => d.user_id === id)?.name ?? t("board.online.driver");
  const mapPins: MapPin[] = [
    ...(store ? [{ id: "store", kind: "store" as const, lat: store.lat, lng: store.lng }] : []),
    ...onTheWay.flatMap((o) => (o.lat != null && o.lng != null ? [{ id: `home-${o.id}`, kind: "home" as const, lat: o.lat, lng: o.lng, label: `#${o.number} · ${o.customer_name ?? ""}` }] : [])),
    ...positions.filter((p) => onTheWay.some((o) => o.id === p.order_id)).map((p) => ({ id: `drv-${p.order_id}`, kind: "driver" as const, lat: p.lat, lng: p.lng, label: `${driverName(p.driver_id)} · #${orders.find((o) => o.id === p.order_id)?.number ?? ""}` })),
  ];

  const onlineCard = (o: Order) => {
    const kind = o.kind as OnlineKind, st = o.status as unknown as OnlineStatus;
    const next = nextOnlineStatus(kind, st);
    const needsDriver = kind === "delivery" && next === "out_for_delivery" && !o.driver_id;
    const canAssign = kind === "delivery" && ["new", "accepted", "preparing", "ready"].includes(st);
    const fail = () => {
      const reason = prompt(`${t("board.online.failPrompt")}\n${FAIL_REASONS.map((r, i) => `${i + 1}. ${t(`board.online.reasons.${r}`)}`).join("\n")}`, "1");
      const r = reason ? FAIL_REASONS[Number(reason) - 1] : undefined;
      if (r) run(setOnlineStatus(o.id, "failed", r));
    };
    return (
      <article key={o.id} data-testid="menu-order" data-kind={kind} className={cn("rounded-2xl border bg-surface p-4 shadow-xs", st === "new" ? "border-lime-400 ring-2 ring-lime-300/60" : "border-border")}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Badge tone={kind === "delivery" ? "info" : "warning"}>{kind === "delivery" ? <Bike /> : <ShoppingBag />}{t(`board.online.${kind}`)}</Badge>
            <span className="font-semibold" dir="ltr">#{o.number}</span>
          </div>
          <span className="text-xs text-fg-muted">{ago(o.created_at)}</span>
        </div>
        <div className="mt-2 text-sm">
          <div className="font-medium">{o.customer_name}</div>
          {o.customer_phone && <a href={`tel:${o.customer_phone}`} className="inline-flex items-center gap-1 text-xs text-fg-muted hover:text-fg" dir="ltr"><Phone className="size-3" />{o.customer_phone}</a>}
          {kind === "delivery" && <p className="mt-1 text-xs text-fg-muted">{[o.address, o.address_notes].filter(Boolean).join(" · ") || t("board.online.pinOnly")}{o.distance_km != null ? ` · ${o.distance_km} km` : ""}</p>}
        </div>
        <ul className="mt-3 space-y-1.5 text-sm">
          {o.items.map((i, k) => (
            <li key={k}>
              <span className="font-semibold">{i.qty} ×</span> {L(i.name) || i.dish_key}
              {i.options?.length > 0 && <div className="mt-0.5 flex flex-wrap gap-1">{i.options.map((x, j) => <span key={j} className="rounded-md bg-surface-sunken px-1.5 py-0.5 text-xs text-fg-muted">{L(x.name)}</span>)}</div>}
            </li>
          ))}
        </ul>
        {o.notes && <p className="mt-2 rounded-lg bg-warning-50 px-2.5 py-1.5 text-xs text-warning-700 dark:bg-warning-500/15 dark:text-warning-500">📝 {o.notes}</p>}
        <div className="mt-3 flex items-center justify-between text-xs text-fg-muted">
          <span>{t(`board.online.statuses.${st}`)}</span>
          <span className="font-medium text-fg" dir="ltr">{money(o.total_millimes)}{o.delivery_fee_millimes > 0 && <span className="ms-1 font-normal text-fg-muted">({t("board.online.feeIncl", { fee: formatTnd(o.delivery_fee_millimes) })})</span>}</span>
        </div>
        {o.delivery_fee_millimes > 0 && st !== "failed" && (() => { const sh = feeShares(o.delivery_fee_millimes); return <p className="mt-1 text-end text-xs text-fg-muted" data-testid="fee-split">{t("board.online.feeSplit", { driver: formatTnd(sh.driver), resto: formatTnd(sh.restaurant) })}</p>; })()}
        {canAssign && (
          <select aria-label={t("board.online.assign")} data-testid="assign-driver" className="mt-3 h-9 w-full rounded-lg border border-border-strong bg-surface px-2 text-sm" disabled={pending}
            value={o.driver_id ?? ""} onChange={(e) => run(assignDriver(o.id, e.target.value || null))}>
            <option value="">{drivers.length ? t("board.online.noDriver") : t("board.online.noDrivers")}</option>
            {drivers.map((d) => <option key={d.user_id} value={d.user_id}>{d.name}{d.active_orders ? ` (${d.active_orders})` : ""}</option>)}
          </select>
        )}
        {kind === "delivery" && st === "out_for_delivery" && <p className="mt-2 text-xs text-fg-muted"><Bike className="me-1 inline size-3" />{driverName(o.driver_id)}{positions.some((p) => p.order_id === o.id) ? ` · ${t("board.online.sharing")}` : ""}</p>}
        <div className="mt-3 flex gap-2">
          {st === "new" ? (
            <>
              <Button size="sm" className="flex-1" disabled={pending} onClick={() => run(setOnlineStatus(o.id, "accepted"))}><Check />{t("board.online.accept")}</Button>
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => { const why = prompt(t("board.online.rejectPrompt")); if (why !== null) run(setOnlineStatus(o.id, "rejected", null, why)); }}><X />{t("board.online.reject")}</Button>
            </>
          ) : st === "out_for_delivery" ? (
            <>
              <Button size="sm" className="flex-1" disabled={pending} onClick={() => run(setOnlineStatus(o.id, "delivered"))}><Check />{t("board.online.next.delivered")}</Button>
              <Button size="sm" variant="ghost" disabled={pending} onClick={fail}><X />{t("board.online.failed")}</Button>
            </>
          ) : next && (
            <>
              <Button size="sm" className="flex-1" disabled={pending || needsDriver} title={needsDriver ? t("board.online.needDriver") : undefined}
                onClick={() => run(setOnlineStatus(o.id, next as "ready"))}><Check />{t(`board.online.next.${next}` as "board.online.next.ready")}</Button>
              <Button size="sm" variant="ghost" aria-label={t("board.cancel")} disabled={pending} onClick={() => { if (confirm(t("board.cancelConfirm"))) run(setOnlineStatus(o.id, "cancelled")); }}><X /></Button>
            </>
          )}
        </div>
      </article>
    );
  };

  const card = (o: Order) => {
    if (o.kind !== "table") return onlineCard(o);
    const next = nextStatus(o.status);
    return (
      <article key={o.id} data-testid="menu-order" className={cn("rounded-2xl border bg-surface p-4 shadow-xs", o.status === "new" ? "border-lime-400 ring-2 ring-lime-300/60" : "border-border")}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2"><Badge tone="ink">{t("board.table", { n: o.table_no })}</Badge><span className="font-semibold" dir="ltr">#{o.number}</span></div>
          <span className="text-xs text-fg-muted">{ago(o.created_at)}</span>
        </div>
        <ul className="mt-3 space-y-1.5 text-sm">
          {o.items.map((i, k) => (
            <li key={k}>
              <span className="font-semibold">{i.qty} ×</span> {L(i.name) || i.dish_key}
              {i.options?.length > 0 && <div className="mt-0.5 flex flex-wrap gap-1">{i.options.map((x, j) => <span key={j} className="rounded-md bg-surface-sunken px-1.5 py-0.5 text-xs text-fg-muted">{L(x.name)}</span>)}</div>}
            </li>
          ))}
        </ul>
        {o.notes && <p className="mt-2 rounded-lg bg-warning-50 px-2.5 py-1.5 text-xs text-warning-700 dark:bg-warning-500/15 dark:text-warning-500">📝 {o.notes}</p>}
        <div className="mt-3 flex items-center justify-between text-xs text-fg-muted"><span>{t(`board.statuses.${o.status}`)}</span><span className="font-medium text-fg" dir="ltr">{money(o.total_millimes)}</span></div>
        {next && next !== "paid" && (
          <div className="mt-3 flex gap-2">
            <Button size="sm" className="flex-1" disabled={pending} onClick={() => run(setOrderStatus(o.id, next as "confirmed"))}><Check />{t(`board.next.${next}` as "board.next.confirmed")}</Button>
            {(o.status === "new" || o.status === "confirmed") && (
              <Button size="sm" variant="ghost" aria-label={t("board.cancel")} disabled={pending} onClick={() => { if (confirm(t("board.cancelConfirm"))) run(setOrderStatus(o.id, "cancelled")); }}><X /></Button>
            )}
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="space-y-5">
      {!online ? <p className="rounded-xl bg-warning-50 p-3 text-sm text-warning-700 dark:bg-warning-500/15 dark:text-warning-500">{t("board.menuOff")}</p>
        : !orderingEnabled && <p className="rounded-xl bg-warning-50 p-3 text-sm text-warning-700 dark:bg-warning-500/15 dark:text-warning-500">{t("board.orderingOff")}</p>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-fg-muted">
          <span className={cn("size-2.5 rounded-full", live ? "bg-success-500 shadow-[0_0_0_4px] shadow-success-500/20" : "bg-warning-500")} />
          {live ? t("board.live") : t("board.connecting")}
        </div>
        <Button variant={soundOn ? "secondary" : "accent"} size="sm" onClick={() => enableSound()}>{soundOn ? <Volume2 /> : <BellRing />}{soundOn ? t("board.soundIsOn") : t("board.soundOn")}</Button>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <StatCard label={t("board.kpiOrders")} value={kpi.count} />
        <StatCard label={t("board.kpiPaid")} value={<span dir="ltr">{money(kpi.paid)}</span>} />
        <StatCard label={t("board.kpiTables")} value={tables.length} />
      </div>

      {onTheWay.length > 0 && (
        <section aria-label={t("board.online.mapTitle")} className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><Bike className="size-4" />{t("board.online.mapTitle")}</h2>
          <div className="h-72 overflow-hidden rounded-2xl border border-border" data-testid="drivers-map">
            <LiveMap center={store ?? { lat: mapPins[0]?.lat ?? 36.8065, lng: mapPins[0]?.lng ?? 10.1815 }} pins={mapPins} fitKey={onTheWay.map((o) => o.id).join(",")} />
          </div>
        </section>
      )}

      {calls.length > 0 && (
        <section aria-label={t("board.calls")} className="space-y-2">
          {calls.map((c) => (
            <div key={c.id} data-testid="menu-call" className={cn("flex items-center justify-between gap-3 rounded-2xl border p-3 text-sm font-medium", c.kind === "bill" ? "border-success-500/40 bg-success-50 text-success-700 dark:bg-success-500/15" : "border-warning-500/40 bg-warning-50 text-warning-700 dark:bg-warning-500/15")}>
              <span className="flex items-center gap-2">{c.kind === "bill" ? <Receipt className="size-4" /> : <Bell className="size-4" />}
                {c.kind === "bill" ? t("board.billCall", { n: c.table_no }) : t("board.waiterCall", { n: c.table_no })}
                <span className="text-xs font-normal opacity-75">· {ago(c.created_at)}</span></span>
              <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(closeCall(c.id))}>{t("board.done")}</Button>
            </div>
          ))}
        </section>
      )}

      <div className="flex gap-1 rounded-xl bg-surface-muted p-1 text-sm sm:w-fit">
        {(["orders", "bills"] as const).map((v) => (
          <button key={v} onClick={() => setView(v)} className={cn("flex-1 rounded-lg px-4 py-2 font-medium", view === v ? "bg-surface shadow-sm" : "text-fg-muted")}>
            {t(v === "orders" ? "board.ordersTab" : "board.billsTab")}
            {v === "orders" && cols.new.length > 0 && <span className="ms-1.5 rounded-full bg-lime-300 px-1.5 text-xs text-ink-900">{cols.new.length}</span>}
            {v === "bills" && tables.length > 0 && <span className="ms-1.5 rounded-full bg-ink-900 px-1.5 text-xs text-white">{tables.length}</span>}
          </button>
        ))}
      </div>

      {view === "orders" ? (
        <div className="grid gap-4 lg:grid-cols-3">
          {([["new", "board.colNew"], ["kitchen", "board.colKitchen"], ["served", "board.colReady"]] as const).map(([k, label]) => (
            <section key={k} className="space-y-3 rounded-2xl bg-surface-muted p-3">
              <h2 className="flex items-center justify-between px-1 text-sm font-semibold">{t(label)}<span className="text-fg-muted">{cols[k].length || ""}</span></h2>
              {cols[k].length ? cols[k].map(card) : <p className="px-1 py-6 text-center text-sm text-fg-muted">{t("board.none")}</p>}
            </section>
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {!tables.length && <p className="col-span-full py-10 text-center text-sm text-fg-muted">{t("board.billsEmpty")}</p>}
          {tables.map((n) => {
            const b = tableBill(orders, n, locale as "fr");
            const wants = calls.some((c) => c.kind === "bill" && c.table_no === n);
            return (
              <article key={n} data-testid="menu-bill" className="rounded-2xl border border-border bg-surface p-4">
                <div className="flex items-center justify-between"><h3 className="font-semibold">{t("board.table", { n })}</h3>{wants && <Badge tone="success"><Receipt />{t("board.wantsBill")}</Badge>}</div>
                <ul className="mt-3 space-y-1.5 text-sm">
                  {b.lines.map((l, i) => (
                    <li key={i} className="flex justify-between gap-3"><span>{l.qty} × {l.name}{l.opts && <span className="block text-xs text-fg-muted">{l.opts}</span>}</span><span dir="ltr" className="shrink-0">{formatTnd(l.total)}</span></li>
                  ))}
                </ul>
                <div className="mt-3 flex justify-between border-t border-border pt-3 font-semibold"><span>{t("board.total")}</span><span dir="ltr">{money(b.total)}</span></div>
                <Button className="mt-3 w-full" disabled={pending} onClick={() => { if (confirm(t("board.payConfirm", { n, amount: money(b.total) }))) run(payTable(n), t("board.paidDone", { n })); }}><Check />{t("board.markPaid")}</Button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
