import type { ReactNode } from "react";

/** The coupon as it looks in the Wallet: perforated top edge, big offer strip, fields, QR. Used by the coupon page and the designer preview. */
export function CouponTicket(p: {
  merchantName: string; logoUrl: string | null; code: string; headline: string; subtitle: string; badge?: string | null;
  offerLabel: string; offer: string; clientLabel: string; client?: string | null; validLabel: string; valid?: string | null; codeLabel: string;
  background: string; foreground: string; label: string; accent: string; stripUrl?: string | null; bottom: ReactNode; dimmed?: boolean;
}) {
  const light = isLight(p.background);
  const badgeText = isLight(p.accent) ? "#0F172A" : "#FFFFFF";
  return (
    <article data-testid="coupon-ticket" className="overflow-hidden rounded-b-3xl pt-2 shadow-xl [mask:radial-gradient(circle_6px_at_9px_0,#0000_98%,#000)_-9px_0/18px_100%_repeat-x]"
      style={{ background: p.background, color: p.foreground, filter: p.dimmed ? "grayscale(0.85)" : undefined }}>
      <header className="flex items-center justify-between gap-3 px-5 pb-3 pt-4">
        <div className="flex min-w-0 items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element -- merchant logo from public storage */}
          {p.logoUrl ? <img src={p.logoUrl} alt="" className="h-9 max-w-24 object-contain" /> : null}
          <span className="truncate font-semibold">{p.merchantName}</span>
        </div>
        <div className="text-end"><div className="text-[10px] uppercase tracking-[0.12em]" style={{ color: p.label }}>{p.codeLabel}</div><div className="font-semibold" dir="ltr">{p.code}</div></div>
      </header>
      <div className="relative flex items-center gap-4 overflow-hidden px-5 py-6" style={{ backgroundImage: p.stripUrl ? undefined : `linear-gradient(115deg, rgba(0,0,0,${light ? 0.07 : 0.28}), rgba(0,0,0,0) 60%, rgba(255,255,255,.08))` }}>
        {p.stripUrl && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- coupon background photo from public storage */}
            <img src={p.stripUrl} alt="" className="absolute inset-0 size-full object-cover" />
            {/* same as the Wallet strip: tint under the text, fading out to the right */}
            <div className="absolute inset-0" style={{ backgroundImage: `linear-gradient(90deg, ${p.background}D1 0%, ${p.background}99 45%, ${p.background}00 75%)` }} />
          </>
        )}
        <div className="relative shrink-0 font-display text-7xl leading-none tracking-tight" dir="ltr">{p.headline}</div>
        <div className="relative min-w-0" style={p.stripUrl ? { maxWidth: "27%" } : undefined}>
          {p.badge && <span className="mb-1.5 inline-block rounded-full px-2.5 py-0.5 text-xs font-extrabold" style={{ background: p.accent, color: badgeText }}>{p.badge}</span>}
          <div className="text-sm font-semibold leading-snug">{p.subtitle}</div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 px-5 pt-4">
        <div><div className="text-[10px] uppercase tracking-[0.12em]" style={{ color: p.label }}>{p.offerLabel}</div><div className="font-medium">{p.offer}</div></div>
        {p.client && <div className="text-end"><div className="text-[10px] uppercase tracking-[0.12em]" style={{ color: p.label }}>{p.clientLabel}</div><div className="font-medium">{p.client}</div></div>}
        {p.valid && <div><div className="text-[10px] uppercase tracking-[0.12em]" style={{ color: p.label }}>{p.validLabel}</div><div className="font-medium">{p.valid}</div></div>}
      </div>
      <div className="px-5 pb-6 pt-5">{p.bottom}</div>
    </article>
  );
}

function isLight(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return false;
  const n = parseInt(m[1]!, 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 > 0.6;
}
