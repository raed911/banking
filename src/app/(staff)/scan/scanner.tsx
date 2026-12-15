"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ArrowLeft, Camera, Minus, Plus, TicketPlus, Check, Flashlight, Gift, HandHeart, Keyboard, Loader2, MapPin, ScanLine, Ticket, X } from "lucide-react";
import type QrScannerType from "qr-scanner";
import { applyCoupon, earn, redeem, resolveCard, type OpResult, type ScannedCard } from "@/features/loyalty/actions";
import { giveCoupon, listGiftableCoupons, previewWalletCoupon, redeemWalletCoupon, type GiftableCoupon, type WalletCouponPreview } from "@/features/coupons/wallet-actions";
import { lookupGiftsByPhone, previewGiftCard, redeemGiftCard, type GiftPreview } from "@/features/gift-cards/actions";
import { parseGiftCode } from "@/lib/gift-cards/format";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";

type Feedback = { tone: "success" | "error"; text: string; sub?: string } | null;
const LOCATION_KEY = "vayro.scan.location";

export function Scanner({ merchantName, locations, permissions }: { merchantName: string; locations: { id: string; name: string }[]; permissions: string[] }) {
  const t = useTranslations("scan");
  const tw = useTranslations("scan.wc");
  const tg = useTranslations("scan.gift");
  const format = useFormatter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const scannerRef = useRef<QrScannerType | null>(null);
  const busy = useRef(false);
  const [mode, setMode] = useState<"camera" | "manual" | "coupon">("camera");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torch, setTorch] = useState<{ available: boolean; on: boolean }>({ available: false, on: false });
  const [cards, setCards] = useState<ScannedCard[] | null>(null);
  const [card, setCard] = useState<ScannedCard | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [manual, setManual] = useState("");
  const [purchase, setPurchase] = useState("");
  const [coupon, setCoupon] = useState("");
  const [qty, setQty] = useState(1);
  const [walletCoupon, setWalletCoupon] = useState<WalletCouponPreview | null>(null);
  const [giftCard, setGiftCard] = useState<GiftPreview | null>(null);
  const [gifts, setGifts] = useState<GiftPreview[]>([]);
  const [giftPhone, setGiftPhone] = useState("");
  const [gift, setGift] = useState<{ list: GiftableCoupon[] | null; couponId: string; days: number; done: { name: string; qr: string } | null } | null>(null);
  const [pending, start] = useTransition();
  const [locationId, setLocationId] = useState<string | null>(() => {
    if (locations.length === 1) return locations[0]!.id;
    try { const saved = typeof window !== "undefined" ? localStorage.getItem(LOCATION_KEY) : null; return saved && locations.some((l) => l.id === saved) ? saved : null; } catch { return null; }
  });

  const errorText = useCallback((r: { error: string; meta?: Record<string, unknown> }) => {
    const m = r.meta ?? {};
    if (r.error === "cooldown" && m.retry_at) return t("errors.cooldown", { time: format.dateTime(new Date(String(m.retry_at)), { timeStyle: "short" }) });
    if (r.error === "max_per_transaction") return t("errors.max_per_transaction", { max: Number(m.max ?? 0) });
    if (r.error === "daily_limit" && m.max != null) return t("errors.daily_limit", { max: Number(m.max) });
    return t.has(`errors.${r.error}`) ? t(`errors.${r.error}` as "errors.generic") : t("errors.generic");
  }, [t, format]);

  const openGift = useCallback((g: GiftPreview) => { setGiftCard(g); setGiftPhone(g.verifiedPhone ?? ""); setFeedback(null); }, []);

  const lookup = useCallback((value: string) => {
    if (busy.current) return;
    busy.current = true;
    setFeedback(null);
    start(async () => {
      if (value.startsWith("VYC.")) {
        const w = await previewWalletCoupon(value.slice(4));
        busy.current = false;
        if (!w.ok) { setFeedback({ tone: "error", text: errorText(w) }); navigator.vibrate?.(200); return; }
        scannerRef.current?.stop();
        navigator.vibrate?.(40);
        setWalletCoupon(w.coupon);
        return;
      }
      if (parseGiftCode(value)) {
        const gc = await previewGiftCard(value);
        busy.current = false;
        if (!gc.ok) { setFeedback({ tone: "error", text: errorText(gc) }); navigator.vibrate?.(200); return; }
        scannerRef.current?.stop();
        navigator.vibrate?.(40);
        openGift(gc.gift);
        return;
      }
      // a typed phone number may also hold gift cards (the number is then already checked)
      const [r, phoneGifts] = await Promise.all([resolveCard(value), /^[+\d\s().-]{8,20}$/.test(value.trim()) ? lookupGiftsByPhone(value).catch(() => [] as GiftPreview[]) : Promise.resolve([] as GiftPreview[])]);
      busy.current = false;
      if (!r.ok && !phoneGifts.length) { setFeedback({ tone: "error", text: errorText(r) }); navigator.vibrate?.(200); return; }
      scannerRef.current?.stop();
      navigator.vibrate?.(40);
      if (!r.ok) { if (phoneGifts.length === 1) openGift(phoneGifts[0]!); else { setGifts(phoneGifts); setCards([]); } return; }
      setGifts(phoneGifts);
      if (r.cards.length === 1 && !phoneGifts.length) setCard(r.cards[0]!); else setCards(r.cards);
    });
  }, [errorText, openGift]);

  // camera lifecycle
  useEffect(() => {
    if (mode !== "camera" || card || cards || walletCoupon || giftCard) return;
    let cancelled = false;
    (async () => {
      const { default: QrScanner } = await import("qr-scanner");
      if (cancelled || !videoRef.current) return;
      if (!(await QrScanner.hasCamera())) { setCameraError(t("noCamera")); return; }
      const scanner = new QrScanner(videoRef.current, (res) => lookup(res.data), { preferredCamera: "environment", maxScansPerSecond: 4, returnDetailedScanResult: true });
      scannerRef.current = scanner;
      try {
        await scanner.start();
        setCameraError(null);
        setTorch({ available: await scanner.hasFlash(), on: false });
      } catch {
        setCameraError(t("cameraDenied"));
      }
    })();
    return () => { cancelled = true; scannerRef.current?.destroy(); scannerRef.current = null; };
  }, [mode, card, cards, walletCoupon, giftCard, lookup, t]);

  function reset() { setCard(null); setCards(null); setPurchase(""); setCoupon(""); setQty(1); setFeedback(null); setWalletCoupon(null); setGift(null); setGiftCard(null); setGifts([]); setGiftPhone(""); }

  function run(op: () => Promise<OpResult>, success: (d: Record<string, unknown>) => Feedback) {
    start(async () => {
      const r = await op();
      if (!r.ok) { setFeedback({ tone: "error", text: errorText(r) }); navigator.vibrate?.([80, 60, 80]); return; }
      navigator.vibrate?.(60);
      setFeedback(success(r.data));
      if (typeof r.data.balance === "number") { const b = r.data.balance as number; setCard((cur) => cur && { ...cur, balance: b }); }
    });
  }

  const pointsPreview = card?.program.type === "points" && purchase ? Math.floor(Number(purchase.replace(",", ".")) * Number(card.program.points_per_unit ?? 0)) : 0;
  // a stamps/visits card stops at the required number: the reward brings it back to 0
  const stampsLeft = card && card.program.type !== "points" && card.program.stamps_required ? card.program.stamps_required - card.balance : Infinity;
  const cardFull = stampsLeft <= 0;
  const maxQty = Math.max(1, Math.min(card?.program.max_earn_per_transaction ?? 1, 50, stampsLeft));

  return (
    <div className="fixed inset-0 flex flex-col bg-ink-950 text-white">
      <header className="relative z-10 flex items-center justify-between px-4 pb-3 pt-[max(env(safe-area-inset-top),1rem)]">
        <Link href="/dashboard" className="flex items-center gap-1.5 text-sm text-ink-300 hover:text-white"><ArrowLeft className="size-4 rtl:rotate-180" />{t("back")}</Link>
        <span className="truncate px-3 text-sm font-semibold">{merchantName}</span>
        {locations.length > 1 ? (
          <label className="flex items-center gap-1 text-xs text-ink-300">
            <MapPin className="size-3.5" />
            <select value={locationId ?? ""} onChange={(e) => { setLocationId(e.target.value || null); try { localStorage.setItem(LOCATION_KEY, e.target.value); } catch {} }} className="max-w-[120px] bg-transparent text-white outline-none" aria-label={t("location")}>
              <option value="" className="text-ink-900">{t("location")}</option>
              {locations.map((l) => <option key={l.id} value={l.id} className="text-ink-900">{l.name}</option>)}
            </select>
          </label>
        ) : <span className="w-10" />}
      </header>

      {/* camera / manual */}
      <div className="relative flex-1 overflow-hidden">
        {mode === "camera" ? (
          <>
            <video ref={videoRef} className="absolute inset-0 size-full object-cover" playsInline muted />
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <div className="relative size-[min(72vw,300px)]">
                <div className="absolute inset-0 rounded-[32px] shadow-[0_0_0_100vmax_rgb(10_15_28/0.62)]" />
                {["top-0 start-0 border-t-4 border-s-4 rounded-tl-[32px] rtl:rounded-tl-none rtl:rounded-tr-[32px]", "top-0 end-0 border-t-4 border-e-4 rounded-tr-[32px] rtl:rounded-tr-none rtl:rounded-tl-[32px]", "bottom-0 start-0 border-b-4 border-s-4 rounded-bl-[32px] rtl:rounded-bl-none rtl:rounded-br-[32px]", "bottom-0 end-0 border-b-4 border-e-4 rounded-br-[32px] rtl:rounded-br-none rtl:rounded-bl-[32px]"].map((c) => (
                  <span key={c} className={cn("absolute size-12 border-lime-300", c)} />
                ))}
                <span className="absolute inset-x-6 top-1/2 h-0.5 animate-pulse bg-lime-300/80 shadow-[0_0_20px_4px_rgb(198_243_107/0.5)]" />
              </div>
            </div>
            <p className="absolute inset-x-0 bottom-28 px-6 text-center text-sm text-ink-200">{cameraError ?? t("aim")}</p>
            {torch.available && (
              <button onClick={async () => { await scannerRef.current?.toggleFlash(); setTorch((s) => ({ ...s, on: !s.on })); }} className={cn("absolute end-4 top-4 grid size-11 place-items-center rounded-full backdrop-blur", torch.on ? "bg-lime-300 text-ink-900" : "bg-white/10")} aria-label={t("torch")}><Flashlight className="size-5" /></button>
            )}
          </>
        ) : mode === "coupon" ? (
          <form onSubmit={(e) => { e.preventDefault(); if (coupon.trim().length >= 3) run(() => applyCoupon(null, coupon, crypto.randomUUID(), locationId), (d) => { setCoupon(""); return { tone: "success", text: t("success.coupon", { coupon: String(d.coupon) }) }; }); }} className="mx-auto flex h-full max-w-md flex-col justify-center gap-4 px-6">
            <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-white/5 text-lime-300"><Ticket className="size-7" /></div>
            <p className="text-center text-sm text-ink-300">{t("couponNoCardHint")}</p>
            <Input value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} autoFocus dir="ltr" aria-label={t("coupon")} className="h-14 border-white/10 bg-white/5 text-center font-mono text-lg uppercase tracking-widest text-white placeholder:text-ink-500" placeholder="CAFE20" />
            <Button type="submit" variant="accent" size="lg" loading={pending} disabled={coupon.trim().length < 3}>{t("applyCoupon")}</Button>
          </form>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); if (manual.trim()) lookup(manual); }} className="mx-auto flex h-full max-w-md flex-col justify-center gap-4 px-6">
            <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-white/5 text-lime-300"><Keyboard className="size-7" /></div>
            <p className="text-center text-sm text-ink-300">{t("manualHint")}</p>
            <Input value={manual} onChange={(e) => setManual(e.target.value)} autoFocus dir="ltr" className="h-14 border-white/10 bg-white/5 text-center text-lg tracking-widest text-white placeholder:text-ink-500" placeholder="AB23CD45EF" />
            <Button type="submit" variant="accent" size="lg" loading={pending}>{t("search")}</Button>
          </form>
        )}
        {feedback && !card && !giftCard && <div role="status" className={cn("absolute inset-x-4 top-4 animate-fade-up rounded-2xl px-4 py-3 text-sm font-medium shadow-lg", feedback.tone === "success" ? "bg-lime-300 text-ink-900" : "bg-danger-500")}>{feedback.text}</div>}
        {pending && !card && !giftCard && <div className="absolute inset-0 grid place-items-center bg-ink-950/40"><Loader2 className="size-8 animate-spin text-lime-300" /></div>}
      </div>

      {/* mode switch */}
      {!card && !walletCoupon && !giftCard && (
        <div className="relative z-10 flex flex-wrap justify-center gap-2 px-4 pb-[max(env(safe-area-inset-bottom),1.25rem)] pt-4">
          {(can(permissions, "coupons.redeem") ? (["camera", "manual", "coupon"] as const) : (["camera", "manual"] as const)).map((m) => (
            <button key={m} onClick={() => { setMode(m); setFeedback(null); setCoupon(""); }} className={cn("flex h-11 items-center gap-2 rounded-full px-4 text-sm font-medium transition", mode === m ? "bg-white text-ink-900" : "bg-white/10 text-white")}>
              {m === "camera" ? <Camera className="size-4" /> : m === "manual" ? <Keyboard className="size-4" /> : <Ticket className="size-4" />}{m === "coupon" ? t("couponNoCard") : t(m)}
            </button>
          ))}
        </div>
      )}

      {/* multiple cards for one phone number */}
      {cards && !card && !giftCard && (
        <Sheet onClose={reset} title={t("chooseCard")}>
          <div className="space-y-2">
            {gifts.map((g) => (
              <button key={g.serial} onClick={() => openGift(g)} className="flex w-full items-center justify-between gap-3 rounded-2xl border border-lime-400 bg-lime-50 p-4 text-start hover:bg-lime-100" data-testid="choose-gift">
                <span className="flex min-w-0 items-center gap-3"><HandHeart className="size-5 shrink-0 text-lime-700" /><span className="min-w-0"><span className="block truncate font-semibold">{tg("choose", { title: g.title })}</span><span className="text-sm text-fg-muted">{g.holder}</span></span></span>
                <span className="tabular shrink-0 font-semibold" dir="ltr">{g.amount ?? "🎁"}</span>
              </button>
            ))}
            {cards.map((c) => (
              <button key={c.id} onClick={() => setCard(c)} className="flex w-full items-center justify-between rounded-2xl border border-border p-4 text-start hover:bg-surface-muted">
                <span><span className="block font-semibold">{c.program.name}</span><span className="text-sm text-fg-muted">{c.customer.first_name} {c.customer.last_name ?? ""}</span></span>
                <span className="tabular text-lg font-semibold">{c.balance}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}

      {/* card actions */}
      {card && (
        <Sheet onClose={reset} title={`${card.customer.first_name} ${card.customer.last_name ?? ""}`.trim()}>
          <div className="space-y-5">
            <div className="flex items-end justify-between rounded-2xl bg-ink-900 p-5 text-white">
              <div><div className="text-xs text-ink-400">{card.program.name}</div><div className="mt-1 text-xs uppercase tracking-[0.14em] text-lime-300">{t("balance")}</div></div>
              <div className="font-display text-5xl leading-none tabular">{card.balance}{card.program.type !== "points" && <span className="text-2xl text-ink-400">/{card.program.stamps_required}</span>}</div>
            </div>
            {card.program.type !== "points" && (
              <div className="flex flex-wrap gap-1.5">{Array.from({ length: card.program.stamps_required ?? 10 }, (_, i) => <span key={i} className={cn("size-5 rounded-full border-2 transition", i < card.balance ? "border-lime-500 bg-lime-300" : "border-border-strong")} />)}</div>
            )}

            {feedback && (
              <div className={cn("flex animate-scale-in items-start gap-3 rounded-2xl p-4", feedback.tone === "success" ? "bg-lime-300 text-ink-900" : "bg-danger-50 text-danger-700")}>
                <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", feedback.tone === "success" ? "bg-ink-900 text-lime-300" : "bg-danger-500 text-white")}>{feedback.tone === "success" ? <Check className="size-4" /> : <X className="size-4" />}</span>
                <span><span className="block font-semibold">{feedback.text}</span>{feedback.sub && <span className="block text-sm opacity-80">{feedback.sub}</span>}</span>
              </div>
            )}

            {can(permissions, "cards.earn") && (card.program.type === "points" ? (
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Input value={purchase} onChange={(e) => setPurchase(e.target.value)} inputMode="decimal" placeholder={t("purchase")} className="h-14 text-lg" dir="ltr" />
                  {pointsPreview > 0 && <span className="absolute end-3 top-1/2 -translate-y-1/2 text-sm font-medium text-fg-muted">{t("pointsPreview", { points: pointsPreview })}</span>}
                </div>
                <Button size="xl" disabled={!pointsPreview} loading={pending} onClick={() => run(() => earn(card.id, crypto.randomUUID(), { purchaseTnd: Number(purchase.replace(",", ".")), locationId }), (d) => ({ tone: "success", text: t("success.earn", { amount: Number(d.amount) }) }))}>{t("addPoints")}</Button>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Input id="scan-amount" value={purchase} onChange={(e) => setPurchase(e.target.value.replace(/[^\d.,]/g, ""))} inputMode="decimal" placeholder={t("amountPaid")} aria-label={t("amountPaid")} className="h-12 pe-14 text-lg" dir="ltr" />
                  <span className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-sm font-medium text-fg-muted">TND</span>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-border p-2">
                  <Button type="button" variant="secondary" size="icon" className="size-11" aria-label={t("qtyLess")} disabled={qty <= 1} onClick={() => setQty((q) => Math.max(1, q - 1))}><Minus className="size-5" /></Button>
                  <div className="text-center"><div className="font-display text-3xl leading-none tabular" data-testid="scan-qty">{qty}</div><div className="mt-1 text-xs text-fg-muted">{card.program.type === "visits" ? t("qtyVisits") : t("qtyStamps")}</div></div>
                  <Button type="button" variant="secondary" size="icon" className="size-11" aria-label={t("qtyMore")} disabled={qty >= maxQty} onClick={() => setQty((q) => Math.min(maxQty, q + 1))}><Plus className="size-5" /></Button>
                </div>
                {maxQty <= 1 && can(permissions, "programs.manage") && <p className="text-xs text-fg-muted">{t("qtyHint")}</p>}
                {cardFull && <p className="rounded-2xl bg-lime-300/15 p-3 text-sm font-medium text-lime-300" data-testid="scan-card-full">{t("full")}</p>}
                <Button size="xl" variant="accent" className="h-16 w-full text-lg" loading={pending} disabled={cardFull} onClick={() => {
                  const paid = Number(purchase.replace(",", "."));
                  run(() => earn(card.id, crypto.randomUUID(), { amount: qty, locationId, ...(paid > 0 ? { purchaseTnd: paid } : {}) }), (d) => { setPurchase(""); setQty(1); const full = card.program.stamps_required != null && Number(d.balance) >= card.program.stamps_required;
                    return { tone: "success", text: t("success.earn", { amount: Number(d.amount) }), sub: [paid > 0 ? t("amountRecorded", { amount: paid.toFixed(3) }) : "", full ? t("success.fullSub") : ""].filter(Boolean).join(" · ") || undefined }; });
                }}>
                  <ScanLine className="!size-5" />{card.program.type === "visits" ? t("addVisit", { count: qty }) : t("addStamp", { count: qty })}
                </Button>
              </div>
            ))}

            {can(permissions, "rewards.redeem") && (
              <div>
                <h3 className="mb-2 text-sm font-semibold">{t("rewards")}</h3>
                {card.rewards.length === 0 ? <p className="text-sm text-fg-muted">{t("noRewards")}</p> : (
                  <ul className="space-y-2">
                    {card.rewards.map((r) => {
                      const ok = card.balance >= r.cost && (r.stock == null || r.stock > 0) && !r.claimed;
                      return (
                        <li key={r.id} className={cn("flex items-center gap-3 rounded-2xl border p-3", ok ? "border-lime-400 bg-lime-50" : "border-border opacity-60")}>
                          <Gift className="size-5 shrink-0 text-lime-700" />
                          <span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.name}</span><span className="text-xs text-fg-muted">{r.cost}{r.is_milestone && <> · 🎁 {r.claimed ? t("milestoneClaimed") : t("milestoneBadge")}</>}</span></span>
                          <Button size="sm" disabled={!ok || pending} onClick={() => run(() => redeem(card.id, r.id, crypto.randomUUID(), locationId), (d) => {
                            if (d.milestone) setCard((cur) => cur && { ...cur, rewards: cur.rewards.map((x) => (x.id === r.id ? { ...x, claimed: true } : x)) });
                            return { tone: "success", text: d.milestone ? t("success.milestone", { reward: r.name }) : t("success.redeem", { reward: r.name }), sub: d.redemption_code ? t("success.code", { code: String(d.redemption_code) }) : undefined };
                          })}>{t("redeem")}</Button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            {can(permissions, "coupons.redeem") && (
              <form onSubmit={(e) => { e.preventDefault(); if (coupon.trim()) run(() => applyCoupon(card.id, coupon, crypto.randomUUID(), locationId), (d) => ({ tone: "success", text: t("success.coupon", { coupon: String(d.coupon) }) })); }} className="flex gap-2">
                <Input value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} placeholder={t("coupon")} leading={<Ticket />} className="h-11 uppercase" dir="ltr" />
                <Button type="submit" variant="secondary" size="lg" className="h-11" disabled={!coupon.trim() || pending}>{t("applyCoupon")}</Button>
              </form>
            )}

            {can(permissions, "coupons.redeem") && (
              <div className="rounded-2xl border border-border p-3">
                {!gift ? (
                  <Button variant="secondary" className="w-full" onClick={() => { setGift({ list: null, couponId: "", days: 30, done: null }); start(async () => { const list = await listGiftableCoupons(); setGift((g) => g && { ...g, list, couponId: list[0]?.id ?? "" }); }); }}><TicketPlus className="size-4" />{tw("give")}</Button>
                ) : gift.done ? (
                  <div className="space-y-3 text-center" data-testid="gift-done">
                    <p className="font-semibold">{tw("given", { name: card.customer.first_name })}</p>
                    <p className="text-sm text-fg-muted">{tw("givenSub")}</p>
                    <div className="mx-auto w-44 rounded-2xl bg-white p-2 [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: gift.done.qr }} />
                    <Button variant="secondary" className="w-full" onClick={() => setGift(null)}>{tw("done")}</Button>
                  </div>
                ) : gift.list === null ? (
                  <div className="grid place-items-center py-3"><Loader2 className="size-5 animate-spin" /></div>
                ) : gift.list.length === 0 ? (
                  <p className="text-sm text-fg-muted">{tw("none")}</p>
                ) : (
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold">{tw("give")}</h3>
                    <select value={gift.couponId} onChange={(e) => setGift({ ...gift, couponId: e.target.value })} aria-label={tw("choose")} className="h-11 w-full rounded-xl border border-border bg-surface px-3 text-sm">
                      {gift.list.map((c) => <option key={c.id} value={c.id}>{c.headline} · {c.name}</option>)}
                    </select>
                    <label className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-fg-muted">{tw("validity")}</span>
                      <select value={gift.days} onChange={(e) => setGift({ ...gift, days: Number(e.target.value) })} aria-label={tw("validity")} className="h-10 rounded-xl border border-border bg-surface px-3">
                        {[7, 14, 30, 60, 90].map((d) => <option key={d} value={d}>{tw("days", { count: d })}</option>)}
                      </select>
                    </label>
                    <Button variant="accent" className="w-full" loading={pending} disabled={!gift.couponId} onClick={() => start(async () => {
                      const r = await giveCoupon(card.id, gift.couponId, gift.days);
                      if (!r.ok) { setFeedback({ tone: "error", text: errorText(r) }); return; }
                      const qr = await QRCode.toString(r.url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#101828", light: "#FFFFFF" } });
                      setGift({ ...gift, done: { name: gift.list!.find((c) => c.id === gift.couponId)?.name ?? "", qr } });
                    })}><TicketPlus className="size-4" />{tw("giveBtn")}</Button>
                  </div>
                )}
              </div>
            )}

            <Button variant="primary" size="lg" className="w-full" onClick={reset}><ScanLine />{t("scanNext")}</Button>
          </div>
        </Sheet>
      )}

      {/* a personal coupon scanned from the customer's Wallet */}
      {walletCoupon && (
        <Sheet onClose={reset} title={tw("walletCoupon")}>
          <div className="space-y-4">
            <div className="flex items-center gap-4 rounded-2xl bg-ink-900 p-5 text-white">
              <div className="font-display text-5xl leading-none" dir="ltr">{walletCoupon.headline}</div>
              <div className="min-w-0"><div className="truncate font-semibold">{walletCoupon.name}</div>{walletCoupon.customer && <div className="text-sm text-ink-300">{tw("customer", { name: walletCoupon.customer })}</div>}</div>
            </div>
            {walletCoupon.expires_at && walletCoupon.status === "active" && <p className="text-sm text-fg-muted">{tw("expires", { date: format.dateTime(new Date(walletCoupon.expires_at), { day: "numeric", month: "short", year: "numeric" }) })}</p>}
            {feedback && (
              <div role="status" className={cn("flex items-center gap-3 rounded-2xl px-4 py-3", feedback.tone === "success" ? "bg-lime-300 text-ink-900" : "bg-danger-50 text-danger-700")}>
                {feedback.tone === "success" ? <Check className="size-5" /> : <X className="size-5" />}<span className="font-semibold">{feedback.text}</span>
              </div>
            )}
            {walletCoupon.status === "active" ? (
              <Button size="xl" variant="accent" className="h-16 w-full text-lg" loading={pending} onClick={() => {
                const wc = walletCoupon;
                start(async () => {
                  const r = await redeemWalletCoupon(wc.serial, crypto.randomUUID(), locationId);
                  if (!r.ok) { setFeedback({ tone: "error", text: errorText(r) }); navigator.vibrate?.([80, 60, 80]); return; }
                  navigator.vibrate?.(60);
                  setWalletCoupon({ ...wc, status: "used" });
                  setFeedback({ tone: "success", text: tw("usedOk", { name: wc.name }) });
                });
              }}><Ticket className="!size-5" />{tw("use")}</Button>
            ) : !feedback && (
              <p className="rounded-2xl bg-danger-50 px-4 py-3 font-semibold text-danger-700">{tw(`status_${walletCoupon.status}` as "status_used")}</p>
            )}
            <Button variant="primary" size="lg" className="w-full" onClick={reset}><ScanLine />{t("scanNext")}</Button>
          </div>
        </Sheet>
      )}
      {/* a gift card: used once, only with the phone it was activated with */}
      {giftCard && (
        <Sheet onClose={reset} title={tg("title")}>
          <div className="space-y-4" data-testid="gift-sheet">
            <div className="rounded-2xl bg-ink-900 p-5 text-white">
              <div className="flex items-center gap-4">
                <div className="font-display text-5xl leading-none text-lime-300" dir="ltr">{giftCard.amount ?? "🎁"}</div>
                <div className="min-w-0"><div className="truncate font-semibold">{giftCard.title}</div>{giftCard.holder && <div className="text-sm text-ink-300">{tg("for", { name: giftCard.holder })}</div>}</div>
              </div>
              {giftCard.sender && <div className="mt-3 text-xs text-ink-400">{tg("from", { name: giftCard.sender })}</div>}
            </div>
            {giftCard.expires_at && giftCard.status === "claimed" && <p className="text-sm text-fg-muted">{tg("expires", { date: format.dateTime(new Date(giftCard.expires_at), { day: "numeric", month: "short", year: "numeric" }) })}</p>}
            {feedback && (
              <div role="status" className={cn("flex items-center gap-3 rounded-2xl px-4 py-3", feedback.tone === "success" ? "bg-lime-300 text-ink-900" : "bg-danger-50 text-danger-700")}>
                {feedback.tone === "success" ? <Check className="size-5" /> : <X className="size-5" />}<span><span className="block font-semibold">{feedback.text}</span>{feedback.sub && <span className="block text-sm opacity-80">{feedback.sub}</span>}</span>
              </div>
            )}
            {giftCard.status === "claimed" ? (
              <form className="space-y-3" onSubmit={(e) => {
                e.preventDefault();
                const gc = giftCard;
                start(async () => {
                  const r = await redeemGiftCard(gc.serial, giftPhone, crypto.randomUUID(), locationId);
                  if (!r.ok) { setFeedback({ tone: "error", text: errorText(r) }); navigator.vibrate?.([80, 60, 80]); return; }
                  navigator.vibrate?.(60);
                  setGiftCard({ ...gc, status: "used", used_at: new Date().toISOString() });
                  setFeedback({ tone: "success", text: tg("usedOk"), sub: [gc.title, gc.amount].filter(Boolean).join(" · ") });
                });
              }}>
                {giftCard.verifiedPhone ? (
                  <p className="rounded-2xl bg-lime-50 px-4 py-3 text-sm font-medium text-lime-800">{tg("phoneVerified", { phone: giftCard.verifiedPhone })}</p>
                ) : (
                  <div className="space-y-1.5">
                    <label htmlFor="gift-phone" className="text-sm font-medium">{tg("phone")}</label>
                    <Input id="gift-phone" value={giftPhone} onChange={(e) => setGiftPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="off" required placeholder="20 123 456" className="h-12 text-lg" dir="ltr" />
                    {giftCard.phoneHint && <p className="text-xs text-fg-muted" dir="auto">{tg("phoneHint", { hint: giftCard.phoneHint })}</p>}
                  </div>
                )}
                <Button type="submit" size="xl" variant="accent" className="h-16 w-full text-lg" loading={pending} disabled={!giftPhone.trim()}><HandHeart className="!size-5" />{tg("use")}</Button>
              </form>
            ) : feedback?.tone !== "success" && (
              <p className="rounded-2xl bg-danger-50 px-4 py-3 font-semibold text-danger-700">
                {giftCard.status === "used" && giftCard.used_at ? tg("status_used", { date: format.dateTime(new Date(giftCard.used_at), { day: "numeric", month: "short", year: "numeric" }) }) : giftCard.status === "used" ? t("errors.gift_already_used") : tg(`status_${giftCard.status}` as "status_sent")}
              </p>
            )}
            <Button variant="primary" size="lg" className="w-full" onClick={reset}><ScanLine />{t("scanNext")}</Button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

function Sheet({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="absolute inset-0 z-20 flex items-end bg-ink-950/60 backdrop-blur-sm animate-fade-in">
      <div className="max-h-[92dvh] w-full overflow-y-auto rounded-t-[32px] bg-surface p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] text-fg shadow-xl animate-fade-up sm:mx-auto sm:mb-6 sm:max-w-lg sm:rounded-[32px]">
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-border-strong" />
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="truncate text-xl font-semibold tracking-[-0.02em]">{title}</h2>
          <button onClick={onClose} className="grid size-9 place-items-center rounded-full bg-surface-sunken" aria-label="Close"><X className="size-4" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
