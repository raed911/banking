import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { dirFor, type Locale } from "@/i18n/config";
import { BrandProvider } from "@/components/brand/brand-context";
import { getBrand } from "@/lib/brand";
import { partnerThemeVars, themeCss } from "@/lib/brand/palette";
import "@fontsource-variable/inter-tight";
import "@fontsource-variable/geist-mono";
import "@fontsource/anton/400.css";
import "@fontsource/caveat/600.css";
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getBrand();
  if (brand.partnerId) {
    return {
      metadataBase: new URL(`https://${brand.domain}`),
      title: { default: brand.name, template: `%s · ${brand.name}` },
      applicationName: brand.name,
      ...(brand.logoUrl ? { icons: { icon: brand.logoUrl, apple: brand.logoUrl } } : {}),
    };
  }
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
    title: { default: "VAYRO — Cartes de fidélité digitales", template: "%s · VAYRO" },
    description: "Cartes de fidélité digitales dans Apple Wallet et Google Wallet. QR code, NFC, récompenses et campagnes — sans application à installer.",
    applicationName: "VAYRO",
  };
}

// no zoom anywhere: no pinch, no double-tap, no auto-zoom when an input gets focus (iOS)
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#101828" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = (await getLocale()) as Locale;
  const brand = await getBrand();
  return (
    <html lang={locale} dir={dirFor(locale)} suppressHydrationWarning>
      <body className="min-h-dvh">
        {/* iOS Safari ignores user-scalable=no for pinch: block its page-zoom gesture (maps keep their own pinch) */}
        <script dangerouslySetInnerHTML={{ __html: "document.addEventListener('gesturestart',function(e){e.preventDefault()},{passive:false})" }} />
        {/* partner's domain: the whole interface takes the partner's colours (accent scale + dark surfaces) */}
        {brand.partnerId && <style id="partner-theme" dangerouslySetInnerHTML={{ __html: themeCss(partnerThemeVars(brand.primary, brand.accent)) }} />}
        <NextIntlClientProvider>
          <BrandProvider value={{ partner: !!brand.partnerId, name: brand.name, logoUrl: brand.logoUrl, primary: brand.primary, accent: brand.accent }}>
            <TooltipProvider>{children}</TooltipProvider>
          </BrandProvider>
        </NextIntlClientProvider>
        <Toaster position="top-center" toastOptions={{ classNames: { toast: "!rounded-xl !border-border !shadow-lg !font-sans" } }} />
      </body>
    </html>
  );
}
