"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import type { SocialProvider } from "@/lib/auth/providers";

const GoogleMark = () => (
  <svg viewBox="0 0 48 48" aria-hidden className="size-5"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" /><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" /><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" /><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" /></svg>
);
const AppleMark = () => (
  <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="currentColor"><path d="M17.05 12.54c-.03-2.74 2.24-4.06 2.34-4.12-1.28-1.87-3.26-2.12-3.96-2.15-1.69-.17-3.29.99-4.15.99-.85 0-2.17-.97-3.57-.94-1.84.03-3.53 1.07-4.48 2.71-1.91 3.31-.49 8.21 1.37 10.9.91 1.32 1.99 2.79 3.41 2.74 1.37-.05 1.89-.89 3.54-.89 1.66 0 2.12.89 3.57.86 1.47-.03 2.41-1.34 3.31-2.66 1.04-1.52 1.47-3 1.5-3.08-.03-.01-2.87-1.1-2.9-4.36zM14.33 4.5c.75-.91 1.26-2.18 1.12-3.44-1.08.04-2.39.72-3.17 1.63-.7.81-1.31 2.1-1.14 3.34 1.21.09 2.44-.61 3.19-1.53z" /></svg>
);

/** "Continue with Google / Apple". Renders nothing when no provider is switched on. */
export function SocialButtons({ providers, next }: { providers: SocialProvider[]; next?: string }) {
  const t = useTranslations("auth");
  const [busy, setBusy] = useState<SocialProvider | null>(null);
  const [failed, setFailed] = useState(false);
  if (providers.length === 0) return null;
  const go = async (provider: SocialProvider) => {
    setBusy(provider); setFailed(false);
    const back = new URL("/auth/confirm", window.location.origin);
    if (next) back.searchParams.set("next", next);
    const { error } = await createClient().auth.signInWithOAuth({ provider, options: { redirectTo: back.toString() } });
    if (error) { setBusy(null); setFailed(true); }
  };
  return (
    <div className="mt-8 space-y-3" data-testid="social-buttons">
      {providers.includes("google") && <Button type="button" variant="secondary" size="lg" className="w-full" disabled={busy !== null} onClick={() => go("google")}><GoogleMark />{t("withGoogle")}</Button>}
      {providers.includes("apple") && <Button type="button" variant="secondary" size="lg" className="w-full" disabled={busy !== null} onClick={() => go("apple")}><AppleMark />{t("withApple")}</Button>}
      {failed && <p className="text-sm text-danger-700">{t("errors.generic")}</p>}
      <div className="flex items-center gap-3 pt-2 text-xs uppercase tracking-[0.12em] text-fg-subtle"><span className="h-px flex-1 bg-border" />{t("orEmail")}<span className="h-px flex-1 bg-border" /></div>
    </div>
  );
}
