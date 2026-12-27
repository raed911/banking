import { Gift } from "lucide-react";
import { cn } from "@/lib/utils";
import { STAMP_ICON_SVG } from "@/lib/wallet/stamp-icons";
import { glowColor } from "@/lib/wallet/glow";
import { useId } from "react";
import { isProgressStyle, progressStripSvg, safePalette, withUniqueIds } from "@/lib/card-templates/styles";

/** One stamp icon from the shared catalogue (same artwork as on the Apple Wallet strip). Static, trusted markup. */
export function StampIcon({ name, className, strokeWidth = 2 }: { name: string; className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden
      dangerouslySetInnerHTML={{ __html: STAMP_ICON_SVG[name] ?? STAMP_ICON_SVG.coffee! }} />
  );
}

export interface WalletCardProps {
  merchantName: string;
  programName: string;
  type: "stamps" | "points" | "visits";
  stampsRequired?: number | null;
  balance?: number;
  customerName?: string;
  rewardTitle?: string | null;
  backgroundColor?: string;
  foregroundColor?: string;
  labelColor?: string;
  accentColor?: string;
  logoUrl?: string | null;
  stripUrl?: string | null;
  stampIcon?: string;
  /** merchant's own image used as the stamp (replaces the catalogue icon) */
  stampImageUrl?: string | null;
  /** soft radial gradient behind the stamps (same as the Apple strip) */
  glow?: boolean | null;
  serial?: string;
  qr?: React.ReactNode;
  className?: string;
  compact?: boolean;
  hideBarcode?: boolean;
  /** a progress drawing instead of the stamp grid (card_designs.progress_style + progress_colors) */
  progress?: { style?: string | null; colors?: unknown } | null;
  /** stamp positions (1-based) that unlock a gift on the way */
  milestones?: number[];
}

/** Apple/Google Wallet-style loyalty pass preview. Pure presentational, used everywhere. */
export function WalletCard({
  merchantName, programName, type, stampsRequired = 10, balance = 0, customerName, rewardTitle,
  backgroundColor = "#101828", foregroundColor = "#FFFFFF", labelColor = "#C6F36B", accentColor = "#C6F36B",
  logoUrl, stripUrl, stampIcon = "coffee", stampImageUrl, glow, serial, qr, className, compact, hideBarcode, milestones = [], progress,
}: WalletCardProps) {
  const uid = useId();
  const total = Math.max(1, Math.min(stampsRequired ?? 10, 20));
  const filled = Math.min(balance, total);
  // our own markup: the style comes from a fixed list and every colour is checked to be a hex value
  const drawing = type !== "points" && progress && isProgressStyle(progress.style)
    ? withUniqueIds(progressStripSvg(progress.style, total, filled, safePalette({ bg: backgroundColor, fg: foregroundColor, accent: accentColor, label: labelColor }, progress.colors)), uid)
    : null;
  const unit = type === "points" ? "points" : type === "visits" ? "visites" : "tampons";

  return (
    <div
      dir="ltr"
      className={cn("relative w-full max-w-[340px] overflow-hidden rounded-[22px] shadow-xl ring-1 ring-black/5", className)}
      style={{ backgroundColor, color: foregroundColor }}
    >
      <div className="pointer-events-none absolute -end-20 -top-24 size-56 rounded-full opacity-20 blur-3xl" style={{ backgroundColor: accentColor }} />
      {/* header */}
      <div className="relative flex items-center justify-between gap-3 px-5 pt-4">
        <div className="flex min-w-0 items-center gap-2.5">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="" className="size-8 rounded-lg object-cover" />
          ) : (
            <span className="grid size-8 place-items-center rounded-lg text-sm font-bold" style={{ backgroundColor: accentColor, color: backgroundColor }}>
              {merchantName.slice(0, 1).toUpperCase()}
            </span>
          )}
          <span className="truncate text-[15px] font-semibold tracking-tight">{merchantName}</span>
        </div>
        <div className="text-end">
          <div className="text-[9px] font-semibold uppercase tracking-[0.14em]" style={{ color: labelColor }}>{unit}</div>
          <div className="tabular text-lg font-semibold leading-tight">{type === "points" ? balance : `${filled}/${total}`}</div>
        </div>
      </div>

      {/* strip / stamps */}
      <div className="relative mt-4">
        {drawing ? (
          <div data-progress={progress!.style} aria-label={`${filled} sur ${total}`} className="[&>svg]:block [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: drawing }} />
        ) : stripUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <>
            <img src={stripUrl} alt="" className="h-28 w-full object-cover" />
            {type === "points" && (
              <div className="absolute inset-0 flex flex-col justify-center px-5 [text-shadow:0_2px_12px_rgba(0,0,0,0.55)]">
                <span className="font-display text-5xl leading-none">{balance.toLocaleString("fr-FR")}</span>
                <span className="mt-1 text-xs opacity-80">points disponibles</span>
              </div>
            )}
          </>
        ) : type === "points" ? (
          <div className="flex h-28 flex-col justify-center px-5" style={{ background: `linear-gradient(120deg, ${accentColor}26, transparent 70%)` }}>
            <span className="font-display text-5xl leading-none">{balance.toLocaleString("fr-FR")}</span>
            <span className="mt-1 text-xs opacity-70">points disponibles</span>
          </div>
        ) : (
          <div className={cn("grid gap-2 px-5 py-3", total <= 6 ? "grid-cols-6" : total <= 10 ? "grid-cols-5" : "grid-cols-7")} aria-label={`${filled} sur ${total}`}
            data-glow={glow || undefined} style={glow ? { background: `radial-gradient(65% 65% at 50% 50%, ${glowColor(backgroundColor)}, ${backgroundColor} 75%)` } : undefined}>
            {Array.from({ length: total }, (_, i) => {
              const on = i < filled;
              const gift = milestones.includes(i + 1);
              const bare = !!stampImageUrl && !gift; // the merchant's own image is drawn as is, no disc behind it
              return (
                <span
                  key={i}
                  data-milestone={gift || undefined}
                  className={cn("grid aspect-square place-items-center overflow-hidden rounded-full border transition-all duration-500", gift && !on && "border-2 border-dashed", bare && "border-0")}
                  style={{
                    borderColor: on ? accentColor : gift ? accentColor : `${foregroundColor}33`,
                    backgroundColor: on && !bare ? accentColor : "transparent",
                    color: on ? backgroundColor : gift ? accentColor : `${foregroundColor}55`,
                    transitionDelay: `${i * 40}ms`,
                  }}
                >
                  {gift ? <Gift className="size-[45%]" strokeWidth={2.2} />
                    : stampImageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={stampImageUrl} alt="" data-stamp-image className={cn("size-[92%] object-contain", !on && "opacity-30 grayscale")} />
                    ) : <StampIcon name={stampIcon} className="size-[45%]" strokeWidth={2.2} />}
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* fields */}
      {!compact && (
        <div className="relative grid grid-cols-2 gap-3 px-5 pt-3">
          <div className="min-w-0">
            <div className="text-[9px] font-semibold uppercase tracking-[0.14em]" style={{ color: labelColor }}>Membre</div>
            <div className="truncate text-sm font-medium">{customerName ?? "Votre nom"}</div>
          </div>
          <div className="min-w-0 text-end">
            <div className="text-[9px] font-semibold uppercase tracking-[0.14em]" style={{ color: labelColor }}>Récompense</div>
            <div className="truncate text-sm font-medium">{rewardTitle ?? programName}</div>
          </div>
        </div>
      )}

      {/* barcode */}
      {hideBarcode ? <div className="h-5" /> : <div className="relative flex flex-col items-center px-5 pb-5 pt-4">
        <div className="grid size-[104px] place-items-center rounded-xl bg-white p-2 text-ink-900">
          {qr ?? <FakeQr />}
        </div>
        {serial && <div className="mt-2 font-mono text-[10px] tracking-[0.2em] opacity-60">{serial}</div>}
      </div>}
    </div>
  );
}

/** Decorative QR placeholder for previews (never scannable). */
function FakeQr() {
  const cells = Array.from({ length: 81 }, (_, i) => ((i * 7919) % 13) % 3 === 0);
  return (
    <div className="grid size-full grid-cols-9 gap-px" aria-hidden>
      {cells.map((on, i) => (
        <span key={i} className={cn("rounded-[1px]", on || [0, 1, 9, 10, 7, 8, 16, 17, 63, 64, 72, 73].includes(i) ? "bg-ink-900" : "bg-transparent")} />
      ))}
    </div>
  );
}
