"use client";
import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { UtensilsCrossed } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { setupMenu } from "@/features/menu/actions";

/** Shown until the business turns its menu on. */
export function MenuSetup({ canManage }: { canManage: boolean }) {
  const t = useTranslations("tableMenu");
  const [pending, start] = useTransition();
  return (
    <EmptyState icon={<UtensilsCrossed />} title={t("setup.title")} description={t("setup.body")}
      action={canManage
        ? <Button loading={pending} onClick={() => start(async () => { const r = await setupMenu(); if (!r.ok) toast.error(t(`errors.${r.error}` as "errors.generic")); })}>{t("setup.cta")}</Button>
        : <p className="text-sm text-fg-muted">{t("setup.noRights")}</p>} />
  );
}
