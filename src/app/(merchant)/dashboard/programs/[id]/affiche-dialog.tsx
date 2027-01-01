"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Download, FileText, Share2 } from "lucide-react";
import { toast } from "sonner";
import { useBrand } from "@/components/brand/brand-context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { AFFICHE_ARABIC, type AfficheLang, type AfficheOffer, type ProgramType } from "@/lib/affiche/copy";
import { jpegToPdf } from "@/lib/affiche/pdf";
import { AFFICHE_FONTS, AFFICHE_IMAGE_WIDTH, AFFICHE_MODELS, AFFICHE_PRINT_WIDTH, afficheTexts, renderAffiche, sampleFilled, type AfficheAssets, type AfficheData, type AfficheModel } from "@/lib/affiche/render";
import type { CardColorsInput } from "@/lib/affiche/theme";
import { isProgressStyle, progressStripSvg, safePalette } from "@/lib/card-templates/styles";
import { cn } from "@/lib/utils";

/** What the poster needs to know about the programme and its card (plain data, prepared by the server page). */
export interface AfficheProgram {
  cardName: string;
  type: ProgramType;
  stampsRequired: number | null;
  offer: AfficheOffer;
  colors: CardColorsInput;
  stampIcon: string;
  glow: boolean;
  milestones: number[];
  logoUrl: string | null;
  stripUrl: string | null;
  stampImageUrl: string | null;
  progress: { style: string; colors: unknown } | null;
  /** print the Arabic line by default (the merchant's country speaks Arabic) */
  arabic: boolean;
}

const THUMB_WIDTH = 300;
/** With a single model there is nothing to pick. */
const MULTI = AFFICHE_MODELS.length > 1;
const LANGS: { id: AfficheLang; label: string }[] = [{ id: "fr", label: "Français" }, { id: "en", label: "English" }];

/** An image ready to be drawn on a canvas; null when it cannot be loaded (the poster is then drawn without it). */
function loadImage(src: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    if (/^https?:/i.test(src)) img.crossOrigin = "anonymous"; // storage sends CORS headers: the canvas stays exportable
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function loadAssets(p: AfficheProgram): Promise<AfficheAssets> {
  const total = Math.max(1, Math.min(p.stampsRequired ?? 10, 20));
  // our own drawing (fixed list of styles, colours checked by safePalette), at the same sample fill as the stamps
  const drawing = p.type !== "points" && p.progress && isProgressStyle(p.progress.style)
    ? progressStripSvg(p.progress.style, total, sampleFilled(total), safePalette(p.colors, p.progress.colors)) : null;
  const [logo, strip, stampImage, progress, apple, google] = await Promise.all([
    loadImage(p.logoUrl), loadImage(p.stripUrl), loadImage(p.stampImageUrl),
    loadImage(drawing ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawing)}` : null),
    loadImage("/brand/wallet/add-to-apple-wallet.png"), loadImage("/brand/wallet/add-to-google-wallet.png"),
  ]);
  return { logo, strip, stampImage, progress, apple, google };
}

/** The canvas only draws with fonts that are already loaded: fetch the files the poster's own characters need. */
async function loadFonts(texts: string) {
  if (!document.fonts?.load) return;
  const sample = `${texts} ${AFFICHE_ARABIC.scan} ${AFFICHE_ARABIC.card}`;
  await Promise.all(AFFICHE_FONTS.map((face) => document.fonts.load(face, sample).catch(() => null)));
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("canvas export failed"))), type, quality));

/**
 * Draws one poster and exports it as a picture. A browser that refuses to export the canvas (it judged one of the
 * merchant's pictures foreign) gets the poster drawn again with the badges only: a plainer poster rather than none.
 */
async function exportPoster(data: AfficheData, assets: AfficheAssets, model: AfficheModel, width: number, type: "image/png" | "image/jpeg", quality?: number) {
  const draw = async (a: AfficheAssets) => {
    const canvas = document.createElement("canvas"); // a fresh one each time: a canvas that was refused once stays refused
    try { renderAffiche(canvas, data, a, model, width); return await toBlob(canvas, type, quality); }
    finally { canvas.width = canvas.height = 0; } // hand the memory back at once (phones)
  };
  try { return await draw(assets); }
  catch { return await draw({ apple: assets.apple, google: assets.google }); }
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Phones (and a few desktops) can hand a picture to the system share sheet: photos, WhatsApp, AirDrop, printing. */
const canShareFiles = () => {
  try { return typeof navigator !== "undefined" && typeof navigator.canShare === "function" && navigator.canShare({ files: [new File([new Blob(["-"], { type: "image/png" })], "affiche.png", { type: "image/png" })] }); }
  catch { return false; }
};

export function AfficheDialog({ open, onOpenChange, url, fileBase, merchantName, program }: {
  open: boolean; onOpenChange: (open: boolean) => void; url: string; fileBase: string; merchantName: string; program: AfficheProgram;
}) {
  const t = useTranslations("programs.enroll");
  const locale = useLocale();
  const brand = useBrand();
  const [model, setModel] = useState<AfficheModel>(AFFICHE_MODELS[0]);
  const [lang, setLang] = useState<AfficheLang>(locale === "en" ? "en" : "fr");
  const [arabic, setArabic] = useState(program.arabic);
  const [thumbs, setThumbs] = useState<{ key: string; urls: Partial<Record<AfficheModel, string>> }>({ key: "", urls: {} });
  const [full, setFull] = useState<{ key: string; url: string; blob: Blob } | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<"pdf" | "share" | null>(null);
  const [share] = useState(canShareFiles); // the dialog only exists in the browser once opened: no server markup depends on it
  const assets = useRef<{ for: AfficheProgram; promise: Promise<AfficheAssets> } | null>(null);
  const urls = useRef<{ thumbs: string[]; full: string | null }>({ thumbs: [], full: null });

  const data = useMemo<AfficheData>(() => ({
    merchantName, cardName: program.cardName, type: program.type, stampsRequired: program.stampsRequired, offer: program.offer, colors: program.colors,
    stampIcon: program.stampIcon, glow: program.glow, milestones: program.milestones, url, lang, arabic, brand: { partner: brand.partner, name: brand.name },
  }), [merchantName, program, url, lang, arabic, brand.partner, brand.name]);
  const key = useMemo(() => JSON.stringify(data), [data]);
  const fullKey = `${model}|${key}`;

  // everything the drawing needs, loaded once per programme
  const ready = useMemo(() => async () => {
    if (assets.current?.for !== program) assets.current = { for: program, promise: loadAssets(program) };
    const [A] = await Promise.all([assets.current.promise, loadFonts(afficheTexts(data))]);
    return A;
  }, [program, data]);

  // small pictures of every model, in the merchant's own colours
  useEffect(() => {
    if (!open || !url || !MULTI) return;
    let cancelled = false;
    (async () => {
      try {
        const A = await ready(), made: Partial<Record<AfficheModel, string>> = {};
        for (const m of AFFICHE_MODELS) {
          if (cancelled) break;
          made[m] = URL.createObjectURL(await exportPoster(data, A, m, THUMB_WIDTH, "image/jpeg", 0.85));
        }
        if (cancelled) { Object.values(made).forEach((u) => URL.revokeObjectURL(u)); return; }
        const old = urls.current.thumbs;
        urls.current.thumbs = Object.values(made);
        setThumbs({ key, urls: made });
        old.forEach((u) => URL.revokeObjectURL(u));
      } catch { /* the big preview reports the failure */ }
    })();
    return () => { cancelled = true; };
  }, [open, url, data, key, ready]);

  // the chosen model at export size: what is shown, downloaded and shared
  useEffect(() => {
    if (!open || !url) return;
    let cancelled = false;
    (async () => {
      try {
        const A = await ready();
        if (cancelled) return;
        const blob = await exportPoster(data, A, model, AFFICHE_IMAGE_WIDTH, "image/png");
        if (cancelled) return;
        const old = urls.current.full, next = URL.createObjectURL(blob);
        urls.current.full = next;
        setFull({ key: fullKey, url: next, blob });
        setFailed(false);
        if (old) URL.revokeObjectURL(old);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, [open, url, data, model, fullKey, ready]);

  useEffect(() => () => { const u = urls.current; [...u.thumbs, u.full].forEach((x) => { if (x) URL.revokeObjectURL(x); }); }, []);

  const current = full?.key === fullKey ? full : null;
  const placeholder = thumbs.key === key ? thumbs.urls[model] : undefined;

  async function downloadPdf() {
    setBusy("pdf");
    try {
      const jpeg = new Uint8Array(await (await exportPoster(data, await ready(), model, AFFICHE_PRINT_WIDTH, "image/jpeg", 0.93)).arrayBuffer());
      save(new Blob([jpegToPdf(jpeg, { page: "A4", title: `${t("poster")} · ${merchantName}` }) as BlobPart], { type: "application/pdf" }), `${fileBase}.pdf`);
    } catch {
      toast.error(t("posterError"));
    } finally {
      setBusy(null);
    }
  }

  async function shareImage() {
    if (!current) return;
    setBusy("share");
    try {
      await navigator.share({ files: [new File([current.blob], `${fileBase}.png`, { type: "image/png" })], title: merchantName });
    } catch (e) {
      // closing the share sheet is not an error
      if (!(e instanceof DOMException && e.name === "AbortError")) toast.error(t("posterError"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={t("posterTitle")} description={t("posterDesc")} className="sm:max-w-3xl">
        {/* phone: the poster with the models beside it, then the buttons; wider screens: the poster on the left, everything else on the right */}
        <div className={cn("grid gap-x-3 gap-y-4 sm:grid-cols-[minmax(0,1fr)_17.5rem] sm:grid-rows-[auto_auto_auto_1fr] sm:gap-x-5",
          "sm:[grid-template-areas:'preview_picker'_'preview_actions'_'preview_options'_'preview_hint']",
          MULTI ? "grid-cols-[minmax(0,1fr)_4.75rem] [grid-template-areas:'preview_picker'_'actions_actions'_'options_options'_'hint_hint']" : "[grid-template-areas:'preview'_'actions'_'options'_'hint']")}>
          <div className="min-w-0 [grid-area:preview]">
            <div className="relative mx-auto aspect-[1000/1414] w-full max-w-[15rem] overflow-hidden rounded-2xl border border-border bg-surface-sunken shadow-sm sm:max-w-[min(100%,calc((92dvh-11rem)/1.414))]" dir="ltr">
              {(current?.url ?? placeholder) && (
                // eslint-disable-next-line @next/next/no-img-element -- a picture drawn in this browser (blob URL)
                <img src={current?.url ?? placeholder} alt={t("posterTitle")} data-testid="affiche-preview" data-ready={current ? model : undefined}
                  className={cn("size-full object-contain transition-opacity", !current && "opacity-60")} />
              )}
              {!current && !failed && <div className="absolute inset-0 grid place-items-center"><Spinner /></div>}
              {failed && <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-fg-muted">{t("posterError")}</p>}
            </div>
          </div>
          {MULTI && (
            <div className="[grid-area:picker]">
              <p className="mb-2 hidden text-xs font-semibold uppercase tracking-[0.12em] text-fg-subtle sm:block">{t("posterModel")}</p>
              <div className="flex flex-col gap-2 sm:grid sm:grid-cols-3" role="radiogroup" aria-label={t("posterModel")}>
                {AFFICHE_MODELS.map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={model === m} onClick={() => setModel(m)} data-testid={`affiche-model-${m}`}
                    className={cn("overflow-hidden rounded-xl border bg-surface p-1 text-center text-xs font-medium transition", model === m ? "border-ink-900 ring-2 ring-ink-900/15" : "border-border text-fg-muted hover:border-border-strong")}>
                    <span className="block aspect-[1000/1414] overflow-hidden rounded-lg bg-surface-sunken" dir="ltr">
                      {/* eslint-disable-next-line @next/next/no-img-element -- a picture drawn in this browser (blob URL) */}
                      {thumbs.urls[m] && <img src={thumbs.urls[m]} alt="" className="size-full object-cover" />}
                    </span>
                    <span className="sr-only truncate sm:not-sr-only sm:mt-1 sm:block sm:pb-0.5">{t(`posterModels.${m}`)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex flex-col gap-2 [grid-area:actions]">
            {/* on a phone the share sheet is the useful door: photos, WhatsApp to the print shop, AirDrop, printing */}
            {share && <Button onClick={shareImage} disabled={!current} loading={busy === "share"} data-testid="affiche-share"><Share2 />{t("posterShare")}</Button>}
            <Button variant={share ? "secondary" : "primary"} onClick={() => current && save(current.blob, `${fileBase}.png`)} disabled={!current} data-testid="affiche-image"><Download />{t("posterImage")}</Button>
            <Button variant="secondary" onClick={downloadPdf} disabled={!current} loading={busy === "pdf"} data-testid="affiche-pdf"><FileText />{t("posterPdf")}</Button>
          </div>
          <div className="space-y-3 rounded-xl border border-border p-3 text-sm [grid-area:options]">
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium">{t("posterLanguage")}</span>
              <div className="flex rounded-lg bg-surface-sunken p-0.5" role="radiogroup" aria-label={t("posterLanguage")}>
                {LANGS.map((l) => (
                  <button key={l.id} type="button" role="radio" aria-checked={lang === l.id} onClick={() => setLang(l.id)} data-testid={`affiche-lang-${l.id}`}
                    className={cn("rounded-md px-2.5 py-1 text-xs font-medium transition", lang === l.id ? "bg-surface text-fg shadow-xs" : "text-fg-muted hover:text-fg")}>{l.label}</button>
                ))}
              </div>
            </div>
            <label className="flex items-center justify-between gap-3 font-medium">
              {t("posterArabic")}
              <Switch checked={arabic} onCheckedChange={setArabic} data-testid="affiche-arabic" />
            </label>
          </div>
          <p className="text-xs leading-relaxed text-fg-muted [grid-area:hint]">{t("posterHint")}{share ? ` ${t("posterHintShare")}` : ""}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
