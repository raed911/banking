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
  if (error || !data) return { ok: false as const };
  return { ok: true as const, path, token: data.token };
}

export async function deleteStudioFile(path: string) {
  await requirePlatformAdmin();
  if (!isStudioPath(path)) return { ok: false as const };
  const { error } = await createAdminClient().storage.from(STUDIO_BUCKET).remove([path]);
  revalidatePath("/admin/studio");
  return { ok: !error };
}
