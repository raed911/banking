import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ReviewPage, type ReviewPageData } from "@/components/reviews/review-page";

const load = async (token: string) => (await createAdminClient().rpc("review_page", { p_token: token })).data as ReviewPageData | null;

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }) {
  const d = await load((await params).token);
  return { title: d ? (await getTranslations("public.review"))("metaTitle", { name: d.name }) : "" };
}

export default async function CardReviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const data = await load(token);
  if (!data?.ok) notFound();
  return <ReviewPage data={data} googleHref={`/c/${token}/avis/google`} token={token} backHref={`/c/${token}`} />;
}
