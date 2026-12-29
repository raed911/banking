import { getTranslations } from "next-intl/server";
import { AppleWalletForm, GoogleWalletForm, ResendForm } from "@/components/integrations/wallet-forms";
import { AppleSignInSecret } from "@/components/integrations/apple-signin-secret";
import { AnthropicForm, InstagramVayroForm, MetaAppForm } from "@/components/integrations/ai-forms";
import { appOrigin } from "@/lib/request";
import { PageHeader } from "@/components/ui/page-header";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { integrationState } from "@/lib/integration-state";

export default async function AdminIntegrations() {
  await requirePlatformAdmin();
  const t = await getTranslations("integ");
  const [google, apple, resend, meta, anthropic, igVayro] = await Promise.all([integrationState("google_wallet", null), integrationState("apple_wallet", null), integrationState("resend", null), integrationState("meta", null), integrationState("anthropic", null), integrationState("instagram_vayro", null)]);
  return (
    <div className="space-y-6">
      <PageHeader title={t("platformTitle")} description={t("platformSubtitle")} />
      <div className="grid gap-6 xl:grid-cols-2"><GoogleWalletForm state={google} scope={{ kind: "platform" }} /><AppleWalletForm state={apple} scope={{ kind: "platform" }} /><ResendForm state={resend} /><MetaAppForm state={meta} origin={await appOrigin()} /><AnthropicForm state={anthropic} /><InstagramVayroForm state={igVayro} /><AppleSignInSecret defaults={{ teamId: "ATP9UG29MN", keyId: "RV4Y6P35K4", servicesId: "company.vayrocard.web" }} /></div>
    </div>
  );
}
