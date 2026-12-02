import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * White-label brand of the current request: VAYRO on vayrocard.company, the partner's name / logo / colours on a partner domain.
 * The host comes from the request (Vercel sets it); only domains registered on a partner record are recognised.
 */
export type Brand = {
  partnerId: string | null; name: string; logoUrl: string | null; primary: string; accent: string;
  supportEmail: string | null; supportPhone: string | null; domain: string | null;
};
export const VAYRO_BRAND: Brand = { partnerId: null, name: "VAYRO", logoUrl: null, primary: "#101828", accent: "#C6F36B", supportEmail: null, supportPhone: null, domain: null };

const appUrl = () => process.env.NEXT_PUBLIC_APP_URL ?? "https://vayro-app.vercel.app";
const assetUrl = (path: string | null) => (path ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/brand-assets/${path}` : null);

export const normalizeHost = (host: string | null | undefined) => (host ?? "").toLowerCase().split(":")[0]!.replace(/^www\./, "");

type PartnerRow = { id: string; name: string; domain: string | null; logo_path: string | null; primary_color: string; accent_color: string; support_email: string | null; support_phone: string | null };
const toBrand = (p: PartnerRow): Brand => ({ partnerId: p.id, name: p.name, logoUrl: assetUrl(p.logo_path), primary: p.primary_color, accent: p.accent_color, supportEmail: p.support_email, supportPhone: p.support_phone, domain: p.domain });
const SELECT = "id, name, domain, logo_path, primary_color, accent_color, support_email, support_phone";

const partnerByDomain = unstable_cache(async (domain: string) => {
  const { data } = await createAdminClient().from("partners").select(SELECT).eq("domain", domain).maybeSingle();
  return data as PartnerRow | null;
}, ["partner-by-domain"], { revalidate: 60, tags: ["partners"] });

const partnerById = unstable_cache(async (id: string) => {
  const { data } = await createAdminClient().from("partners").select(SELECT).eq("id", id).maybeSingle();
  return data as PartnerRow | null;
}, ["partner-by-id"], { revalidate: 60, tags: ["partners"] });

/** Brand for this request (by host). */
export const getBrand = cache(async (): Promise<Brand> => {
  // the domain the visitor typed: Vercel (and Next.js itself, when it renders the page a server action redirects to)
  // put it in x-forwarded-host and overwrite any value sent by the browser; Host is the fallback
  const h = await headers();
  return brandForHost(h.get("x-forwarded-host")?.split(",")[0] ?? h.get("host"));
});

/** Brand of a host name (VAYRO's own hosts and unknown domains → VAYRO). */
export async function brandForHost(rawHost: string | null | undefined): Promise<Brand> {
  const host = normalizeHost(rawHost);
  const own = normalizeHost(new URL(appUrl()).host);
  if (!host || host === own || host.endsWith(".vercel.app") || host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return VAYRO_BRAND;
  const p = await partnerByDomain(host);
  return p ? toBrand(p) : VAYRO_BRAND;
}

export async function brandForPartner(partnerId: string | null | undefined): Promise<Brand> {
  if (!partnerId) return VAYRO_BRAND;
  const p = await partnerById(partnerId);
  return p ? toBrand(p) : VAYRO_BRAND;
}

const merchantPartner = unstable_cache(async (merchantId: string) => {
  const { data } = await createAdminClient().from("merchants").select("partner_id").eq("id", merchantId).maybeSingle();
  return (data?.partner_id as string | null) ?? null;
}, ["merchant-partner"], { revalidate: 60, tags: ["partners"] });

export async function brandForMerchant(merchantId: string) {
  return brandForPartner(await merchantPartner(merchantId));
}

/** Public links of a merchant (cards, join, booking, coupons, emails) live on its partner's domain when it has one. */
export async function baseUrlForMerchant(merchantId: string) {
  const b = await brandForMerchant(merchantId);
  return b.domain ? `https://${b.domain}` : appUrl();
}

/** VAYRO's own marketing pages are not shown on a partner's domain: visitors go to the partner's own home page. */
export async function redirectIfPartnerDomain() {
  if ((await getBrand()).partnerId) {
    const { redirect } = await import("next/navigation");
    redirect("/");
  }
}

export type PartnerLanding = { title: string | null; subtitle: string | null; points: string[] };

/** The partner's own home page text (empty fields fall back to the default text of the visitor's language). */
export const partnerLanding = unstable_cache(async (partnerId: string): Promise<PartnerLanding> => {
  const { data } = await createAdminClient().from("partners").select("landing_title, landing_subtitle, landing_points").eq("id", partnerId).maybeSingle();
  const points = (data?.landing_points ?? "").split("\n").map((s: string) => s.trim()).filter(Boolean).slice(0, 6);
  return { title: data?.landing_title?.trim() || null, subtitle: data?.landing_subtitle?.trim() || null, points };
}, ["partner-landing"], { revalidate: 60, tags: ["partners"] });
