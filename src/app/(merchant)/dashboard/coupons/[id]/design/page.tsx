import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { requireMerchant } from "@/lib/auth/session";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { couponHeadline, resolveCouponDesign, type CouponKind } from "@/lib/wallet/coupon-pass";
import { CouponDesigner } from "./coupon-designer";

export default async function CouponDesignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { merchantId, permissions, membership } = await requireMerchant();
  const t = await getTranslations("coupons");
  const supabase = await createClient();
  const { data: c } = await supabase.from("coupons").select("id, name, code, kind, value, background_color, foreground_color, label_color, accent_color, logo_text, logo_path, strip_path").eq("merchant_id", merchantId).eq("id", id).maybeSingle();
  if (!c) notFound();
  // what the coupon looks like without its own design: the merchant's (first) loyalty card design
  const { data: card } = await supabase.from("card_designs").select("background_color, foreground_color, label_color, accent_color, logo_text, logo_path").eq("merchant_id", merchantId).limit(1).maybeSingle();
  const merchant = { name: membership.merchant.name, logo_path: membership.merchant.logo_path };
  const inherited = resolveCouponDesign({}, card, merchant);
  const own = c.background_color ? resolveCouponDesign(c, card, merchant) : null;
  return (
    <div className="space-y-6">
      <Link href="/dashboard/coupons" className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"><ArrowLeft className="size-4 rtl:rotate-180" />{t("back")}</Link>
      <PageHeader title={`${t("designTitle")} · ${c.name}`} description={t("designDesc")} />
      <CouponDesigner couponId={c.id} merchantId={merchantId} code={c.code} name={c.name} headline={couponHeadline(c.kind as CouponKind, c.value, membership.merchant.locale)}
        own={own} inherited={inherited} canEdit={can(permissions, "coupons.manage")} />
    </div>
  );
}
