import { getTranslations } from "next-intl/server";
import { Check, X } from "lucide-react";
import { requireMerchant } from "@/lib/auth/session";
import { PrintButton } from "@/components/ui/print-button";

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl border border-border bg-surface p-5 print:break-inside-avoid">
      <h2 className="mb-3 flex items-center gap-3 text-lg font-semibold"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-ink-900 text-sm text-lime-300">{n}</span>{title}</h2>
      {children}
    </section>
  );
}

/** How a restaurant photographs a dish (100–150 photos) so it can be turned into a 3D model (photogrammetry). */
export default async function PhotoGuidePage() {
  await requireMerchant();
  const t = await getTranslations("tableMenu.guide");
  const list = (k: string) => t.raw(k) as string[];
  const rounds = t.raw("rounds") as { t: string; d: string; n: string }[];
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="rounded-3xl bg-ink-900 p-6 text-white">
        <h2 className="text-2xl font-semibold tracking-[-0.02em]">{t("title")}</h2>
        <p className="mt-2 text-sm text-ink-200">{t("intro")}</p>
        <div className="mt-4 flex flex-wrap gap-2">{list("pills").map((p) => <span key={p} className="rounded-full border border-lime-300/40 bg-white/5 px-3 py-1 text-xs font-medium">{p}</span>)}</div>
      </header>

      <Step n={1} title={t("s1")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-success-50 p-4 dark:bg-success-500/10"><h3 className="mb-2 font-medium text-success-700">{t("yesTitle")}</h3>
            <ul className="space-y-1.5 text-sm">{list("yes").map((x) => <li key={x} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-success-700" />{x}</li>)}</ul></div>
          <div className="rounded-2xl bg-danger-50 p-4 dark:bg-danger-500/10"><h3 className="mb-2 font-medium text-danger-700">{t("noTitle")}</h3>
            <ul className="space-y-1.5 text-sm">{list("no").map((x) => <li key={x} className="flex gap-2"><X className="mt-0.5 size-4 shrink-0 text-danger-700" />{x}</li>)}</ul></div>
        </div>
      </Step>

      <Step n={2} title={t("s2")}>
        <p className="text-sm">{t("s2Body")}</p>
        <figure className="mt-3">
          <svg viewBox="0 0 360 250" role="img" aria-label={t("figure")} className="mx-auto block h-auto w-full max-w-md">
            <rect x="0" y="214" width="360" height="36" rx="6" fill="#ece5da" />
            <g fill="none" stroke="#c9a25e" strokeWidth="2.5" strokeDasharray="7 6"><ellipse cx="180" cy="196" rx="150" ry="20" /><ellipse cx="180" cy="122" rx="122" ry="16" /><ellipse cx="180" cy="50" rx="70" ry="11" /></g>
            <g fill="#c9a25e"><path d="M96 214 l14 -6 l-2 12 z" /><path d="M118 136 l13 -5 l-2 11 z" /><path d="M146 60 l11 -4 l-2 9 z" /></g>
            <ellipse cx="180" cy="214" rx="66" ry="9" fill="#fff" stroke="#1d1712" strokeWidth="2" />
            <path d="M126 212 Q180 178 234 212" fill="#e8a65a" stroke="#1d1712" strokeWidth="2" />
            <g stroke="#1d1712" strokeWidth="1.6" strokeDasharray="3 4" opacity=".45"><path d="M318 190 L236 205" /><path d="M290 117 L226 196" /><path d="M238 46 L200 188" /></g>
            <g><rect x="314" y="180" width="34" height="24" rx="6" fill="#16110c" /><circle cx="331" cy="192" r="7" fill="#e2c48c" />
              <rect x="286" y="106" width="34" height="24" rx="6" fill="#16110c" /><circle cx="303" cy="118" r="7" fill="#e2c48c" />
              <rect x="234" y="34" width="34" height="24" rx="6" fill="#16110c" /><circle cx="251" cy="46" r="7" fill="#e2c48c" /></g>
            <g fontWeight="700" fontSize="15" fill="#16110c" textAnchor="middle" direction="ltr">
              <circle cx="331" cy="164" r="12" fill="#e2c48c" /><text x="331" y="169">1</text>
              <circle cx="303" cy="90" r="12" fill="#e2c48c" /><text x="303" y="95">2</text>
              <circle cx="251" cy="18" r="12" fill="#e2c48c" /><text x="251" y="23">3</text></g>
          </svg>
          <figcaption className="mt-1 text-center text-xs text-fg-muted">{t("figure")}</figcaption>
        </figure>
        <div className="mt-3 space-y-2">
          {rounds.map((r, i) => (
            <div key={r.t} className="grid grid-cols-[40px_1fr_auto] items-center gap-3 rounded-2xl bg-surface-sunken px-3 py-2.5">
              <span className="grid size-10 place-items-center rounded-xl bg-ink-900 font-semibold text-lime-300">{i < 3 ? i + 1 : "+"}</span>
              <span><b className="block text-sm">{r.t}</b><small className="text-xs text-fg-muted">{r.d}</small></span>
              <span className="font-semibold" dir="ltr">{r.n}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-center font-semibold">{t("total")}</p>
        <p className="mt-3 rounded-xl border-s-4 border-lime-400 bg-lime-50 p-3 text-sm dark:bg-lime-300/10">💡 {t("tip")}</p>
      </Step>

      <Step n={3} title={t("s3")}>
        <ul className="list-disc space-y-1.5 ps-5 text-sm">{list("rules").map((x) => <li key={x}>{x}</li>)}</ul>
      </Step>
      <Step n={4} title={t("s4")}><p className="text-sm">{t("s4Body")}</p></Step>
      <Step n={5} title={t("s5")}>
        <ol className="list-decimal space-y-1.5 ps-5 text-sm">{list("send").map((x) => <li key={x}>{x}</li>)}</ol>
        <p className="mt-3 text-sm text-fg-muted">{t("after")}</p>
      </Step>
      <div className="flex justify-end print:hidden"><PrintButton label={t("print")} /></div>
    </div>
  );
}
