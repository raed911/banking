import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";
import { cookies } from "next/headers";
import { getBrand } from "@/lib/brand";

export default async function MarketingLayout({ children }: { children: React.ReactNode }) {
  if ((await getBrand()).partnerId) return <>{children}</>; // partner domain: its home page has its own header and footer
  // Only decides which header button to show: a cookie check avoids an Auth round-trip on every public page.
  const signedIn = (await cookies()).getAll().some((c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"));
  return (
    <div className="bg-white">
      <SiteHeader signedIn={signedIn} />
      <main>{children}</main>
      <SiteFooter />
    </div>
  );
}
