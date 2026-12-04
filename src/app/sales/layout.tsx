import { getTranslations } from "next-intl/server";
import { LogOut } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { requireSalesRep } from "@/lib/auth/sales";
import { signOut } from "@/features/auth/actions";

export const metadata = { title: "Espace commercial" };

export default async function SalesLayout({ children }: { children: React.ReactNode }) {
  const { rep } = await requireSalesRep();
  const t = await getTranslations("sales");
  return (
    <div className="min-h-dvh bg-bg">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Logo size={26} />
            <span className="hidden text-xs font-medium uppercase tracking-[0.14em] text-fg-subtle sm:inline">{t("title")}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm font-medium sm:inline">{rep.full_name}</span>
            <form action={signOut}><button type="submit" className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm text-fg-muted hover:text-fg"><LogOut className="size-4" />{t("signOut")}</button></form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
