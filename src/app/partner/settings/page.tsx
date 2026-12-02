import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePartner } from "@/lib/auth/partner";
import { formatTND } from "@/lib/utils";
import { BrandingForm } from "./branding-form";

export default async function PartnerSettings() {
  const { partner } = await requirePartner();
  const t = await getTranslations("partner");
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Card>
        <CardHeader><CardTitle>{t("branding")}</CardTitle></CardHeader>
        <CardContent><BrandingForm partner={{ name: partner.name, logo_path: partner.logo_path, primary_color: partner.primary_color, accent_color: partner.accent_color, support_email: partner.support_email, support_phone: partner.support_phone }} /></CardContent>
      </Card>
      <Card>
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
