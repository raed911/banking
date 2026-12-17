/**
 * Cards enrolled from this browser (pure helpers, no network).
 *
 * After a successful sign-up the browser keeps an httpOnly cookie with the card's public token, so a customer who closed
 * the card page before adding it to Apple / Google Wallet can get it back by scanning the counter QR code again on the
 * same phone. The cookie only ever holds tokens this browser already received; the server checks each one
 * (card exists, active, same program) before showing it. Typing a phone number never reveals a card.
 */
export const REMEMBERED_CARDS_COOKIE = "vayro_cards";
export const REMEMBERED_CARDS_MAX = 10;
export const REMEMBERED_CARDS_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

/** Card public tokens are private.random_token(24): 32 base64url characters. */
const TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

export function parseRememberedCards(value: string | null | undefined): string[] {
  if (!value) return [];
  const out: string[] = [];
  for (const t of value.split(".")) if (TOKEN.test(t) && !out.includes(t)) out.push(t);
  return out.slice(0, REMEMBERED_CARDS_MAX);
}

/** Most recent first, no duplicates, capped. */
export function addRememberedCard(list: string[], token: string): string[] {
  if (!TOKEN.test(token)) return list.slice(0, REMEMBERED_CARDS_MAX);
  return [token, ...list.filter((t) => t !== token)].slice(0, REMEMBERED_CARDS_MAX);
}

export const serializeRememberedCards = (list: string[]) => list.join(".");

/** The typed phone / email designate this customer (same rule as public.enroll_customer: phone OR email). */
export function sameCustomer(customer: { phone: string | null; email: string | null }, phone: string | null, email: string | null) {
  if (phone && customer.phone && customer.phone === phone) return true;
  if (email && customer.email && customer.email.toLowerCase() === email.toLowerCase()) return true;
  return false;
}
