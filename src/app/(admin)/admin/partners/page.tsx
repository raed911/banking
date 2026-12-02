import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatTND } from "@/lib/utils";
import { NewPartnerForm } from "./partner-forms";

export default async function AdminPartners() {
  await requirePlatformAdmin();
  const t = await getTranslations("admin.partners");
  const { data } = await (await createClient()).rpc("admin_partners");
  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("subtitle")} />
      <Card>
        <CardContent className="p-0 sm:p-0">
          {!data?.length ? <p className="p-6 text-sm text-fg-muted">{t("none")}</p> : (
            <ul className="divide-y divide-border" data-testid="admin-partners">
              {data.map((p) => {
                const c = p.credit as { limit: number; used: number; open_due: number; unsettled_share: number; overdue_days: number; pending_approvals: number };
                return (
                  <li key={p.id}>
                    <Link href={`/admin/partners/${p.id}`} className="flex flex-wrap items-center gap-4 px-6 py-4 text-sm hover:bg-surface-muted">
                      <span className="min-w-0 flex-1"><span className="block font-semibold">{p.name}</span><span className="font-mono text-xs text-fg-muted">{p.domain ?? p.slug}</span></span>
                      <Badge tone={p.status === "active" ? "success" : "danger"}>{p.status === "active" ? t("active") : t("suspended")}</Badge>
                      {c.pending_approvals > 0 && <Badge tone="warning">{t("approvals")} · {c.pending_approvals}</Badge>}
                      <span className="text-end"><span className="block text-xs text-fg-muted">{t("merchants")}</span>{p.merchants}</span>
                      <span className="text-end"><span className="block text-xs text-fg-muted">{t("used")}</span>{formatTND(c.used)} / {formatTND(c.limit)}</span>
                      <span className="text-end"><span className="block text-xs text-fg-muted">{t("due")}</span><span className="font-semibold">{formatTND(c.open_due + c.unsettled_share)}</span>{c.overdue_days > 0 && <span className="block text-xs text-danger-700">{t("overdue")} {t("days", { count: c.overdue_days })}</span>}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card><CardHeader><CardTitle>{t("new")}</CardTitle></CardHeader><CardContent><NewPartnerForm /></CardContent></Card>
    </div>
  );
}
