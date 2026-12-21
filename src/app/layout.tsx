import type { Metadata } from "next";
import { BRAND_NAME, BRAND_OG_IMAGE, BRAND_TAGLINE } from "@/lib/brand";
import "./globals.css";

export const metadata: Metadata = {
  title: `${BRAND_NAME} — ${BRAND_TAGLINE}`,
  description:
    "Orquestador modular de pasarelas globales, LatAm y Guatemala con checkout universal, licencias, suscripciones, multi-tienda y dominios personalizados.",
  icons: {
    icon: [
      { url: "/brand/isotipo.svg", type: "image/svg+xml" },
      { url: "/brand/favicon.png", type: "image/png", sizes: "512x512" },
    ],
    shortcut: "/brand/favicon.png",
  },
  openGraph: {
    title: `${BRAND_NAME} — ${BRAND_TAGLINE}`,
    description:
      "Plataforma self-hosted de tiendas digitales y físicas, licencias, suscripciones y 15 pasarelas de pago sin comisiones intermedias.",
    siteName: BRAND_NAME,
    images: [
      {
        url: BRAND_OG_IMAGE,
        width: 1200,
        height: 630,
        alt: `${BRAND_NAME} — ${BRAND_TAGLINE}`,
      },
    ],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: `${BRAND_NAME} — ${BRAND_TAGLINE}`,
    description:
      "Plataforma self-hosted de tiendas digitales y físicas, licencias, suscripciones y 15 pasarelas de pago.",
    images: [BRAND_OG_IMAGE],
  },
};

const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem('payments-theme');var d=s?s==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.classList.toggle('dark',d);document.documentElement.dataset.theme=d?'dark':'light';}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
