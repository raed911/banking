import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LogOut, ShieldCheck } from "lucide-react";
import { requirePartner } from "@/lib/auth/partner";
import { leavePartner } from "@/features/partners/actions";
import { publicAssetUrl } from "@/lib/storage";
import { PartnerNav } from "./partner-nav";

export const metadata = { title: "Espace partenaire" };

export default async function PartnerLayout({ children }: { children: React.ReactNode }) {
  const { partner, adminView } = await requirePartner();
  const t = await getTranslations("partner");
  const logo = publicAssetUrl(partner.logo_path);
  return (
    <div className="min-h-dvh bg-bg">
      {adminView && (
        <div role="status" data-testid="partner-admin-banner" className="flex flex-wrap items-center justify-center gap-3 bg-warning-500 px-4 py-2 text-sm font-semibold text-ink-950">
          <ShieldCheck className="size-4" />{t("adminBanner", { name: partner.name })}
          <form action={leavePartner}><button type="submit" className="flex items-center gap-1.5 rounded-full bg-ink-950 px-3 py-1 text-xs text-white"><LogOut className="size-3.5" />{t("leave")}</button></form>
        </div>
      )}
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <Link href="/partner" className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- partner logo from public storage */}
            {logo ? <img src={logo} alt="" className="h-9 max-w-32 object-contain" /> : <span className="grid size-9 place-items-center rounded-lg font-bold" style={{ background: partner.primary_color, color: partner.accent_color }}>{partner.name.slice(0, 1)}</span>}
            <span><span className="block font-semibold leading-tight">{partner.name}</span><span className="text-xs text-fg-muted">{t("title")}</span></span>
          </Link>
          <PartnerNav />
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
