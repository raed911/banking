import "server-only";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export const SALES_REF_COOKIE = "vayro_rep";

/** The signed-in user's sales rep id (links the account by its email the first time), or null. */
export async function salesRepIdForUser() {
  const { data } = await (await createClient()).rpc("my_sales_rep");
  return (data as string | null) ?? null;
}

/** Sales portal access: the rep sees its own figures only (RLS and SQL checks enforce it). */
export async function requireSalesRep() {
  const user = await requireUser("/sales");
  const id = await salesRepIdForUser();
  if (!id) redirect("/dashboard");
  const { data: rep } = await (await createClient()).from("sales_reps").select("*").eq("id", id).single();
  return { user, rep: rep! };
}
