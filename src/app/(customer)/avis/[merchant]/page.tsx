import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { ReviewPage, type ReviewPageData } from "@/components/reviews/review-page";

const load = async (id: string) => (z.uuid().safeParse(id).success ? ((await createAdminClient().rpc("review_page", { p_merchant: id })).data as ReviewPageData | null) : null);

export async function generateMetadata({ params }: { params: Promise<{ merchant: string }> }) {
  const d = await load((await params).merchant);
  return { title: d ? (await getTranslations("public.review"))("metaTitle", { name: d.name }) : "" };
}

/** Review page reached from the QR code at the counter (no card needed). */
export default async function QrReviewPage({ params }: { params: Promise<{ merchant: string }> }) {
  const { merchant } = await params;
  const data = await load(merchant);
  if (!data?.ok) notFound();
  return <ReviewPage data={data} googleHref={`/avis/${merchant}/google`} merchant={merchant} />;
}
