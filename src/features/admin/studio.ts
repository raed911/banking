"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { isStudioPath, STUDIO_BUCKET, studioUploadPath } from "@/lib/studio";

/** A one-time signed upload into studio/in/ — the phone sends the file straight to storage (no 4.5 MB request limit). */
export async function studioUploadUrl(fileName: string) {
  await requirePlatformAdmin();
  const name = z.string().trim().min(1).max(255).safeParse(fileName);
  if (!name.success) return { ok: false as const };
  const path = studioUploadPath(name.data, new Date(), crypto.randomUUID());
  const { data, error } = await createAdminClient().storage.from(STUDIO_BUCKET).createSignedUploadUrl(path);
  if (error || !data) {
    await logStudio("warn", `sign: ${error?.message ?? "no data"}`, { path });
    return { ok: false as const, error: error?.message ?? "sign" };
  }
  return { ok: true as const, path, token: data.token };
}

const report = z.object({
  stage: z.enum(["picked", "type", "size", "sign", "upload", "done"]),
  detail: z.string().max(300).catch(""),
  files: z.array(z.object({ name: z.string().max(255), type: z.string().max(100), size: z.number().nonnegative() })).max(50),
});

/** What the upload page saw on the phone (files picked, each failure), so a failed upload can be diagnosed from the logs. */
export async function reportStudio(input: z.input<typeof report>) {
  await requirePlatformAdmin();
  const r = report.safeParse(input);
  if (!r.success) return;
  await logStudio(r.data.stage === "picked" || r.data.stage === "done" ? "info" : "warn", `${r.data.stage}${r.data.detail ? `: ${r.data.detail}` : ""}`, { files: r.data.files });
}

async function logStudio(level: "info" | "warn", message: string, context: Record<string, unknown>) {
  await createAdminClient().from("system_logs").insert({ level, source: "admin.studio", message: message.slice(0, 300), context: context as never });
}

export async function deleteStudioFile(path: string) {
  await requirePlatformAdmin();
  if (!isStudioPath(path)) return { ok: false as const };
  const { error } = await createAdminClient().storage.from(STUDIO_BUCKET).remove([path]);
  revalidatePath("/admin/studio");
  return { ok: !error };
}
