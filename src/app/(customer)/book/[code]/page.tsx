import { getBrand } from "@/lib/brand";
import { getTranslations } from "next-intl/server";
import { CalendarX2 } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicAssetUrl } from "@/lib/storage";
import { addDays, localDay, type Hours } from "@/lib/appointments/time";
import { BookingFlow } from "./booking-flow";

async function load(code: string, cardToken?: string) {
  if (!/^[a-z0-9]{6,16}$/.test(code)) return null;
  const db = createAdminClient();
  const { data: s } = await db.from("booking_settings").select("merchant_id, enabled, hours, max_days_ahead, packs, welcome_text, merchant:merchants(name, status, logo_path, brand_color, timezone, address, city)").eq("code", code).maybeSingle();
  if (!s?.enabled || !s.merchant || s.merchant.status !== "active") return null;
  let customer: { first_name: string } | null = null;
  if (cardToken && /^[A-Za-z0-9_-]{24,64}$/.test(cardToken)) {
    const { data: card } = await db.from("loyalty_cards").select("customer:customers(first_name)").eq("public_token", cardToken).eq("merchant_id", s.merchant_id).eq("status", "active").maybeSingle();
    customer = card?.customer ?? null;
  }
  return { s, customer };
}

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  const data = await load((await params).code);
  return { title: data ? `${data.s.merchant!.name} · Rendez-vous` : (await getBrand()).name };
}

export default async function BookPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ c?: string }> }) {
  const { code } = await params;
  const { c } = await searchParams;
  const t = await getTranslations("book");
  const data = await load(code, c);
  if (!data) {
    return (
      <main className="grid min-h-dvh place-items-center px-4 text-center">
        <div><div className="mx-auto mb-5 grid size-14 place-items-center rounded-2xl bg-ink-900 text-lime-300"><CalendarX2 className="size-6" /></div>
          <h1 className="text-xl font-semibold">{t("unavailableTitle")}</h1><p className="mt-2 text-fg-muted">{t("unavailable")}</p></div>
      </main>
    );
  }
  const { s, customer } = data;
  const m = s.merchant!;
  const hours = s.hours as Hours;
  const today = localDay(new Date(), m.timezone);
  const days = Array.from({ length: Math.min(s.max_days_ahead, 60) + 1 }, (_, i) => addDays(today, i))
    .map((day) => ({ day, open: (hours[String(new Date(`${day}T12:00:00Z`).getUTCDay())] ?? []).length > 0 }));
  const bg = m.brand_color ?? "#101828";
  const logo = publicAssetUrl(m.logo_path);
  return (
    <main className="relative mx-auto max-w-md px-4 pb-10">
      <div className="absolute inset-x-0 top-0 h-56 rounded-b-[40px]" style={{ background: bg === "#C6F36B" ? "#101828" : bg }} />
      <header className="relative flex flex-col items-center pt-8 text-center text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {logo ? <img src={logo} alt="" className="size-16 rounded-2xl bg-white object-cover shadow-lg" /> : <div className="grid size-16 place-items-center rounded-2xl bg-lime-300 text-2xl font-bold text-ink-900">{m.name.slice(0, 1)}</div>}
        <p className="mt-3 text-sm font-medium opacity-80">{m.name}</p>
        <h1 className="mt-0.5 text-2xl font-semibold tracking-[-0.02em]">{t("title")}</h1>
        {(m.address || m.city) && <p className="mt-1 text-xs opacity-70">{[m.address, m.city].filter(Boolean).join(", ")}</p>}
      </header>
      <div className="relative mt-6 rounded-3xl border border-border bg-surface p-5 shadow-sm">
        {s.welcome_text && <p className="mb-4 rounded-2xl bg-surface-muted p-3 text-sm text-fg-muted">{s.welcome_text}</p>}
        <BookingFlow code={code} days={days} packs={s.packs} merchant={m.name} cardToken={customer ? c! : null} customerName={customer?.first_name ?? null} />
      </div>
      <div className="mt-8 flex justify-center opacity-60"><Logo size={22} /></div>
    </main>
  );
}
