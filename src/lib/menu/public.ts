import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PublicMenu } from "./page-html";

const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/;
export const isMenuSlug = (s: unknown): s is string => typeof s === "string" && SLUG.test(s);

/** The public menu of a business (null when unknown, closed or offline). Read on the server only. */
export async function getPublicMenu(slug: string): Promise<PublicMenu | null> {
  if (!isMenuSlug(slug)) return null;
  const { data, error } = await createAdminClient().rpc("menu_public", { p_slug: slug });
  if (error || !data) return null;
  return data as unknown as PublicMenu;
}

/** Changes with every deployment, so phones fetch the new menu script and styles. */
export const menuAssetVersion = () => (process.env.VERCEL_GIT_COMMIT_SHA ?? "dev").slice(0, 10);
