import "server-only";

export type SocialProvider = "google" | "apple";

/** Which social sign-ins are switched on in the auth settings. The buttons appear by themselves once a provider is enabled there. */
export async function enabledSocialProviders(): Promise<SocialProvider[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return [];
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, next: { revalidate: 60 } });
    if (!res.ok) return [];
    const ext = ((await res.json()) as { external?: Record<string, boolean> }).external ?? {};
    return (["google", "apple"] as const).filter((p) => ext[p] === true);
  } catch { return []; }
}
