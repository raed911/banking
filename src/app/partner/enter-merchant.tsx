"use client";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { LogIn } from "lucide-react";
import { toast } from "sonner";
import { partnerEnterMerchant } from "@/features/partners/actions";
import { Button } from "@/components/ui/button";

/** Open the business's account (as owner, for a few hours; the business is told) to set it up for them. */
export function EnterMerchantButton({ merchantId, disabled }: { merchantId: string; disabled?: boolean }) {
  const t = useTranslations("partner");
  const [hours, setHours] = useState(8);
  const [pending, start] = useTransition();
  return (
    <span className="flex items-center gap-1" title={t("manageHint")}>
      <select value={hours} onChange={(e) => setHours(Number(e.target.value))} aria-label={t("manageHours")} className="h-8 rounded-lg border border-border-strong bg-surface px-1.5 text-xs">
        {[2, 8, 24].map((h) => <option key={h} value={h}>{h} h</option>)}
      </select>
      <Button size="sm" variant="ghost" disabled={disabled || pending} onClick={() => start(async () => { const r = await partnerEnterMerchant(merchantId, hours); if (r && !r.ok) toast.error(t.has(`errors.${r.error}`) ? t(`errors.${r.error}` as "errors.generic") : t("errors.generic")); })}><LogIn className="size-4" />{t("manage")}</Button>
    </span>
  );
}
