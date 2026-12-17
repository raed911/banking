import { z } from "zod";

/** Win-back and birthday automations (Campagnes → Automatisations). */
export const automationSchema = z.object({
  channel: z.enum(["card", "wallet", "email"]), message: z.string().trim().min(3).max(300),
  inactive_days: z.coerce.number().int().min(7).max(365).default(30), cooldown_days: z.coerce.number().int().min(7).max(365).default(30),
  coupon_id: z.uuid().optional().or(z.literal("")),
});
