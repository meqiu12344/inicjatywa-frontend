import type { Metadata } from "next";
import { Inter, Poppins } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { ConsentBanner } from "@/components/analytics/ConsentBanner";
import { MarketingTags } from "@/components/analytics/MarketingTags";
import { ComingSoonCounter } from "../components/ComingSoonCounter";
import { IS_TEST_ENV, getSiteUrl } from "@/lib/env";
import { scannerStartup } from "@/lib/gate/startup";
import "@/lib/logger"; // Initialize console logger

const inter = Inter({
  subsets: ["latin", "latin-ext"],
  variable: "--font-inter",
});

const poppins = Poppins({
  subsets: ["latin", "latin-ext"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-poppins",
});

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: "Inicjatywa Katolicka",
    template: "%s | Inicjatywa Katolicka",
  },
  description: "Odkryj wydarzenia katolickie w swojej okolicy. Rekolekcje, pielgrzymki, spotkania modlitewne i więcej.",
  keywords: ["wydarzenia katolickie", "rekolekcje", "pielgrzymki", "spotkania modlitewne", "kościół", "wiara", "inicjatywa", "katolicka", "Inicjatywa Katolicka", "Wydarzenia Katolickie"],
  authors: [{ name: "Inicjatywa Katolicka" }],
  ...(IS_TEST_ENV ? { robots: { index: false, follow: false } } : {}),
  openGraph: {
    type: "website",
    locale: "pl_PL",
    siteName: "Inicjatywa Katolicka",
  },
  icons: {
    icon: "/icon.svg",
    apple: "/apple-icon.png",
  },
  other: {
    // Weryfikacja domeny Meta (Facebook/Instagram)
    "facebook-domain-verification": "gipg6nxvn2yq8m8vmigdt1ilh2k7h4",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pl" className={`${inter.variable} ${poppins.variable}`}>
      <head>
        <script id="ik-scanner-start" dangerouslySetInnerHTML={{ __html: scannerStartup }} />
      </head>
      <body className="min-h-screen flex flex-col bg-slate-50 overflow-x-hidden" suppressHydrationWarning>
        {IS_TEST_ENV ? (
          <div className="bg-amber-400 px-4 py-1 text-center text-sm font-semibold text-amber-950">
            Środowisko testowe — dane nie są prawdziwe, płatności działają w trybie testowym
          </div>
        ) : null}
        <MarketingTags />
        <Providers>
          <a href="#main-content" className="skip-link">Przejdź do treści</a>
          <Navbar />
          
          <main id="main-content" tabIndex={-1} className="scroll-mt-[var(--ik-nav-height)]">
            {children}
          </main>
          <Footer />
          <ConsentBanner />
        </Providers>
      </body>
    </html>
  );
}
