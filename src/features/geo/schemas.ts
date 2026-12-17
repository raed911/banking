import { z } from "zod";

/** A location's proximity zone (Proximité): where the card shows up on the lock screen and what it says. */
export const zoneSchema = z.object({
  latitude: z.coerce.number().min(-90).max(90), longitude: z.coerce.number().min(-180).max(180),
  geo_radius_m: z.coerce.number().int().min(20).max(1000), geo_message: z.string().trim().max(120).optional().or(z.literal("")),
});
