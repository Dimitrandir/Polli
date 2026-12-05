import "@fontsource-variable/manrope";
import "@fontsource/cormorant-garamond/500.css";
import "@fontsource/cormorant-garamond/600.css";
import "./globals.css";

import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";

import { THEME_INIT_SCRIPT } from "@/lib/theme";

const DESCRIPTION = "Салон за красота SIS Esthetics Hair – колористика, трихология, маникюр. Запазете час онлайн.";

/**
 * The preview that Viber, WhatsApp, Facebook and others show for a shared link needs absolute image addresses.
 * The site runs behind a tunnel whose address can change, so the base comes from SITE_URL when it is set and
 * otherwise from the address the request came to.
 */
async function siteBase(): Promise<URL | undefined> {
  if (process.env.SITE_URL) return new URL(process.env.SITE_URL);
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return undefined;
  const proto = h.get("x-forwarded-proto")?.split(",")[0] ?? (/^(localhost|127\.)/.test(host) ? "http" : "https");
  return new URL(`${proto}://${host}`);
}

export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: await siteBase(),
    title: { default: "SIS Esthetics Hair", template: "%s · SIS Esthetics Hair" },
    description: DESCRIPTION,
    applicationName: "SIS Esthetics",
    appleWebApp: { capable: true, title: "SIS Esthetics", statusBarStyle: "default" },
    openGraph: {
      type: "website",
      locale: "bg_BG",
      siteName: "SIS Esthetics Hair",
      description: DESCRIPTION,
      // A finished look from the salon with its logo on the wall behind.
      images: [{ url: "/og/sis-esthetics.jpg", width: 1200, height: 1200, alt: "SIS Esthetics Hair – руса коса до раменете" }],
    },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf6f1" },
    { media: "(prefers-color-scheme: dark)", color: "#15110f" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // The theme script sets data-theme on <html> before React loads, hence suppressHydrationWarning.
    <html lang="bg" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
