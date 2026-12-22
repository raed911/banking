"use client";

import { useCallback, useEffect, useState } from "react";
import { Coffee, Eye, Film, Loader2, Lock, LogOut, Package, Plus, ShieldCheck, Snowflake, Sparkles, Car, Wallet } from "lucide-react";
import { money } from "@/lib/store";
import BankCard from "../BankCard";
import { Btn, Header, Panel, Sheet } from "../ui";

// Live mode: talks to the Lightspark Grid sandbox through /api/grid. Test money only.

type LiveState = {
  customer: { id: string; fullName: string; email?: string; kycStatus: string };
  balance: number;
  card: null | { id: string; brand: string; last4: string; expMonth: number; expYear: number; status: string; wallet: boolean };
  txs: { id: string; title: string; status: string; amount: number; date: string }[];
};

const KEY = "bank-app-live-v1";
// Countries the Lightspark sandbox accepts for individual customers (checked Dec 2026).
const COUNTRIES: [string, string][] = [["SA", "Saudi Arabia"], ["MX", "Mexico"], ["BR", "Brazil"], ["CL", "Chile"], ["CA", "Canada"]];
const SHOPS = [
  { id: "coffee", label: "Coffee", amount: 4.5, icon: Coffee },
  { id: "netflix", label: "Netflix", amount: 12.5, icon: Film },
  { id: "uber", label: "Uber", amount: 18, icon: Car },
  { id: "amazon", label: "Amazon", amount: 39.99, icon: Package },
];

type Saved = { customerId?: string; passcode?: string };
const load = (): Saved => {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; }
};
const store = (s: Saved) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };

export default function Live() {
  const [saved, setSaved] = useState<Saved>({});
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<LiveState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needPass, setNeedPass] = useState(false);
  const [offline, setOffline] = useState(false);
  const [reveal, setReveal] = useState<string | null>(null);

  const call = useCallback(async (action: string, extra: Record<string, string> = {}, s: Saved = saved) => {
    const res = await fetch("api/grid", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-app-passcode": s.passcode ?? "" },
      body: JSON.stringify({ action, customerId: s.customerId, ...extra }),
    }).catch(() => null);
    if (!res || res.status === 404 || res.status === 405) { setOffline(true); throw new Error("offline"); }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) { setNeedPass(true); throw new Error(data.error ?? "Passcode needed"); }
    if (res.status === 503) { setOffline(true); throw new Error(data.error); }
    if (!res.ok) throw new Error(data.error ?? "Something went wrong");
    return data;
  }, [saved]);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try { await fn(); } catch (e) { if ((e as Error).message !== "offline") setError((e as Error).message); }
    setBusy(null);
  };

  useEffect(() => {
    const s = load();
    setSaved(s);
    (async () => {
      try {
        await call("ping", {}, s);
        if (s.customerId) setState(await call("state", {}, s));
      } catch {}
      setReady(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (n: Saved) => { setSaved(n); store(n); };

  if (!ready) return <Wait />;
  if (offline) return <Offline />;
  if (needPass) return <Passcode wrong={!!saved.passcode} onSave={(p) => { update({ ...saved, passcode: p }); setNeedPass(false); location.reload(); }} />;
  if (!saved.customerId || !state) {
    return (
      <SignUp
        busy={busy === "signup"}
        error={error}
        onSubmit={(f) => run("signup", async () => {
          const r = await call("signup", f);
          const n = { ...saved, customerId: r.customerId };
          update(n);
          setState(await call("state", {}, n));
        })}
      />
    );
  }

  const card = state.card;
  const frozen = card?.status === "FROZEN";
  const exp = card ? `${String(card.expMonth).padStart(2, "0")}/${String(card.expYear).slice(-2)}` : "";

  return (
    <div>
      <Header title="Live card" back="home" />
      <div className="space-y-5 px-5">
        <p className="flex items-center gap-2 rounded-full border border-teal/30 bg-teal/10 px-4 py-2 text-[13px] text-teal">
          <Sparkles className="size-4 shrink-0" /> Connected to Lightspark sandbox · test money only
        </p>

        <Panel className="text-center">
          <p className="text-[14px] text-mist">Balance</p>
          <p className="glow-text font-display text-[40px] font-bold">{money(state.balance)}</p>
          <p className="mt-1 flex items-center justify-center gap-1.5 text-[13px] text-mist">
            <ShieldCheck className="size-4 text-sun" /> {state.customer.fullName} · ID {state.customer.kycStatus.toLowerCase()}
          </p>
          <Btn variant="ghost" className="mt-4" disabled={!!busy} onClick={() => run("fund", async () => setState(await call("fund")))}>
            {busy === "fund" ? <Loader2 className="size-5 animate-spin" /> : <Plus className="size-5" />} Add $100 test money
          </Btn>
        </Panel>

        {card ? (
          <>
            <BankCard frozen={frozen} live={{ last4: card.last4, exp, name: state.customer.fullName.toUpperCase() }} />
            <p className="text-center text-[13px] text-mist">
              {card.brand} virtual · {card.status.toLowerCase()} {card.wallet && "· Apple Pay & Google Pay ready"}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Btn variant="ghost" disabled={!!busy} onClick={() => run("reveal", async () => setReveal((await call("reveal", { cardId: card.id })).panEmbedUrl))}>
                {busy === "reveal" ? <Loader2 className="size-5 animate-spin" /> : <Eye className="size-5" />} Details
              </Btn>
              <Btn variant={frozen ? "sun" : "ghost"} disabled={!!busy} onClick={() => run("freeze", async () => setState(await call(frozen ? "unfreeze" : "freeze", { cardId: card.id })))}>
                {busy === "freeze" ? <Loader2 className="size-5 animate-spin" /> : <Snowflake className="size-5" />} {frozen ? "Unfreeze" : "Freeze"}
              </Btn>
            </div>

            <Panel>
              <h2 className="mb-1 font-display text-base font-bold">Try a purchase</h2>
              <p className="mb-4 text-[13px] text-mist">Pretend to pay at a shop with your card.</p>
              <div className="grid grid-cols-4 gap-2">
                {SHOPS.map((s) => (
                  <button
                    key={s.id}
                    disabled={!!busy}
                    onClick={() => run(s.id, async () => setState(await call("buy", { cardId: card.id, merchant: s.id, amount: String(s.amount) })))}
                    className="glass press flex flex-col items-center gap-1 rounded-2xl py-3 text-[12px] font-semibold disabled:opacity-40"
                  >
                    {busy === s.id ? <Loader2 className="size-5 animate-spin text-sun" /> : <s.icon className="size-5 text-sun" />}
                    {s.label}
                    <span className="text-mist">{money(s.amount)}</span>
                  </button>
                ))}
              </div>
            </Panel>
          </>
        ) : (
          <Panel className="text-center">
            <Wallet className="mx-auto size-10 text-sun" />
            <h2 className="mt-2 font-display text-lg font-bold">Get your Visa card</h2>
            <p className="mt-1 mb-4 text-[14px] text-mist">A virtual card, ready in seconds, paid from your balance.</p>
            <Btn disabled={!!busy} onClick={() => run("issue", async () => setState(await call("issue")))}>
              {busy === "issue" ? <Loader2 className="size-5 animate-spin" /> : null} Get my card
            </Btn>
          </Panel>
        )}

        {error && <p role="alert" className="rounded-2xl border border-coral/40 bg-coral/10 p-3 text-center text-[14px] text-coral">{error}</p>}

        {state.txs.length > 0 && (
          <Panel>
            <h2 className="mb-3 font-display text-base font-bold">Card activity</h2>
            <ul className="divide-y divide-white/10">
              {state.txs.map((t) => (
                <li key={t.id} className="flex items-center justify-between py-3 text-[14px]">
                  <span>
                    <span className="block font-semibold">{t.title}</span>
                    <span className={t.status === "DECLINED" ? "text-[12px] text-coral" : "text-[12px] text-mist"}>{t.status.toLowerCase()} · {new Date(t.date).toLocaleString()}</span>
                  </span>
                  <span className={t.status === "DECLINED" ? "font-bold text-coral line-through" : t.amount < 0 ? "font-bold" : "font-bold text-sun"}>{money(t.amount)}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}

        <button onClick={() => { update({ passcode: saved.passcode }); setState(null); }} className="press mx-auto flex items-center gap-2 pb-6 text-[13px] text-mist">
          <LogOut className="size-4" /> Start over with a new customer
        </button>
      </div>

      <Sheet open={!!reveal} onClose={() => setReveal(null)} title="Card details">
        {reveal && <iframe src={reveal} title="Card details" className="h-56 w-full rounded-2xl bg-white" />}
        <p className="mt-3 text-center text-[12px] text-mist">Shown securely by the card processor. Bank App never sees the full number.</p>
      </Sheet>
    </div>
  );
}

function SignUp({ busy, error, onSubmit }: { busy: boolean; error: string | null; onSubmit: (f: Record<string, string>) => void }) {
  const [agree, setAgree] = useState(false);
  const field = "glass mt-1 h-12 w-full rounded-2xl px-4 text-[16px] text-white outline-none focus:border-sun/60";
  return (
    <div>
      <Header title="Open live account" back="home" />
      <form
        className="space-y-4 px-5"
        onSubmit={(e) => {
          e.preventDefault();
          const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
          onSubmit({ ...f, agree: agree ? "yes" : "no" });
        }}
      >
        <p className="flex items-center gap-2 rounded-full border border-teal/30 bg-teal/10 px-4 py-2 text-[13px] text-teal">
          <Sparkles className="size-4 shrink-0" /> Lightspark sandbox · use test details
        </p>
        <label className="block text-[14px] text-mist">Full name<input name="fullName" required autoComplete="off" className={field} placeholder="Test User" /></label>
        <label className="block text-[14px] text-mist">Date of birth<input name="birthDate" type="date" required defaultValue="1995-05-15" className={field} /></label>
        <label className="block text-[14px] text-mist">
          Country
          <select name="country" required defaultValue="SA" className={field}>
            {COUNTRIES.map(([c, n]) => <option key={c} value={c} className="bg-void">{n}</option>)}
          </select>
        </label>
        <label className="block text-[14px] text-mist">Email<input name="email" type="email" required className={field} placeholder="you@yourcompany.com" /></label>
        <label className="flex items-start gap-3 text-[13px] text-mist">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 size-5 accent-[#c4ff4d]" />
          <span>
            I accept the Lightspark <a className="text-teal underline" target="_blank" rel="noreferrer" href="https://www.lightspark.com/legal/grid/enduserterms">End User Terms</a>, the{" "}
            <a className="text-teal underline" target="_blank" rel="noreferrer" href="https://www.lightspark.com/legal/grid/enduserterms#e-sign-consent">E-Sign consent</a> and the{" "}
            <a className="text-teal underline" target="_blank" rel="noreferrer" href="https://www.lightspark.com/legal/privacy-policy">Privacy Policy</a>.
          </span>
        </label>
        {error && <p role="alert" className="rounded-2xl border border-coral/40 bg-coral/10 p-3 text-center text-[14px] text-coral">{error}</p>}
        <Btn type="submit" disabled={!agree || busy}>{busy ? <Loader2 className="size-5 animate-spin" /> : null} Open my account</Btn>
        <p className="pb-6 text-center text-[12px] text-mist/70">Bank App is not available to residents of Tunisia.</p>
      </form>
    </div>
  );
}

function Passcode({ onSave, wrong }: { onSave: (p: string) => void; wrong: boolean }) {
  const [p, setP] = useState("");
  return (
    <div>
      <Header title="Live mode" back="home" />
      <Panel className="mx-5 space-y-4 text-center">
        <Lock className="mx-auto size-10 text-sun" />
        <p className="text-[14px] text-mist">Enter the app passcode to use live mode.</p>
        {wrong && <p role="alert" className="text-[14px] text-coral">That passcode is not right. Try again.</p>}
        <input value={p} onChange={(e) => setP(e.target.value)} type="password" inputMode="numeric" className="glass h-12 w-full rounded-2xl px-4 text-center text-[18px] text-white outline-none" />
        <Btn disabled={!p} onClick={() => onSave(p)}>Continue</Btn>
      </Panel>
    </div>
  );
}

function Wait() {
  return <div className="grid min-h-[60dvh] place-items-center"><Loader2 className="size-8 animate-spin text-sun" /></div>;
}

function Offline() {
  return (
    <div>
      <Header title="Live card" back="home" />
      <Panel className="mx-5 text-center">
        <Sparkles className="mx-auto size-10 text-sun" />
        <h2 className="mt-2 font-display text-lg font-bold">Live mode needs the server</h2>
        <p className="mt-1 text-[14px] text-mist">This preview has no server. Open Bank App from its live link to get a real sandbox card.</p>
      </Panel>
    </div>
  );
}
