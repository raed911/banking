import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import QRCode from "qrcode";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { getPublicCoupon } from "@/lib/coupons/public";
import { couponHeadline, type CouponKind } from "@/lib/wallet/coupon-pass";
import { publicAssetUrl } from "@/lib/storage";
import { walletAvailability } from "@/lib/integrations";

const isPast = (iso: string) => Date.parse(iso) < Date.now();
const ageMs = (iso: string) => Date.now() - Date.parse(iso);

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  const c = await getPublicCoupon((await params).token);
  return { title: c ? `${c.merchant.name} · ${c.coupon.name}` : "VAYRO", robots: { index: false } };
}

export default async function CouponPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ wallet?: string }> }) {
  const { token } = await params;
  const walletError = (await searchParams).wallet === "error";
  const c = await getPublicCoupon(token);
  if (!c) notFound();
  const t = await getTranslations("public.coupon");
  const format = await getFormatter();
  const expired = c.status === "expired" || (c.status === "active" && !!c.expires_at && isPast(c.expires_at));
  const active = c.status === "active" && !expired && c.merchant.status === "active";
  const bg = c.design?.background_color ?? "#7C2D4B";
  const fg = c.design?.foreground_color ?? "#FFFFFF";
  const accent = c.design?.accent_color ?? "#C6F36B";
  const isNew = active && ageMs(c.created_at) < 3 * 86400000;
  const headline = couponHeadline(c.coupon.kind as CouponKind, c.coupon.value, c.merchant.locale);
  const qr = active ? await QRCode.toString(`VYC.${c.serial}`, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#101828", light: "#FFFFFF" } }) : null;
  const logo = publicAssetUrl(c.merchant.logo_path);
  const date = (iso: string) => format.dateTime(new Date(iso), { day: "numeric", month: "short", year: "numeric" });

  const wallets = await walletAvailability(c.merchant_id);
  const ua = (await headers()).get("user-agent") ?? "";
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isMacSafari = /Macintosh/i.test(ua) && /Safari/i.test(ua) && !/Chrome|Chromium|Edg|Firefox/i.test(ua);
  const showApple = active && wallets.apple && (isIos || isMacSafari);
  const showGoogle = active && wallets.google && !isIos;

  return (
    <main className="mx-auto max-w-md px-4 pb-12 pt-8">
      {/* the ticket: perforated top edge, like the Wallet coupon */}
      <article data-testid="coupon-ticket" className="overflow-hidden rounded-b-3xl pt-2 shadow-xl [mask:radial-gradient(circle_6px_at_9px_0,#0000_98%,#000)_-9px_0/18px_100%_repeat-x]"
        style={{ background: bg, color: fg, filter: active ? undefined : "grayscale(0.85)" }}>
        <header className="flex items-center justify-between gap-3 px-5 pb-3 pt-4">
          <div className="flex min-w-0 items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element -- merchant logo from public storage */}
            {logo ? <img src={logo} alt="" className="size-9 rounded-lg bg-white object-contain p-0.5" /> : <span className="grid size-9 place-items-center rounded-lg bg-white text-sm font-black" style={{ color: bg }}>{c.merchant.name.slice(0, 2).toUpperCase()}</span>}
            <span className="truncate font-semibold">{c.merchant.name}</span>
          </div>
          <div className="text-end"><div className="text-[10px] uppercase tracking-[0.12em] opacity-75">{t("code")}</div><div className="font-semibold" dir="ltr">{c.coupon.code}</div></div>
        </header>
        <div className="flex items-center gap-4 px-5 py-6" style={{ backgroundImage: `linear-gradient(115deg, rgba(0,0,0,.28), rgba(0,0,0,0) 60%, rgba(255,255,255,.08))` }}>
          <div className="font-display text-7xl leading-none tracking-tight" dir="ltr">{headline}</div>
          <div className="min-w-0">
            {isNew && <span className="mb-1.5 inline-block rounded-full px-2.5 py-0.5 text-xs font-extrabold text-ink-900" style={{ background: accent }}>{t("isNew")}</span>}
            <div className="text-sm font-semibold leading-snug">{t("subtitle")}</div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 px-5 pt-4">
          <div><div className="text-[10px] uppercase tracking-[0.12em] opacity-75">{t("offer")}</div><div className="font-medium">{c.coupon.name}</div></div>
          {c.customer?.first_name && <div className="text-end"><div className="text-[10px] uppercase tracking-[0.12em] opacity-75">{t("client")}</div><div className="font-medium">{c.customer.first_name}</div></div>}
          {c.expires_at && <div><div className="text-[10px] uppercase tracking-[0.12em] opacity-75">{t("validUntil")}</div><div className="font-medium">{date(c.expires_at)}</div></div>}
        </div>
        <div className="px-5 pb-6 pt-5">
          {qr ? (
            <div className="mx-auto w-48 rounded-2xl bg-white p-3 text-center">
              <div className="[&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
              <div className="mt-1.5 font-mono text-xs text-ink-700" dir="ltr">{c.serial}</div>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2 rounded-2xl bg-black/25 p-4 text-sm font-medium">
              {c.status === "used" ? <CheckCircle2 className="size-5" /> : expired ? <Clock className="size-5" /> : <XCircle className="size-5" />}
              {c.status === "used" ? t("used", { date: date(c.used_at ?? c.created_at) }) : expired ? t("expired") : t("cancelled")}
            </div>
          )}
        </div>
      </article>

      {active && <p className="mt-5 text-center text-sm font-medium text-fg">{t("show")}</p>}
      {c.coupon.min_purchase_millimes ? <p className="mt-2 text-center text-xs text-fg-muted">{t("minPurchase", { amount: (c.coupon.min_purchase_millimes / 1000).toFixed(3) })}</p> : null}

      {walletError && <p className="mt-4 rounded-2xl bg-danger-50 p-4 text-sm text-danger-700">{t("walletError")}</p>}
      {(showApple || showGoogle) && (
        <section className="mt-5 space-y-3">
          {/* Route handlers (file download / redirect), not pages — plain anchors on purpose */}
          {showApple && (
            <a href={`/api/wallet/apple/coupon/${token}`} className="flex h-14 items-center justify-center gap-3 rounded-2xl bg-black text-[15px] font-medium text-white shadow-lg transition active:scale-[0.98]" rel="nofollow">
              <svg viewBox="0 0 24 24" className="size-6" aria-hidden><rect x="2" y="4" width="20" height="16" rx="3.5" fill="#fff" /><rect x="2" y="7" width="20" height="3" fill="#3BAFDA" /><rect x="2" y="10" width="20" height="3" fill="#F6BB42" /><rect x="2" y="13" width="20" height="3" fill="#E9573F" /><path d="M2 14.5h7.2a2.8 2.8 0 0 0 5.6 0H22V17a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" fill="#D9D9D9" /></svg>
              {t("addApple")}
            </a>
          )}
          {showGoogle && (
            <a href={`/api/wallet/google/coupon/${token}`} className="flex h-14 items-center justify-center gap-3 rounded-2xl bg-black text-[15px] font-medium text-white shadow-lg transition active:scale-[0.98]" rel="nofollow">
              <svg viewBox="0 0 24 24" className="size-6" aria-hidden><rect x="2" y="5" width="20" height="14" rx="3" fill="#4285F4" /><rect x="2" y="5" width="20" height="5" rx="2.5" fill="#EA4335" /><rect x="2" y="8" width="20" height="4" fill="#FBBC04" /><rect x="2" y="10.5" width="20" height="3" fill="#34A853" /></svg>
              {t("addGoogle")}
            </a>
          )}
        </section>
      )}

      {c.coupon.terms && <section className="mt-5 rounded-2xl border border-border bg-surface p-4 text-xs text-fg-muted"><div className="mb-1 font-semibold text-fg">{t("terms")}</div>{c.coupon.terms}</section>}
      {c.card?.public_token && <Link href={`/c/${c.card.public_token}`} className="mt-5 block text-center text-sm font-medium text-fg-muted underline underline-offset-4">{t("myCard")}</Link>}
    </main>
  );
}
