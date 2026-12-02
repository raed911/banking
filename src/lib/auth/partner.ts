import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getAal, isPlatformAdmin, requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export const ADMIN_PARTNER_COOKIE = "vayro_admin_partner";

/**
 * Partner console access: a member of the partner, or a VAYRO admin (MFA) who opened this partner from the admin area
 * (cookie, 8 h, "Quitter" clears it). RLS / SQL checks enforce the same rule on every read and write.
 */
export async function requirePartner() {
  const user = await requireUser("/partner");
  const supabase = await createClient();
  const adminPartner = (await cookies()).get(ADMIN_PARTNER_COOKIE)?.value;
  if (adminPartner && /^[0-9a-f-]{36}$/.test(adminPartner) && (await isPlatformAdmin()) && (await getAal()).current === "aal2") {
    const { data: partner } = await supabase.from("partners").select("*").eq("id", adminPartner).maybeSingle();
    if (partner) return { user, partner, adminView: true };
  }
  const { data: mem } = await supabase.from("partner_members").select("partner_id, role").eq("user_id", user.id).order("created_at").limit(1).maybeSingle();
  if (!mem) redirect("/dashboard");
  const { data: partner } = await supabase.from("partners").select("*").eq("id", mem.partner_id).single();
  return { user, partner: partner!, adminView: false };
}

/** Partner members without a business of their own land on their console. */
export async function partnerIdForUser(userId: string) {
  const { data } = await (await createClient()).from("partner_members").select("partner_id").eq("user_id", userId).limit(1).maybeSingle();
  return data?.partner_id ?? null;
}
