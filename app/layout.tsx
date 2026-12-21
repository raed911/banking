import type { Metadata, Viewport } from "next";
import { Manrope, Unbounded } from "next/font/google";
import "./globals.css";

const display = Unbounded({ subsets: ["latin"], weight: ["500", "700", "800"], variable: "--font-display" });
const text = Manrope({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-text" });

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
