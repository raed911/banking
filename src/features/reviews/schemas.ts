import { z } from "zod";

/** The business's Google review link. */
export const reviewLinkSchema = z.object({ review_url: z.url({ protocol: /^https$/ }).max(500).optional().or(z.literal("")) });

/** Automatic review request on the Wallet card, a few hours after a visit. */
export const reviewAutomationSchema = z.object({
  delay_value: z.coerce.number().int().min(0).max(4320),
  delay_unit: z.enum(["minutes", "hours"]),
  cooldown_days: z.coerce.number().int().min(7).max(365),
  message: z.string().trim().min(3).max(300),
});
