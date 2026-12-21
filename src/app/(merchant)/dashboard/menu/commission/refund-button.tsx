"use client";
import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { markDriverRefunded } from "@/features/menu/online-actions";

/** After a failed delivery, the restaurant gives the driver his food money back: one tap to note it. */
export function RefundButton({ id, refunded, amount }: { id: string; refunded: boolean; amount: string }) {
  const t = useTranslations("tableMenu.commission");
  const [pending, start] = useTransition();
  if (refunded) return <span className="mt-1 inline-flex items-center gap-1 text-xs text-success-700"><Check className="size-3" />{t("refunded")}</span>;
  return (
    <Button size="sm" variant="secondary" className="mt-1" disabled={pending}
      onClick={() => start(async () => { const r = await markDriverRefunded(id); if (r.ok) toast.success(t("refunded")); else toast.error(t("error")); })}>
      {t("markRefunded", { amount })}
    </Button>
  );
}
