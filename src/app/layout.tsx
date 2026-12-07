import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Payments — Plataforma Self-Hosted de Pasarelas y Tiendas Digitales",
  description:
    "Orquestador modular de pasarelas globales, LatAm y Guatemala con checkout universal, licencias, suscripciones, multi-tienda y dominios personalizados.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
