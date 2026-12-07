import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { publicAssetUrl } from "@/lib/storage";
import { ReviewChoice } from "./review-choice";

export type ReviewPageData = { ok: boolean; name: string; logo_path: string | null; brand_color: string | null; has_google: boolean; source: "card" | "qr" };

export async function ReviewPage({ data, googleHref, token, merchant, backHref }: { data: ReviewPageData; googleHref: string; token?: string; merchant?: string; backHref?: string }) {
  const t = await getTranslations("public.review");
  const logo = publicAssetUrl(data.logo_path);
  return (
    <main className="mx-auto max-w-md px-4 pb-12 pt-10">
      <div className="text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {logo ? <img src={logo} alt="" className="mx-auto size-16 rounded-2xl object-cover" /> : (
          <span className="mx-auto grid size-16 place-items-center rounded-2xl text-2xl font-bold text-white" style={{ background: data.brand_color ?? "#101828" }}>{data.name.slice(0, 1)}</span>
        )}
        <h1 className="mt-4 font-display text-2xl font-semibold leading-tight" data-testid="review-title">{t("title", { name: data.name })}</h1>
        <p className="mt-2 text-sm text-fg-muted">{t("subtitle")}</p>
      </div>
      <div className="mt-6">
        <ReviewChoice name={data.name} googleHref={data.has_google ? googleHref : null} token={token} merchant={merchant} askContact={data.source === "qr"} />
      </div>
      {backHref && <p className="mt-6 text-center"><Link href={backHref} className="text-sm text-fg-muted underline">{t("back")}</Link></p>}
    </main>
  );
}
