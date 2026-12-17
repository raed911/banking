// Who may use the assistant: the same rules for the webhook path (respondToConversation) and the poller. Pure, no I/O.

export type SubscriptionRow = { status: string; trial_ends_at: string | null; current_period_end: string | null };

/** The business's VAYRO subscription allows the assistant: a running trial, or a paid period (with 3 days of grace). */
export function subscriptionEntitled(sub: SubscriptionRow | null | undefined, now = Date.now()): boolean {
  return !!sub && ((sub.status === "trialing" && !!sub.trial_ends_at && Date.parse(sub.trial_ends_at) > now)
    || (["active", "past_due"].includes(sub.status) && !!sub.current_period_end && Date.parse(sub.current_period_end) > now - 3 * 86400_000));
}

/** The assistant_usage month (first day, Tunis calendar) the replies are counted in. */
export function usageMonth(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis", year: "numeric", month: "2-digit" }).format(now) + "-01";
}

export type Readiness = { poll: boolean; reply: boolean; reason: "ok" | "assistant_disabled" | "merchant_inactive" | "not_entitled" | "no_plan" | "cap_reached" };

/**
 * May the poller read this business's messages, and may the assistant answer them now?
 * Same checks as respondToConversation: assistant switched on, business active, subscription, paid add-on (assistant_active).
 * At the monthly reply cap the messages are still read (the team sees them in VAYRO) but not answered.
 */
export function merchantReadiness(m: {
  enabled: boolean | null | undefined; merchantStatus: string | null | undefined; sub: SubscriptionRow | null | undefined;
  planOn: boolean; replies: number; cap: number;
}, now = Date.now()): Readiness {
  if (!m.enabled) return { poll: false, reply: false, reason: "assistant_disabled" };
  if (m.merchantStatus !== "active") return { poll: false, reply: false, reason: "merchant_inactive" };
  if (!subscriptionEntitled(m.sub, now)) return { poll: false, reply: false, reason: "not_entitled" };
  if (!m.planOn) return { poll: false, reply: false, reason: "no_plan" };
  if (m.replies >= m.cap) return { poll: true, reply: false, reason: "cap_reached" };
  return { poll: true, reply: true, reason: "ok" };
}
