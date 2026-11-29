import "server-only";
import { redirect } from "next/navigation";
import { requireMerchant } from "./session";

/** Finance is for the shop owner only (the database enforces the same rule). */
export async function requireOwner() {
  const ctx = await requireMerchant();
  if (ctx.membership.role.key !== "owner") redirect("/dashboard?denied=1");
  return ctx;
}
