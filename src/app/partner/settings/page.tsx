import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePartner } from "@/lib/auth/partner";
import { formatTND } from "@/lib/utils";
import { BrandingForm } from "./branding-form";
import { LandingForm } from "./landing-form";
import { PricesForm } from "./prices-form";
import { createClient } from "@/lib/supabase/server";

export default async function PartnerSettings() {
  const { partner } = await requirePartner();
  const t = await getTranslations("partner");
  const h = await getTranslations("partnerHome");
  const { data: plans } = await (await createClient()).from("partner_plans").select("id, label, reference_millimes, display_millimes").eq("partner_id", partner.id).eq("active", true).order("months");
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Card>
        <CardHeader><CardTitle>{t("branding")}</CardTitle></CardHeader>
        <CardContent><BrandingForm partner={{ name: partner.name, logo_path: partner.logo_path, primary_color: partner.primary_color, accent_color: partner.accent_color, support_email: partner.support_email, support_phone: partner.support_phone }} /></CardContent>
      </Card>
      <Card className="lg:col-start-1">
        <CardHeader><CardTitle>{t("landing")}</CardTitle></CardHeader>
        <CardContent><LandingForm partner={{ landing_title: partner.landing_title, landing_subtitle: partner.landing_subtitle, landing_points: partner.landing_points }}
          defaults={{ title: h("title"), subtitle: h("subtitle"), points: (h.raw("points") as string[]).join("\n") }} url={partner.domain ? `https://${partner.domain}` : null} /></CardContent>
      </Card>
      <Card className="lg:col-start-1">
        <CardHeader><CardTitle>{t("pricesTitle")}</CardTitle></CardHeader>
        <CardContent><PricesForm plans={plans ?? []} /></CardContent>
      </Card>
      <Card className="lg:col-start-2 lg:row-start-1">
        <CardHeader><CardTitle>{t("account")}</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div><div className="text-xs text-fg-muted">{t("domain")}</div><div className="font-mono" dir="ltr">{partner.domain ?? "—"}</div></div>
          <div><div className="text-xs text-fg-muted">{t("creditLimit")}</div><div className="font-semibold">{formatTND(partner.credit_limit_millimes)}</div></div>
          <div><div className="text-xs text-fg-muted">{t("shareP")}</div><div className="font-semibold">{Number(partner.share_percent)} %</div></div>
        </CardContent>
      </Card>
    </div>
  );
}
