import { redirect } from "next/navigation";
import { VerifyCodeForm } from "@/components/auth/verify-code-form";

export const metadata = { title: "Code de confirmation" };

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ email?: string; next?: string }> }) {
  const { email, next } = await searchParams;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) redirect("/register");
  return <VerifyCodeForm email={email} next={next} />;
}
