import { AccessBanner } from "@/components/dashboard/access-banner";
import { MobileNav } from "@/components/dashboard/mobile-nav";
import { Sidebar } from "@/components/dashboard/sidebar";
import { getMemberships, isPlatformAdmin, requireMerchant } from "@/lib/auth/session";
import { accessState, getSubscription } from "@/lib/merchant";
import { redirect } from "next/navigation";
import { can, isDriverOnly } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { SupportBanner } from "@/components/dashboard/support-banner";
import { DemoBanner } from "@/components/dashboard/demo-banner";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, membership, permissions } = await requireMerchant();
  // a driver ("Livreur") only has the delivery page
  if (isDriverOnly(permissions)) redirect("/livreur");
  const [memberships, admin, sub, profile] = await Promise.all([
    getMemberships(),
    isPlatformAdmin(),
    getSubscription(membership.merchant.id),
    (await createClient()).from("profiles").select("full_name").eq("id", user.id).single(),
  ]);
  const shell = {
    permissions,
    workspaces: memberships.map((m) => ({ id: m.merchant.id, name: m.merchant.name, role: m.support_until ? "Support" : m.role.name, color: m.merchant.brand_color })),
    activeId: membership.merchant.id,
    user: { name: profile.data?.full_name || user.email!.split("@")[0]!, email: user.email! },
    isAdmin: admin,
  };
  const access = accessState(membership.merchant.status, sub);
  return (
    <div className="min-h-dvh">
      {membership.support_until && <SupportBanner merchantId={membership.merchant.id} name={membership.merchant.name} until={membership.support_until} />}
      {membership.merchant.is_demo && <DemoBanner />}
      <div className="print:hidden"><Sidebar {...shell} /><MobileNav {...shell} /></div>
      <div className="lg:ps-[264px] print:ps-0">
        <main className="mx-auto w-full max-w-[1280px] px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-12 lg:pt-8 print:p-0">
          {!membership.merchant.is_demo && <div className="mb-6 empty:hidden print:hidden"><AccessBanner state={access.state} daysLeft={access.daysLeft} canBill={can(permissions, "billing.manage")} /></div>}
          {children}
        </main>
      </div>
    </div>
  );
}
