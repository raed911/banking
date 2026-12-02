import { getBrand } from "@/lib/brand";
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
import { CouponTicket } from "@/components/loyalty/coupon-ticket";

const isPast = (iso: string) => Date.parse(iso) < Date.now();
const ageMs = (iso: string) => Date.now() - Date.parse(iso);

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  const c = await getPublicCoupon((await params).token);
  return { title: c ? `${c.merchant.name} · ${c.coupon.name}` : (await getBrand()).name, robots: { index: false } };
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
  const d = c.design;
  const isNew = active && ageMs(c.created_at) < 3 * 86400000;
  const headline = couponHeadline(c.coupon.kind as CouponKind, c.coupon.value, c.merchant.locale);
  const qr = active ? await QRCode.toString(`VYC.${c.serial}`, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#101828", light: "#FFFFFF" } }) : null;
  const date = (iso: string) => format.dateTime(new Date(iso), { day: "numeric", month: "short", year: "numeric" });

  const wallets = await walletAvailability(c.merchant_id);
  const ua = (await headers()).get("user-agent") ?? "";
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isMacSafari = /Macintosh/i.test(ua) && /Safari/i.test(ua) && !/Chrome|Chromium|Edg|Firefox/i.test(ua);
  const showApple = active && wallets.apple && (isIos || isMacSafari);
  const showGoogle = active && wallets.google && !isIos;

  return (
    <main className="mx-auto max-w-md px-4 pb-12 pt-8">
      <CouponTicket merchantName={d.logo_text} logoUrl={publicAssetUrl(d.logo_path)} code={c.coupon.code} codeLabel={t("code")} headline={headline} subtitle={t("subtitle")} badge={isNew ? t("isNew") : null}
        offerLabel={t("offer")} offer={c.coupon.name} clientLabel={t("client")} client={c.customer?.first_name} validLabel={t("validUntil")} valid={c.expires_at ? date(c.expires_at) : null}
        background={d.background_color} foreground={d.foreground_color} label={d.label_color} accent={d.accent_color} stripUrl={publicAssetUrl(d.strip_path)} dimmed={!active}
        bottom={qr ? (
          <div className="mx-auto w-48 rounded-2xl bg-white p-3 text-center">
            <div className="[&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
            <div className="mt-1.5 font-mono text-xs text-ink-700" dir="ltr">{c.serial}</div>
          </div>
        ) : (
          <div className="flex items-center justify-center gap-2 rounded-2xl bg-black/25 p-4 text-sm font-medium">
            {c.status === "used" ? <CheckCircle2 className="size-5" /> : expired ? <Clock className="size-5" /> : <XCircle className="size-5" />}
            {c.status === "used" ? t("used", { date: date(c.used_at ?? c.created_at) }) : expired ? t("expired") : t("cancelled")}
          </div>
        )} />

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
