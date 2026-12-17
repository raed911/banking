"use server";
import { revalidatePath } from "next/cache";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { appOrigin } from "@/lib/request";
import { diagnoseIg, igConnection, saveDiagnosis, subscribeIgWebhook } from "@/lib/ig-sales/connect";
import { IG_WEBHOOK_PATH } from "@/lib/ig-sales/webhook";

export type ConnectState = { ok?: boolean; error?: string; report?: string } | null;

/** «ربط الاستقبال»: subscribes the Instagram account (and its Facebook Page) to the app's webhooks; shows Meta's exact answers. */
export async function connectIgWebhook(): Promise<ConnectState> {
  const user = await requirePlatformAdmin();
  const c = await igConnection();
  if (!c) return { error: "not_configured" };
  const r = await subscribeIgWebhook(c);
  await createAdminClient().from("audit_logs").insert({ merchant_id: null, actor_id: user.id, actor_type: "admin", action: "ig_sales.webhook_subscribe", entity_type: "integration", entity_id: "instagram_vayro", details: { ok: r.ok } });
  revalidatePath("/admin/ig-sales/connect");
  return { ok: r.ok, report: r.report };
}

/** «تشخيص»: read-only. The text never contains the token or the app secret. */
export async function diagnoseIgConnection(): Promise<ConnectState> {
  await requirePlatformAdmin();
  const c = await igConnection();
  if (!c) return { error: "not_configured" };
  const report = await diagnoseIg(c, `${await appOrigin()}${IG_WEBHOOK_PATH}`);
  await saveDiagnosis(report);
  return { ok: true, report };
}
