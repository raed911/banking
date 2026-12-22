import { NextResponse, type NextRequest } from "next/server";
import { grid, gridConfigured, GridError, usdAccount, type GridCard, type GridCustomer, type GridTx } from "@/lib/grid";

// One endpoint for the app's live (Lightspark sandbox) mode.
// Each action is listed here; nothing else of the Grid API is reachable from the browser.

const BLOCKED = new Set(["TN"]); // Bank App does not serve residents of Tunisia
const MERCHANTS: Record<string, { descriptor: string; mcc: string }> = {
  netflix: { descriptor: "NETFLIX.COM", mcc: "4899" },
  amazon: { descriptor: "AMAZON MKTPLACE", mcc: "5942" },
  uber: { descriptor: "UBER TRIP", mcc: "4121" },
  coffee: { descriptor: "BLUE BOTTLE COFFEE", mcc: "5814" },
};

const ok = (data: unknown) => NextResponse.json(data);
const fail = (status: number, message: string) => NextResponse.json({ error: message }, { status });

async function ownCard(customerId: string, cardId: string) {
  const card = await grid<GridCard & { customerId: string }>(`/cards/${encodeURIComponent(cardId)}`);
  if (card.customerId !== customerId) throw new GridError(404, "NOT_FOUND", "Card not found");
  return card;
}

async function snapshot(customerId: string) {
  const [customer, account, cards] = await Promise.all([
    grid<GridCustomer>(`/customers/${encodeURIComponent(customerId)}`),
    usdAccount(customerId),
    grid<{ data: GridCard[] }>("/cards", { query: { customerId } }),
  ]);
  const card = cards.data.find((c) => c.status !== "CLOSED") ?? null;
  const txs = card ? (await grid<{ data: GridTx[] }>("/transactions", { query: { cardId: card.id } })).data : [];
  return {
    customer: { id: customer.id, fullName: customer.fullName, email: customer.email, kycStatus: customer.kycStatus },
    balance: account ? account.balance.amount / 10 ** account.balance.currency.decimals : 0,
    card: card && {
      id: card.id, brand: card.brand, last4: card.last4, expMonth: card.expMonth, expYear: card.expYear,
      status: card.status, wallet: Boolean(card.cardCapabilities?.supportsDigitalWalletTokenization),
    },
    txs: txs.map((t) => {
      const m = t.settledAmount ?? t.authorizedAmount ?? t.amount;
      const v = m ? m.amount / 10 ** m.currency.decimals : 0;
      return { id: t.id, title: t.merchant?.descriptor ?? t.description ?? "Card payment", status: t.status, amount: t.direction === "CREDIT" ? v : -v, date: t.createdAt };
    }),
  };
}

export async function POST(req: NextRequest) {
  if (!gridConfigured()) return fail(503, "Live mode is not set up on this server.");
  const pass = process.env.APP_PASSCODE;
  if (pass && req.headers.get("x-app-passcode") !== pass) return fail(401, "Wrong passcode.");

  let b: Record<string, string>;
  try {
    b = await req.json();
  } catch {
    return fail(400, "Bad request.");
  }
  const customerId = b.customerId;

  try {
    switch (b.action) {
      case "ping":
        return ok({ ok: true });

      case "signup": {
        const country = (b.country ?? "").toUpperCase();
        if (!/^[A-Z]{2}$/.test(country)) return fail(400, "Choose your country.");
        if (BLOCKED.has(country)) return fail(400, "Bank App is not available in this country.");
        if (b.agree !== "yes") return fail(400, "You need to accept the terms.");
        if (!b.fullName?.trim() || !b.email?.trim() || !b.birthDate) return fail(400, "Fill in every field.");
        const docs = await grid<{ data: { type: string; version: string }[] }>("/customers/agreements", { query: { customerType: "INDIVIDUAL" } });
        const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "127.0.0.1";
        const acceptedAt = new Date().toISOString().replace(/\.\d+Z$/, "Z");
        const c = await grid<GridCustomer>("/customers", {
          method: "POST",
          idem: true,
          body: {
            customerType: "INDIVIDUAL",
            fullName: b.fullName.trim().slice(0, 120),
            birthDate: b.birthDate,
            nationality: country,
            email: b.email.trim(),
            address: { line1: (b.street || "Main street 1").slice(0, 100), city: (b.city || "City").slice(0, 100), postalCode: (b.postalCode || "00000").slice(0, 20), country },
            agreementConsents: docs.data.map((d) => ({ type: d.type, termsVersion: d.version, acceptedAt, ipAddress: ip, acceptanceMethod: "CHECKBOX" })),
          },
        });
        return ok({ customerId: c.id });
      }

      case "state":
        if (!customerId) return fail(400, "Missing customer.");
        return ok(await snapshot(customerId));

      case "fund": {
        const acc = await usdAccount(customerId);
        if (!acc) return fail(409, "No USD account yet.");
        await grid(`/sandbox/internal-accounts/${encodeURIComponent(acc.id)}/fund`, { method: "POST", body: { amount: 10000 } });
        return ok(await snapshot(customerId));
      }

      case "issue": {
        const acc = await usdAccount(customerId);
        if (!acc) return fail(409, "No USD account yet.");
        await grid("/cards", { method: "POST", idem: true, body: { customerId, form: "VIRTUAL", fundingSource: acc.id } });
        return ok(await snapshot(customerId));
      }

      case "freeze":
      case "unfreeze": {
        await ownCard(customerId, b.cardId);
        const freeze = b.action === "freeze";
        await grid(`/cards/${encodeURIComponent(b.cardId)}`, {
          method: "PATCH",
          body: { status: freeze ? "FROZEN" : "ACTIVE", substatus: freeze ? "END_USER_REQUEST" : "ISSUER_REQUEST", reason: freeze ? "Cardholder froze the card in the app." : "Cardholder unfroze the card in the app." },
        });
        return ok(await snapshot(customerId));
      }

      case "reveal": {
        await ownCard(customerId, b.cardId);
        const r = await grid<{ panEmbedUrl: string; expiresAt: string }>(`/cards/${encodeURIComponent(b.cardId)}/reveal`, { method: "POST", body: {} });
        return ok(r);
      }

      case "buy": {
        await ownCard(customerId, b.cardId);
        const m = MERCHANTS[b.merchant] ?? MERCHANTS.coffee;
        const cents = Math.round(Math.min(Math.max(Number(b.amount) || 0, 0.5), 500) * 100);
        await grid(`/sandbox/cards/${encodeURIComponent(b.cardId)}/simulate/authorization`, {
          method: "POST",
          body: { amount: cents, currency: { code: "USD" }, merchant: { ...m, country: "US" } },
        });
        await new Promise((r) => setTimeout(r, 2500)); // the transaction appears a moment later
        return ok(await snapshot(customerId));
      }

      default:
        return fail(400, "Unknown action.");
    }
  } catch (e) {
    if (e instanceof GridError) {
      // A rejected server key must not look like a wrong app passcode.
      if (e.status === 401 || e.status === 403) return fail(502, "Lightspark rejected the server key. Check GRID_CLIENT_ID and GRID_CLIENT_SECRET.");
      return fail(e.status >= 500 ? 502 : e.status, e.message);
    }
    console.error(e);
    return fail(500, "Something went wrong.");
  }
}
