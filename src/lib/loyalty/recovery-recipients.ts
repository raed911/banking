export type RecoveryCustomer = {
  id: string; email: string | null; deleted_at?: string | null;
  cards: { id: string; program_id: string; status: string }[] | null;
};

/**
 * Who receives a "here is your card" email after an already_enrolled sign-up (pure).
 * Only customers with an email on file and a non-archived card of this program; each customer and each address once.
 */
export function recoveryRecipients(customers: RecoveryCustomer[], programId: string) {
  const out: { customerId: string; cardId: string; email: string }[] = [];
  const seen = new Set<string>();
  for (const c of customers) {
    if (c.deleted_at || !c.email || seen.has(c.id) || seen.has(c.email.toLowerCase())) continue;
    const card = (c.cards ?? []).find((k) => k.program_id === programId && k.status !== "archived");
    if (!card) continue;
    seen.add(c.id);
    seen.add(c.email.toLowerCase());
    out.push({ customerId: c.id, cardId: card.id, email: c.email });
  }
  return out;
}
