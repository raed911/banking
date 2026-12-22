import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Fonts ship with the app (SIL Open Font License), so the build needs no network.
const display = localFont({ src: "./fonts/unbounded-latin-wght-normal.woff2", weight: "200 900", variable: "--font-display" });
const text = localFont({ src: "./fonts/manrope-latin-wght-normal.woff2", weight: "200 800", variable: "--font-text" });

export const metadata: Metadata = {
  title: "Bank App",
  description: "Bank App – add money with crypto or a card, get a virtual card, pay online and with mobile wallets.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#06021a" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${display.variable} ${text.variable} antialiased`}>{children}</body>
    </html>
  );
}
