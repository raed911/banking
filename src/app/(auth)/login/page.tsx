import { getTranslations } from "next-intl/server";
import { enabledSocialProviders } from "@/lib/auth/providers";
import { LoginForm } from "./login-form";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("signIn") };
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return <LoginForm next={next} initialError={error} providers={await enabledSocialProviders()} />;
}
