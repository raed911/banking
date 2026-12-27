import { getBrand } from "@/lib/brand";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Gift, Lock, MapPin, Navigation, Phone, Sparkles, Star, Ticket } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { WalletCard } from "@/components/loyalty/wallet-card";
import { LiveQr } from "@/components/loyalty/live-qr";
import { ReferralShare } from "@/components/loyalty/referral-share";
import { MyAppointments } from "@/components/loyalty/my-appointments";
import { referralInfo } from "@/lib/loyalty/referral";
import { baseUrlForMerchant } from "@/lib/brand";
import { getPublicCard } from "@/lib/loyalty/public-card";
import { publicAssetUrl } from "@/lib/storage";
import { walletAvailability } from "@/lib/integrations";
import { createAdminClient } from "@/lib/supabase/admin";
import { cn } from "@/lib/utils";
import { couponHeadline, type CouponKind } from "@/lib/wallet/coupon-pass";

const msUntil = (iso: string) => Date.parse(iso) - Date.now();

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  const data = await getPublicCard((await params).token);
  return { title: data ? `${data.card.merchant?.name} · ${data.card.program?.name}` : (await getBrand()).name };
}

export default async function CardPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ wallet?: string }> }) {
  const { token } = await params;
  const walletError = (await searchParams).wallet === "error";
  const data = await getPublicCard(token);
  if (!data || !data.card.program || !data.card.merchant) notFound();
  const t = await getTranslations("public.card");
  const format = await getFormatter();
  const { card, design, rewards, history, claimedMilestones } = data;
  const program = card.program!;
  const merchant = card.merchant!;
  const unit = t(`units.${program.type}`);
  const active = card.status === "active" && merchant.status === "active";
  const next = rewards.find((r) => r.cost > card.balance);
  const ready = rewards.filter((r) => r.cost <= card.balance && !(r.is_milestone && claimedMilestones.includes(r.id)));
  const milestoneReady = ready.find((r) => r.is_milestone);
  const bg = design?.background_color ?? "#101828";
  const db = createAdminClient();
  const [wallets, { data: announcement }, referral, { data: booking }, { data: appts }, { data: mtz }, { data: myCoupons }] = await Promise.all([
    walletAvailability(card.merchant_id), db.rpc("card_announcement", { p_card_id: card.id }),
    program.referral_enabled ? baseUrlForMerchant(card.merchant_id).then((b) => referralInfo(card, b)) : Promise.resolve(null),
    db.from("booking_settings").select("enabled, code, cancel_limit_minutes").eq("merchant_id", card.merchant_id).maybeSingle(),
    db.from("appointments").select("id, status, starts_at, note, merchant_note, customer_id").eq("merchant_id", card.merchant_id).in("status", ["pending", "confirmed"])
      .gte("starts_at", new Date().toISOString()).order("starts_at").limit(5).eq("customer_id", card.customer_id),
    db.from("merchants").select("timezone").eq("id", card.merchant_id).single(),
    db.from("issued_coupons").select("public_token, expires_at, coupon:coupons!inner(name, kind, value)").eq("merchant_id", card.merchant_id).eq("customer_id", card.customer_id)
      .eq("status", "active").gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(10),
  ]);
  const tc = await getTranslations("public.card.coupons");
  const cancelLimit = (booking?.cancel_limit_minutes ?? 180) * 60_000;
  const myAppointments = (appts ?? []).map((a) => ({ id: a.id, status: a.status as "pending" | "confirmed", starts_at: a.starts_at, note: a.note, merchant_note: a.merchant_note,
    cancellable: a.status === "pending" || msUntil(a.starts_at) >= cancelLimit }));
  const bookUrl = booking?.enabled && active ? `/book/${booking.code}?c=${token}` : null;
  const ann = announcement as { body: string; coupon: string | null; coupon_name: string | null } | null;
  // Google Wallet isn't available on iOS; Apple Wallet only opens on iPhone/iPad (and Safari on Mac).
  const ua = (await headers()).get("user-agent") ?? "";
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isMacSafari = /Macintosh/i.test(ua) && /Safari/i.test(ua) && !/Chrome|Chromium|Edg|Firefox/i.test(ua);
  const showGoogle = wallets.google && !isIos;
  const showApple = wallets.apple && (isIos || isMacSafari);

  return (
    <main className="relative mx-auto max-w-md px-4 pb-12">
      <div className="absolute inset-x-0 top-0 h-80 rounded-b-[44px]" style={{ background: bg }} />
      <header className="relative flex items-center justify-between pt-6 text-sm font-medium" style={{ color: design?.foreground_color ?? "#fff" }}>
        <span className="opacity-80">{t("hello", { name: card.customer?.first_name ?? "" })}</span>
        <span className="opacity-60">{t("member", { date: format.dateTime(new Date(card.created_at), { month: "short", year: "numeric" }) })}</span>
      </header>

      <div className="relative mt-5 flex justify-center">
        <WalletCard progress={design?.progress_style ? { style: design.progress_style, colors: design.progress_colors } : null} merchantName={design?.logo_text || merchant.name} programName={program.name} type={program.type} stampsRequired={program.stamps_required}
          balance={card.balance} customerName={card.customer?.first_name} rewardTitle={program.reward_title} serial={card.serial}
          backgroundColor={design?.background_color} foregroundColor={design?.foreground_color} labelColor={design?.label_color} accentColor={design?.accent_color}
          stampIcon={design?.stamp_icon} stampImageUrl={publicAssetUrl(design?.stamp_image_path)} glow={design?.background_glow} milestones={[...rewards.filter((r) => r.is_milestone).map((r) => r.cost), program.stamps_required ?? 0]} logoUrl={publicAssetUrl(design?.logo_path ?? merchant.logo_path)} stripUrl={publicAssetUrl(design?.strip_path)}
          qr={active ? <LiveQr token={token} /> : <Lock className="size-8 text-ink-300" />} />
      </div>

      {active && ann?.body && (
        <section className="relative mt-6 overflow-hidden rounded-3xl bg-lime-300 p-5 text-ink-900 shadow-lg">
          <div className="bg-grid-ink absolute inset-0 opacity-60" />
          <div className="relative">
            <div className="text-xs font-bold uppercase tracking-[0.14em]">{t("offer")}</div>
            <p className="mt-1 text-lg font-semibold leading-snug">{ann.body.replaceAll("{prenom}", card.customer?.first_name ?? "").replaceAll("{commerce}", merchant.name)}</p>
            {ann.coupon && <p className="mt-3 inline-block rounded-xl bg-ink-900 px-3 py-1.5 font-mono text-sm font-bold tracking-wider text-lime-300" dir="ltr">{ann.coupon}</p>}
          </div>
        </section>
      )}

      {!active ? (
        <p className="relative mt-6 rounded-2xl bg-warning-50 p-4 text-center text-sm font-medium text-warning-700">{t("unavailable")}</p>
      ) : (
        <>
          <p className="relative mt-5 text-center text-sm font-medium text-fg">{t("showQr")}</p>
          <p className="relative mt-1 text-center text-xs text-fg-muted">{t("qrRefresh")}</p>
        </>
      )}

      {(ready.length > 0 || next) && (
        <section className={cn("mt-6 rounded-3xl p-5", ready.length ? "bg-ink-900 text-white" : "border border-border bg-surface")}>
          {ready.length > 0 ? (
            <p className="flex items-center gap-2 font-semibold"><Sparkles className="size-5 text-lime-300" />{milestoneReady && ready.every((r) => r.is_milestone) ? t("milestoneReady", { reward: milestoneReady.name }) : t("rewardReady", { reward: ready.filter((r) => !r.is_milestone).at(-1)?.name ?? ready.at(-1)!.name })}</p>
          ) : next && (
            <>
              <p className="text-sm font-medium">{t("toNext", { count: next.cost - card.balance, reward: next.name })}</p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-sunken"><div className="h-full rounded-full bg-lime-400" style={{ width: `${Math.min(100, (card.balance / next.cost) * 100)}%` }} /></div>
            </>
          )}
        </section>
      )}

      {walletError && <p className="mt-4 rounded-2xl bg-danger-50 p-4 text-sm text-danger-700">{t("walletError")}</p>}
      {active && (showGoogle || showApple) ? (
        <section className="mt-4 space-y-3">
          {/* Route handlers (file download / redirect), not pages — plain anchors on purpose */}
          {showApple && (
            <a href={`/api/wallet/apple/${token}`} className="flex h-14 items-center justify-center gap-3 rounded-2xl bg-black text-[15px] font-medium text-white shadow-lg transition active:scale-[0.98]" rel="nofollow">
              <svg viewBox="0 0 24 24" className="size-6" aria-hidden><rect x="2" y="4" width="20" height="16" rx="3.5" fill="#fff" /><rect x="2" y="7" width="20" height="3" fill="#3BAFDA" /><rect x="2" y="10" width="20" height="3" fill="#F6BB42" /><rect x="2" y="13" width="20" height="3" fill="#E9573F" /><path d="M2 14.5h7.2a2.8 2.8 0 0 0 5.6 0H22V17a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" fill="#D9D9D9" /></svg>
              {t("addApple")}
            </a>
          )}
          {showGoogle && (
            <a href={`/api/wallet/google/${token}`} className="flex h-14 items-center justify-center gap-3 rounded-2xl bg-black text-[15px] font-medium text-white shadow-lg transition active:scale-[0.98]" rel="nofollow">
              <svg viewBox="0 0 24 24" className="size-6" aria-hidden><rect x="2" y="5" width="20" height="14" rx="3" fill="#4285F4" /><rect x="2" y="5" width="20" height="5" rx="2.5" fill="#EA4335" /><rect x="2" y="8" width="20" height="4" fill="#FBBC04" /><rect x="2" y="10.5" width="20" height="3" fill="#34A853" /></svg>
              {t("addGoogle")}
            </a>
          )}
        </section>
      ) : (
        <section className="mt-4 rounded-3xl border border-border bg-surface p-5 text-sm text-fg-muted">{wallets.google && isIos ? t("appleSoon") : t("walletSoon")}</section>
      )}

      {active && (myCoupons ?? []).length > 0 && (
        <section className="mt-4 rounded-3xl border border-border bg-surface p-5" data-testid="my-coupons">
          <h2 className="mb-3 flex items-center gap-2 font-semibold"><Ticket className="size-5" />{tc("title")}</h2>
          <ul className="space-y-2">
            {myCoupons!.map((c) => (
              <li key={c.public_token}>
                <a href={`/k/${c.public_token}`} className="flex items-center gap-3 rounded-2xl p-3 text-white" style={{ background: bg }}>
                  <span className="font-display text-2xl leading-none" dir="ltr">{couponHeadline(c.coupon.kind as CouponKind, c.coupon.value, merchant.locale)}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.coupon.name}</span>{c.expires_at && <span className="text-xs opacity-75">{tc("until", { date: format.dateTime(new Date(c.expires_at), { day: "numeric", month: "short" }) })}</span>}</span>
                  <span className="text-sm font-semibold">{tc("open")} →</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {active && <MyAppointments token={token} tz={mtz?.timezone ?? "Africa/Tunis"} items={myAppointments} bookUrl={bookUrl} />}

      {(merchant.review_url || merchant.maps_url) && (
        <section className="mt-4 grid grid-cols-2 gap-2" data-testid="place-links">
          {merchant.review_url && (
            <a href={`/c/${token}/avis`} data-testid="card-review" className={cn("flex h-12 items-center justify-center gap-2 rounded-2xl border border-border bg-surface text-sm font-medium", !merchant.maps_url && "col-span-2")}>
              <Star className="size-4 fill-amber-400 text-amber-400" />{t("review")}
            </a>
          )}
          {merchant.maps_url && (
            <a href={merchant.maps_url} target="_blank" rel="noopener noreferrer nofollow" className={cn("flex h-12 items-center justify-center gap-2 rounded-2xl border border-border bg-surface text-sm font-medium", !merchant.review_url && "col-span-2")}>
              <Navigation className="size-4" />{t("directions")}
            </a>
          )}
        </section>
      )}

      {active && referral && (
        <ReferralShare url={referral.url} merchant={merchant.name} reward={program.referral_reward} invited={referral.invited} completed={referral.completed} />
      )}

      {rewards.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-[0.12em] text-fg-subtle">{t("rewards")}</h2>
          <ul className="space-y-2">
            {rewards.map((r) => (
              <li key={r.id} className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3.5">
                <span className={cn("grid size-10 place-items-center rounded-xl", r.cost <= card.balance ? "bg-lime-300 text-ink-900" : "bg-surface-sunken text-fg-muted")}><Gift className="size-5" /></span>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.name}</span>{r.description && <span className="block truncate text-xs text-fg-muted">{r.description}</span>}</span>
                <span className="tabular text-sm font-semibold">{r.cost} <span className="text-xs font-normal text-fg-muted">{unit}</span></span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-6">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-[0.12em] text-fg-subtle">{t("history")}</h2>
        {history.length === 0 ? <p className="rounded-2xl border border-dashed border-border-strong p-5 text-center text-sm text-fg-muted">{t("noHistory")}</p> : (
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
            {history.map((h) => (
              <li key={h.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <span><span className="font-medium">{t(`kinds.${h.kind}`)}</span><span className="block text-xs text-fg-muted">{format.dateTime(new Date(h.created_at), { dateStyle: "medium", timeStyle: "short" })}</span></span>
                <span className={cn("tabular font-semibold", h.amount > 0 ? "text-success-700" : "text-fg-muted")}>{h.amount > 0 ? `+${h.amount}` : h.amount}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <footer className="mt-8 space-y-2 text-center text-xs text-fg-muted">
        <p className="font-medium text-fg">{merchant.name}</p>
        {(merchant.city || merchant.phone) && <p className="flex items-center justify-center gap-3">{merchant.city && <span className="inline-flex items-center gap-1"><MapPin className="size-3" />{merchant.city}</span>}{merchant.phone && <a href={`tel:${merchant.phone}`} className="inline-flex items-center gap-1" dir="ltr"><Phone className="size-3" />{merchant.phone}</a>}</p>}
        {program.terms && <p className="mx-auto max-w-xs">{program.terms}</p>}
        <p className="pt-2">{t("saveTip")}</p>
        <div className="flex justify-center pt-4 opacity-50"><Logo size={20} /></div>
      </footer>
    </main>
  );
}
