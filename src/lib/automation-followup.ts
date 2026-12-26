// Who received an automatic message (birthday, win-back) and whether they came back since — the merchant's call list.

export type FollowUpDelivery = {
  status: string;
  sent_at: string | null;
  created_at: string;
  customer: { id: string; first_name: string; last_name: string | null; phone: string | null; last_visit_at: string | null } | null;
  campaign: { segment: { type?: string } | null } | null;
};

export type FollowUpRow = {
  customerId: string;
  name: string;
  phone: string | null;
  kind: "birthday" | "winback";
  sentAt: string;
  delivered: boolean;
  cameBackAt: string | null;
};

/** Start of the window the call list covers. */
export const FOLLOW_UP_DAYS = 45;
export function followUpSince(now: Date = new Date()): string {
  return new Date(now.getTime() - FOLLOW_UP_DAYS * 86_400_000).toISOString();
}

/** One row per customer and kind (the latest message), people who have not come back first, then most recent first. */
export function followUpRows(deliveries: FollowUpDelivery[]): FollowUpRow[] {
  const latest = new Map<string, FollowUpRow>();
  for (const d of deliveries) {
    const kind = d.campaign?.segment?.type;
    if (!d.customer || (kind !== "birthday" && kind !== "winback")) continue;
    const sentAt = d.sent_at ?? d.created_at;
    const key = `${d.customer.id}:${kind}`;
    const prev = latest.get(key);
    if (prev && prev.sentAt >= sentAt) continue;
    const visit = d.customer.last_visit_at;
    latest.set(key, {
      customerId: d.customer.id,
      name: [d.customer.first_name, d.customer.last_name].filter(Boolean).join(" "),
      phone: d.customer.phone,
      kind,
      sentAt,
      delivered: d.status === "sent",
      cameBackAt: visit && new Date(visit).getTime() > new Date(sentAt).getTime() ? visit : null,
    });
  }
  return [...latest.values()].sort((a, b) => Number(!!a.cameBackAt) - Number(!!b.cameBackAt) || b.sentAt.localeCompare(a.sentAt));
}

/** Digits for a wa.me link; a bare 8-digit number is taken as Tunisian. Null when the number cannot be used. */
export function whatsappNumber(phone: string | null): string | null {
  if (!phone) return null;
  let d = phone.replace(/\D/g, "");
  if (phone.trim().startsWith("00")) d = d.slice(2);
  if (d.length === 8) d = `216${d}`;
  return d.length >= 10 && d.length <= 15 ? d : null;
}
