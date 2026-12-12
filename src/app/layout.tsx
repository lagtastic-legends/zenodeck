import type { Metadata, Viewport } from "next";
import { EB_Garamond, Geist_Mono, Manrope, Orbitron, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { CookieBanner } from "@/components/shell/cookie-banner";
import { AnalyticsProvider } from "@/components/shell/analytics-provider";
import { PwaProvider } from "@/components/pwa/pwa-provider";
import {
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_TAGLINE,
  SITE_URL,
  SITE_VERIFICATION,
  TWITTER_HANDLE,
  canonicalUrl,
} from "@/config/site";
import {
  buildOrganizationJsonLd,
  buildSoftwareAppJsonLd,
  buildWebSiteJsonLd,
  serializeJsonLd,
} from "@/lib/seo/json-ld";

const ebGaramond = EB_Garamond({
  variable: "--font-eb-garamond",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const orbitron = Orbitron({
  variable: "--font-orbitron",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} — ${SITE_TAGLINE}`,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: [
    "ZenoDeck",
    "free online tools offline",
    "zero upload web tools",
    "merge pdf online free",
    "compress video ffmpeg wasm",
    "8d audio generator",
    "lossless image compressor",
    "json to typescript converter",
    "aes 256 gcm file encrypt",
    "wcag contrast checker",
    "csv parquet xlsx viewer",
    "loan amortization calculator",
    "sitemap xml json ld generator",
  ],
  authors: [{ name: "ZenoDeck Labs", url: SITE_URL }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  alternates: {
    canonical: "/",
  },
  verification: {
    google: SITE_VERIFICATION.google,
    yandex: SITE_VERIFICATION.yandex,
    other: SITE_VERIFICATION.bing
      ? { "msvalidate.01": SITE_VERIFICATION.bing }
      : undefined,
  },
  openGraph: {
    title: `${SITE_NAME} — ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION,
    url: canonicalUrl("/"),
    siteName: SITE_NAME,
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} — ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION,
    creator: TWITTER_HANDLE,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/favicon.png", type: "image/png" },
      { url: "/logo.svg", type: "image/svg+xml" },
      { url: "/logo.jpg", type: "image/jpeg" },
    ],
    apple: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: "ZenoDeck",
    statusBarStyle: "black-translucent",
  },
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: "#0a0813",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                var isNativePlatform = Boolean(
                  (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) ||
                  window.location.protocol === 'capacitor:' ||
                  window.location.protocol === 'ionic:' ||
                  "${process.env.NEXT_PUBLIC_MOBILE_EXPORT}" === "1"
                );
                if (isNativePlatform) {
                  document.documentElement.setAttribute('data-platform', 'apk');
                }
                var p = localStorage.getItem('omni_theme_preference');
                var savedTheme = null;
                try {
                  savedTheme = p ? JSON.parse(p).state?.theme : null;
                } catch(e) {}
                
                // Allow both Cyber and Precision design in APK & web; respect user choice or default to Cyber
                var activeTheme = savedTheme || 'cyber';
                document.documentElement.setAttribute('data-theme', activeTheme);
                if (activeTheme === 'precision' || activeTheme === 'terracotta') {
                  document.documentElement.classList.remove('dark');
                  document.documentElement.classList.add('light');
                  document.documentElement.style.colorScheme = 'light';
                } else {
                  document.documentElement.classList.add('dark');
                  document.documentElement.classList.remove('light');
                  document.documentElement.style.colorScheme = 'dark';
                }
              } catch (e) {}
            `,
          }}
        />
      </head>
      <body
        className={`${orbitron.variable} ${spaceGrotesk.variable} ${geistMono.variable} ${ebGaramond.variable} ${manrope.variable} antialiased bg-background text-foreground min-h-[100dvh] w-full max-w-full overflow-x-hidden pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)]`}
      >
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: serializeJsonLd([
              buildWebSiteJsonLd(),
              buildOrganizationJsonLd(),
              buildSoftwareAppJsonLd({
                name: `${SITE_NAME} — ${SITE_TAGLINE}`,
                description: SITE_DESCRIPTION,
                url: canonicalUrl("/"),
              }),
            ]),
          }}
        />
        <AnalyticsProvider />
        {children}
        <CookieBanner />
        <PwaProvider />
        <Toaster />
      </body>
    </html>
  );
}
