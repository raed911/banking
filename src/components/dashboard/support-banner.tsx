import { getFormatter, getTranslations } from "next-intl/server";
import { LifeBuoy, LogOut } from "lucide-react";
import { endSupport } from "@/features/admin/actions";

/** Always visible while a VAYRO admin works inside a merchant's account. */
export async function SupportBanner({ merchantId, name, until }: { merchantId: string; name: string; until: string }) {
  const t = await getTranslations("support");
  const format = await getFormatter();
  return (
    <div role="status" data-testid="support-banner" className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-warning-500 px-4 py-2 text-sm font-semibold text-ink-950 print:hidden">
      <span className="flex items-center gap-2"><LifeBuoy className="size-4" />{t("banner", { name, time: format.dateTime(new Date(until), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) })}</span>
      <form action={endSupport.bind(null, merchantId)}>
        <button type="submit" className="flex items-center gap-1.5 rounded-full bg-ink-950 px-3 py-1 text-xs font-semibold text-white"><LogOut className="size-3.5" />{t("leave")}</button>
      </form>
    </div>
  );
}
