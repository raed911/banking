import { getTranslations } from "next-intl/server";
import { enabledSocialProviders } from "@/lib/auth/providers";
import { RegisterForm } from "./register-form";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("signUp") };
}

export default async function RegisterPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  return <RegisterForm next={(await searchParams).next} providers={await enabledSocialProviders()} />;
}
