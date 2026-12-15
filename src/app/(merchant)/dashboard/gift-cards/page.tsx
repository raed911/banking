import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/ui/page-header";
import { requireMerchant } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { baseUrlForMerchant } from "@/lib/brand";
import { giftEffectiveStatus } from "@/lib/gift-cards/format";
import { GiftCardsManager, type GiftRow } from "./gift-cards-manager";

export async function generateMetadata() {
  return { title: (await getTranslations("giftCards"))("title") };
}

export default async function GiftCardsPage() {
  const { merchantId, permissions } = await requireMerchant();
  const t = await getTranslations("giftCards");
  const canSee = can(permissions, "coupons.manage") || can(permissions, "coupons.redeem");
  const supabase = await createClient();
  const { data } = canSee
    ? await supabase.from("gift_cards").select("id, public_token, serial, status, title, amount_millimes, sender_name, recipient_name, recipient_email, holder_name, expires_at, claimed_at, used_at, email_sent_at, email_error, created_at")
      .eq("merchant_id", merchantId).order("created_at", { ascending: false }).limit(300)
    : { data: [] };
  const base = await baseUrlForMerchant(merchantId);
  const rows: GiftRow[] = (data ?? []).map(({ public_token, ...g }) => ({ ...g, status: giftEffectiveStatus(g), url: `${base}/g/${public_token}` }));
  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("subtitle")} />
      <GiftCardsManager rows={rows} canEdit={can(permissions, "coupons.manage")} />
    </div>
  );
}
