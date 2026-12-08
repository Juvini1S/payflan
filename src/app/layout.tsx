import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Payments — Plataforma Self-Hosted de Pasarelas y Tiendas Digitales",
  description:
    "Orquestador modular de pasarelas globales, LatAm y Guatemala con checkout universal, licencias, suscripciones, multi-tienda y dominios personalizados.",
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
