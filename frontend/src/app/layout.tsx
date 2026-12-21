import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic, Inter, Noto_Kufi_Arabic, Playfair_Display } from "next/font/google";
import { Providers } from "@/lib/providers";
import { Toasts } from "@/components/toasts";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const arabic = IBM_Plex_Sans_Arabic({ subsets: ["arabic"], weight: ["400", "500", "600", "700"], variable: "--font-arabic", display: "swap" });
const display = Playfair_Display({ subsets: ["latin"], weight: ["600", "700", "800"], variable: "--font-display-latin", display: "swap" });
const displayAr = Noto_Kufi_Arabic({ subsets: ["arabic"], weight: ["600", "700", "800"], variable: "--font-display-arabic", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Manzil — AI real-estate marketplace & property management", template: "%s · Manzil" },
  description: "Search homes in plain Arabic or English, get instant AI valuations, and run your rental portfolio: leases, rent collection, maintenance and a sales pipeline.",
  icons: { icon: "/favicon.svg" },
};

export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f6f7fb" }, { media: "(prefers-color-scheme: dark)", color: "#070b1d" }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.variable} ${arabic.variable} ${display.variable} ${displayAr.variable} font-sans`}>
        <Providers>
          {children}
          <Toasts />
        </Providers>
      </body>
    </html>
  );
}
