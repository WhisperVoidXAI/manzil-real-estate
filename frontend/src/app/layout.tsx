import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter/wght.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-500.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-600.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-700.css";
import "@fontsource-variable/playfair-display/wght.css";
import "@fontsource-variable/noto-kufi-arabic/wght.css";
import { Providers } from "@/lib/providers";
import { DemoGate } from "@/components/demo";
import { Toasts } from "@/components/toasts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Manzil — AI real-estate marketplace & property management", template: "%s · Manzil" },
  description: "Search homes in plain Arabic or English, get instant AI valuations, and run your rental portfolio: leases, rent collection, maintenance and a sales pipeline.",
  icons: { icon: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/favicon.svg` },
};

export const viewport: Viewport = {
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f6f7fb" }, { media: "(prefers-color-scheme: dark)", color: "#070b1d" }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="font-sans">
        <Providers>
          {children}
          <Toasts />
          <DemoGate />
        </Providers>
      </body>
    </html>
  );
}
