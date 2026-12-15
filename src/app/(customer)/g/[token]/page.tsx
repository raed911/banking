import { getBrand } from "@/lib/brand";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import QRCode from "qrcode";
import { CheckCircle2, Clock, Gift, Lock, PartyPopper, XCircle } from "lucide-react";
import { getPublicGift, hasGiftAccess } from "@/lib/gift-cards/public";
import { firstName, formatGiftAmount, formatGiftSerial } from "@/lib/gift-cards/format";
import { publicAssetUrl } from "@/lib/storage";
import { walletAvailability } from "@/lib/integrations";
import { CouponTicket } from "@/components/loyalty/coupon-ticket";
import { Logo } from "@/components/brand/logo";
import { ClaimForm, UnlockForm } from "./gift-forms";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  const g = await getPublicGift((await params).token);
  return { title: g ? `${g.merchant.name} · ${(await getTranslations("public.gift"))("card")}` : (await getBrand()).name, robots: { index: false } };
}

export default async function GiftPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ wallet?: string; ok?: string }> }) {
  const { token } = await params;
  const sp = await searchParams;
  const g = await getPublicGift(token);
  if (!g) notFound();
  const t = await getTranslations("public.gift");
  const format = await getFormatter();
  const date = (iso: string) => format.dateTime(new Date(iso), { day: "numeric", month: "long", year: "numeric" });
  const d = g.design;
  const amount = formatGiftAmount(g.amount_millimes, g.merchant.locale);
  const open = g.merchant.status === "active";
  const claimed = g.status === "claimed" && open;
  const access = claimed && (await hasGiftAccess(g));
  const qr = access ? await QRCode.toString(`VYG.${g.serial}`, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#101828", light: "#FFFFFF" } }) : null;

  const wallets = access ? await walletAvailability(g.merchant_id) : { apple: false, google: false };
  const ua = (await headers()).get("user-agent") ?? "";
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isMacSafari = /Macintosh/i.test(ua) && /Safari/i.test(ua) && !/Chrome|Chromium|Edg|Firefox/i.test(ua);
  const showApple = access && wallets.apple && (isIos || isMacSafari);
  const showGoogle = access && wallets.google && !isIos;
  const who = firstName(g.holder_name) || g.recipient_name;

  const state = !open ? "closed" : g.status;
  const bottom = qr ? (
    <div className="mx-auto w-48 rounded-2xl bg-white p-3 text-center">
      <div className="[&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
      <div className="mt-1.5 font-mono text-xs text-ink-700" dir="ltr">{formatGiftSerial(g.serial)}</div>
    </div>
  ) : (
    <div className="flex items-center justify-center gap-2 rounded-2xl bg-black/25 p-4 text-center text-sm font-medium">
      {state === "used" ? <CheckCircle2 className="size-5 shrink-0" /> : state === "expired" ? <Clock className="size-5 shrink-0" /> : state === "claimed" ? <Lock className="size-5 shrink-0" /> : state === "sent" ? <Gift className="size-5 shrink-0" /> : <XCircle className="size-5 shrink-0" />}
      {state === "used" ? t("used", { date: date(g.used_at ?? g.claimed_at ?? new Date().toISOString()) }) : state === "expired" ? t("expired") : state === "claimed" ? t("locked") : state === "sent" ? t("toActivate") : t("cancelled")}
    </div>
  );

  return (
    <main className="mx-auto max-w-md px-4 pb-12 pt-8">
      {sp.ok && access && (
        <div className="mb-5 flex items-start gap-3 rounded-2xl bg-lime-100 p-4 text-sm text-lime-900" role="status">
          <PartyPopper className="mt-0.5 size-5 shrink-0" /><p><span className="font-semibold">{t("activatedTitle")}</span> {t("activatedBody")}</p>
        </div>
      )}
      {g.status === "sent" && open && (
        <div className="mb-5 text-center">
          <p className="text-sm font-medium text-fg-muted">{g.merchant.name}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-[-0.02em]">{g.sender_name ? t("titleFrom", { name: g.sender_name }) : t("title")}</h1>
        </div>
      )}

      <CouponTicket merchantName={d.logo_text} logoUrl={publicAssetUrl(d.logo_path)} codeLabel={t("card")} code={amount ?? "🎁"}
        headline={amount ?? t("headline")} subtitle={g.sender_name ? t("from", { name: g.sender_name }) : t("card")}
        offerLabel={t("gift")} offer={g.title} clientLabel={t("for")} client={who || null} validLabel={t("validUntil")} valid={g.expires_at ? date(g.expires_at) : null}
        background={d.background_color} foreground={d.foreground_color} label={d.label_color} accent={d.accent_color} stripUrl={publicAssetUrl(d.strip_path)}
        dimmed={state !== "claimed" && state !== "sent"} bottom={bottom} />

      {g.message && (
        <figure className="mt-5 rounded-2xl border border-border bg-surface p-4">
          <blockquote className="whitespace-pre-line text-[15px] italic leading-relaxed text-fg">“{g.message}”</blockquote>
          {g.sender_name && <figcaption className="mt-2 text-sm text-fg-muted">— {g.sender_name}</figcaption>}
        </figure>
      )}

      {state === "sent" && (
        <section className="mt-5 rounded-3xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="font-semibold">{t("activateTitle")}</h2>
          <p className="mt-1 text-sm text-fg-muted">{t("activateBody")}</p>
          <ClaimForm token={token} merchant={g.merchant.name} />
        </section>
      )}

      {claimed && !access && (
        <section className="mt-5 rounded-3xl border border-border bg-surface p-5 shadow-sm">
          <h2 className="font-semibold">{t("lockedTitle")}</h2>
          <p className="mt-1 text-sm text-fg-muted">{t("lockedBody")}</p>
          <UnlockForm token={token} />
        </section>
      )}

      {access && <p className="mt-5 text-center text-sm font-medium text-fg">{t("howTo")}</p>}
      {sp.wallet === "error" && <p className="mt-4 rounded-2xl bg-danger-50 p-4 text-sm text-danger-700">{t("walletError")}</p>}
      {(showApple || showGoogle) && (
        <section className="mt-5 space-y-3">
          {/* Route handlers (file download / redirect), not pages — plain anchors on purpose */}
          {showApple && (
            <a href={`/api/wallet/apple/gift/${token}`} className="flex h-14 items-center justify-center gap-3 rounded-2xl bg-black text-[15px] font-medium text-white shadow-lg transition active:scale-[0.98]" rel="nofollow">
              <svg viewBox="0 0 24 24" className="size-6" aria-hidden><rect x="2" y="4" width="20" height="16" rx="3.5" fill="#fff" /><rect x="2" y="7" width="20" height="3" fill="#3BAFDA" /><rect x="2" y="10" width="20" height="3" fill="#F6BB42" /><rect x="2" y="13" width="20" height="3" fill="#E9573F" /><path d="M2 14.5h7.2a2.8 2.8 0 0 0 5.6 0H22V17a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" fill="#D9D9D9" /></svg>
              {t("addApple")}
            </a>
          )}
          {showGoogle && (
            <a href={`/api/wallet/google/gift/${token}`} className="flex h-14 items-center justify-center gap-3 rounded-2xl bg-black text-[15px] font-medium text-white shadow-lg transition active:scale-[0.98]" rel="nofollow">
              <svg viewBox="0 0 24 24" className="size-6" aria-hidden><rect x="2" y="5" width="20" height="14" rx="3" fill="#4285F4" /><rect x="2" y="5" width="20" height="5" rx="2.5" fill="#EA4335" /><rect x="2" y="8" width="20" height="4" fill="#FBBC04" /><rect x="2" y="10.5" width="20" height="3" fill="#34A853" /></svg>
              {t("addGoogle")}
            </a>
          )}
        </section>
      )}
      {(access || state === "sent") && <p className="mt-5 rounded-2xl border border-border bg-surface p-4 text-xs text-fg-muted">{t("rules")}</p>}
      <div className="mt-8 flex justify-center opacity-60"><Logo size={22} /></div>
    </main>
  );
}
