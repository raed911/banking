"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import type { EnrollFront } from "@/lib/wallet/enroll-pass";
import { Qr } from "./qr";

/** What the merchant's own pass looks like: the card's colours and name, the words on its front (in the merchant's language). */
export type EnrollPassInfo = {
  wallets: { apple: boolean; google: boolean };
  front: EnrollFront;
  cardName: string;
  /** Changes whenever what the strip shows changes: the preview never shows a cached old design. */
  stripVersion: string;
  logoUrl: string | null;
  colors: { bg: string; fg: string; label: string };
};

const BUTTON = "flex h-14 items-center justify-center gap-3 rounded-2xl bg-black text-[15px] font-medium text-white shadow-lg transition active:scale-[0.98]";

/**
 * "Sur mon téléphone": the merchant adds to their own Wallet the programme's card without stamps, whose QR is the enrolment link.
 * They show it to a customer, who scans it with the camera and signs up. The passes come from /api/wallet/{apple,google}/enroll/<code>.
 */
export function EnrollPassDialog({ open, onOpenChange, link, joinUrl, info }: { open: boolean; onOpenChange: (open: boolean) => void; link: { code: string; name: string } | null; joinUrl: string; info: EnrollPassInfo }) {
  const t = useTranslations("programs.enroll");
  const tw = useTranslations("public.card");
  // decided once, in the browser: Apple Wallet opens on Apple devices only, Google Wallet is not on the iPhone
  const [device] = useState(() => {
    const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
    const ios = /iPhone|iPad|iPod/i.test(ua);
    const macSafari = /Macintosh/i.test(ua) && /Safari/i.test(ua) && !/Chrome|Chromium|Edg|Firefox/i.test(ua);
    return { ios, apple: ios || macSafari, phone: ios || /Android/i.test(ua), origin: typeof window === "undefined" ? "" : window.location.origin };
  });
  const showApple = info.wallets.apple && device.apple;
  const showGoogle = info.wallets.google && !device.ios;
  // a phone gets its own Wallet's button; a computer gets a QR for the phone. Nothing to offer → say so, never an empty box.
  const usable = showApple || showGoogle || (!device.phone && (info.wallets.apple || info.wallets.google));
  const code = link?.code ?? "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t("passTitle")} description={t("passDesc")}>
        {link && (
          <div className="space-y-5">
            <div className="mx-auto w-full max-w-[290px] overflow-hidden rounded-[22px] shadow-lg ring-1 ring-black/5" style={{ background: info.colors.bg, color: info.colors.fg }} data-testid="enroll-pass-preview" dir="ltr">
              <div className="flex items-center gap-2 px-3.5 pb-2.5 pt-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- the merchant's logo, any size, from storage */}
                {info.logoUrl && <img src={info.logoUrl} alt="" className="h-7 max-w-20 shrink-0 object-contain" />}
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{info.cardName}</span>
                <span className="shrink-0 text-end leading-tight">
                  <span className="block text-[9px] font-semibold uppercase tracking-wide" style={{ color: info.colors.label }}>{info.front.signup}</span>
                  <span className="block max-w-24 truncate text-sm">{link.name}</span>
                </span>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element -- drawn by the server, the very strip of the pass */}
              <img src={`/api/wallet/enroll-image/${code}?v=${info.stripVersion}`} alt="" className="block aspect-[1125/369] w-full" data-testid="enroll-pass-strip" />
              <div className="px-3.5 pt-2.5">
                <div className="text-[9px] font-semibold uppercase tracking-wide" style={{ color: info.colors.label }}>{info.front.offer.label}</div>
                <div className="truncate text-sm">{info.front.offer.value}</div>
              </div>
              <div className="px-3.5 pb-4 pt-4">
                <div className="mx-auto w-32 rounded-xl bg-white p-2"><Qr url={joinUrl} /></div>
                <div className="mt-1.5 text-center text-[10px]">{info.front.scan}</div>
              </div>
            </div>

            {usable ? (
              <div className="space-y-3">
                {/* Route handlers (file download / redirect), not pages: plain anchors on purpose */}
                {showApple && (
                  <a href={`/api/wallet/apple/enroll/${code}`} className={BUTTON} rel="nofollow" data-testid="enroll-pass-apple">
                    <svg viewBox="0 0 24 24" className="size-6" aria-hidden><rect x="2" y="4" width="20" height="16" rx="3.5" fill="#fff" /><rect x="2" y="7" width="20" height="3" fill="#3BAFDA" /><rect x="2" y="10" width="20" height="3" fill="#F6BB42" /><rect x="2" y="13" width="20" height="3" fill="#E9573F" /><path d="M2 14.5h7.2a2.8 2.8 0 0 0 5.6 0H22V17a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z" fill="#D9D9D9" /></svg>
                    {tw("addApple")}
                  </a>
                )}
                {showGoogle && (
                  <a href={`/api/wallet/google/enroll/${code}`} className={BUTTON} rel="nofollow" data-testid="enroll-pass-google">
                    <svg viewBox="0 0 24 24" className="size-6" aria-hidden><rect x="2" y="5" width="20" height="14" rx="3" fill="#4285F4" /><rect x="2" y="5" width="20" height="5" rx="2.5" fill="#EA4335" /><rect x="2" y="8" width="20" height="4" fill="#FBBC04" /><rect x="2" y="10.5" width="20" height="3" fill="#34A853" /></svg>
                    {tw("addGoogle")}
                  </a>
                )}
                {!device.phone && (
                  <div className="flex items-center gap-4 rounded-2xl border border-border p-4" data-testid="enroll-pass-qr">
                    <div className="w-24 shrink-0 rounded-xl border border-border bg-white p-1.5"><Qr url={`${device.origin}/api/wallet/enroll/${code}`} /></div>
                    <p className="text-sm text-fg-muted">{t("passQr")}</p>
                  </div>
                )}
              </div>
            ) : (
              <p className="rounded-2xl border border-border bg-surface-sunken p-4 text-sm text-fg-muted">{t("passSoon")}</p>
            )}
            <p className="text-xs text-fg-subtle">{t("passNote")}</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
