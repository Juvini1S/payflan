import Link from "next/link";
import type { GatewayMetadata } from "@/gateways/types";
import { BrandLogo } from "@/components/BrandLogo";
import { ThemeToggle } from "@/components/ThemeToggle";

const REGION_LABEL: Record<string, string> = {
  guatemala: "Guatemala",
  latam: "LatAm",
  global: "Global",
};

const COMPARISON_ROWS: Array<{
  feature: string;
  payments: string;
  mor: string;
  marketplace: string;
}> = [
  {
    feature: "Comisión de plataforma",
    payments: "0% siempre",
    mor: "4% – 5% + tarifa fija",
    marketplace: "10% + comisiones extra",
  },
  {
    feature: "Fondos y depósitos",
    payments: "Directo a tu pasarela",
    mor: "Retenidos 7 – 30 días",
    marketplace: "Ciclos semanales / mínimos",
  },
  {
    feature: "Pasarelas GT y LatAm",
    payments: "14 conectores + bancos GT",
    mor: "Limitado a Stripe / PayPal",
    marketplace: "Solo sus métodos internos",
  },
  {
    feature: "Propiedad de clientes y BD",
    payments: "100% tuya (SQLite / Turso)",
    mor: "Dependiente de la plataforma",
    marketplace: "Controlada por terceros",
  },
  {
    feature: "Licencias y webhooks",
    payments: "API nativa + HMAC-SHA256",
    mor: "Planes avanzados / límites",
    marketplace: "Muy básico o inexistente",
  },
  {
    feature: "Seguridad y privacidad",
    payments: "AES-256-GCM · PCI-free · CSRF",
    mor: "Caja cerrada en la nube",
    marketplace: "Sin control de infraestructura",
  },
];

const PRO_FEATURES = [
  {
    title: "Multi-tienda ilimitada",
    description:
      "Crea y administra múltiples marcas, monedas y catálogos desde una sola instancia.",
    badge: "MULTI-TIENDA",
  },
  {
    title: "Dominios personalizados",
    description:
      "Mapea tu propio dominio con verificación DNS para que cada tienda cargue en su raíz.",
    badge: "CUSTOM DOMAINS",
  },
  {
    title: "Licencias Ed25519 offline",
    description:
      "Firma y verifica licencias de software con criptografía asimétrica sin depender de terceros.",
    badge: "ED25519",
  },
  {
    title: "Respaldos a Telegram",
    description:
      "Backup automático periódico de tu base de datos SQLite enviado directo a tu chat privado.",
    badge: "BACKUPS",
  },
  {
    title: "Recordatorios automáticos",
    description:
      "Avisa por correo y Telegram 7 días antes de que venza una licencia o suscripción.",
    badge: "RETENCIÓN",
  },
  {
    title: "Webhooks y presets HMAC",
    description:
      "Conecta tu backend o Cloudflare Worker con reintentos en 1 clic y firmas SHA-256.",
    badge: "DEVELOPERS",
  },
];

const FAQ_ITEMS = [
  {
    q: "¿Payments cobra alguna comisión por cada venta?",
    a: "No. Payments cobra 0% de comisión sobre tus ventas. El dinero va directo a tu cuenta de Recurrente, PayPal, Stripe, Mercado Pago o tu banco local; únicamente pagas la tarifa normal de la pasarela que elijas.",
  },
  {
    q: "¿Puedo cobrar en Quetzales (GTQ) y Dólares (USD) al mismo tiempo?",
    a: "Sí. El checkout incluye conversión automática multimoneda (GTQ, USD, EUR, MXN y más) con tasas configurables por tienda. Si un cliente está en GTQ y quiere pagar con PayPal, puede cambiar a USD con 1 clic.",
  },
  {
    q: "¿Payments guarda datos de tarjetas de crédito?",
    a: "Nunca. Toda la arquitectura es 100% PCI-free: los pagos se procesan mediante iframes oficiales certificados (como PayPal Smart Buttons o Recurrente embebido) o redirección segura directo a la pasarela.",
  },
  {
    q: "¿Cómo funciona la entrega de licencias y archivos digitales?",
    a: "Al confirmarse el pago (vía captura API o webhook firmado), Payments emite automáticamente la llave de licencia, habilita la descarga protegida, envía el correo al cliente y dispara tus webhooks HMAC + alerta a Telegram.",
  },
  {
    q: "¿Dónde se guarda mi base de datos y mis archivos?",
    a: "En tu propio servidor (volumen Docker con SQLite + almacenamiento local) o en tu propia cuenta de Turso y Cloudflare R2. Tienes control y propiedad total del 100% de tus datos.",
  },
  {
    q: "¿Cuánto tarda desplegarlo en un VPS?",
    a: "Menos de 2 minutos con Docker Compose: copias .env.docker.example a .env.docker, ajustas tu APP_URL y corres docker compose up -d. Las migraciones y claves criptográficas se inicializan automáticamente.",
  },
];

export function PaymentsLanding(props: {
  isLoggedIn: boolean;
  gateways: GatewayMetadata[];
}) {
  const activeGateways = props.gateways.filter((g) => g.implemented);
  const primaryHref = props.isLoggedIn ? "/dashboard" : "/login";

  return (
    <div className="min-h-screen bg-[#fafafa] text-slate-900">
      {/* Floating Glass Pill Navbar */}
      <div className="sticky top-4 z-30 mx-auto max-w-5xl px-4">
        <header className="landing-floating-nav flex items-center justify-between gap-3 rounded-full border border-slate-200/90 px-4 py-2.5 sm:px-5">
          <Link href="/" className="shrink-0">
            <BrandLogo size="sm" />
          </Link>

          <nav className="hidden items-center gap-1 text-xs font-semibold text-slate-600 md:flex">
            <a
              href="#features"
              className="rounded-full px-3 py-1.5 transition hover:bg-slate-100 hover:text-slate-900"
            >
              Funciones
            </a>
            <a
              href="#compare"
              className="rounded-full px-3 py-1.5 transition hover:bg-slate-100 hover:text-slate-900"
            >
              Comparativa
            </a>
            <a
              href="#gateways"
              className="rounded-full px-3 py-1.5 transition hover:bg-slate-100 hover:text-slate-900"
            >
              Pasarelas
            </a>
            <a
              href="#how-it-works"
              className="rounded-full px-3 py-1.5 transition hover:bg-slate-100 hover:text-slate-900"
            >
              Cómo funciona
            </a>
            <a
              href="#faq"
              className="rounded-full px-3 py-1.5 transition hover:bg-slate-100 hover:text-slate-900"
            >
              FAQ
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              href="/portal"
              className="hidden rounded-full px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 sm:inline-flex"
            >
              Portal
            </Link>
            <ThemeToggle variant="icon" />
            <Link
              href={primaryHref}
              className="btn-primary rounded-full px-4 py-1.5 text-xs font-semibold transition"
            >
              {props.isLoggedIn ? "Dashboard" : "Iniciar sesión"}
            </Link>
          </div>
        </header>
      </div>

      {/* HERO SECTION */}
      <section className="mx-auto mt-6 max-w-6xl px-4 sm:px-6">
        <div className="landing-hero-surface relative overflow-hidden rounded-[32px] border border-slate-200/80 px-6 py-16 text-center shadow-[0_14px_44px_-24px_rgba(15,23,42,0.14)] sm:px-12 sm:py-24 lg:py-28">
          {/* 4 Floating Corner Proof Cards (Desktop XL) */}
          <div className="hidden xl:block">
            {/* Top-Left */}
            <div
              className="landing-float-a absolute left-8 top-8 z-20 w-52 cursor-default rounded-2xl border border-slate-200/80 bg-white/90 p-3.5 text-left shadow-[0_14px_30px_-14px_rgba(15,23,42,0.18)] backdrop-blur-xs"
              style={{ ["--card-rot" as string]: "-3deg" }}
            >
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-xs font-extrabold text-emerald-700 ring-1 ring-emerald-200/80">
                  0%
                </span>
                <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  0% COMISIÓN
                </span>
              </div>
              <p className="mt-2.5 text-xs font-bold text-slate-900">
                Conserva tus ingresos
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Solo pagas la tarifa de tu pasarela
              </p>
            </div>

            {/* Top-Right */}
            <div
              className="landing-float-b absolute right-8 top-10 z-20 w-52 cursor-default rounded-2xl border border-slate-200/80 bg-white/90 p-3.5 text-left shadow-[0_14px_30px_-14px_rgba(15,23,42,0.18)] backdrop-blur-xs"
              style={{ ["--card-rot" as string]: "3deg", animationDelay: "0.7s" }}
            >
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-sm font-bold text-teal-700 ring-1 ring-teal-200/80">
                  ✓
                </span>
                <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  INSTANTÁNEO
                </span>
              </div>
              <p className="mt-2.5 text-xs font-bold text-slate-900">
                Entrega automática
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Licencias, descargas y webhooks
              </p>
            </div>

            {/* Bottom-Left */}
            <div
              className="landing-float-b absolute bottom-8 left-10 z-20 w-52 cursor-default rounded-2xl border border-slate-200/80 bg-white/90 p-3.5 text-left shadow-[0_14px_30px_-14px_rgba(15,23,42,0.18)] backdrop-blur-xs"
              style={{ ["--card-rot" as string]: "-2deg", animationDelay: "1.3s" }}
            >
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-xs font-extrabold text-sky-700 ring-1 ring-sky-200/80">
                  {activeGateways.length}
                </span>
                <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  PASARELAS
                </span>
              </div>
              <p className="mt-2.5 text-xs font-bold text-slate-900">
                GT, LatAm y Global
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Recurrente, PayPal, Stripe y más
              </p>
            </div>

            {/* Bottom-Right */}
            <div
              className="landing-float-a absolute bottom-9 right-10 z-20 w-52 cursor-default rounded-2xl border border-slate-200/80 bg-white/90 p-3.5 text-left shadow-[0_14px_30px_-14px_rgba(15,23,42,0.18)] backdrop-blur-xs"
              style={{ ["--card-rot" as string]: "2deg", animationDelay: "0.4s" }}
            >
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-xs font-bold text-amber-700 ring-1 ring-amber-200/80">
                  ★
                </span>
                <span className="font-mono text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  SELF-HOSTED
                </span>
              </div>
              <p className="mt-2.5 text-xs font-bold text-slate-900">
                Tu servidor, tus datos
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Docker, SQLite &amp; Cloudflare R2
              </p>
            </div>
          </div>

          {/* Centered Editorial Hero Copy */}
          <div className="relative z-10 mx-auto max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200/80 bg-white/90 px-4 py-1.5 text-xs font-semibold text-emerald-800 shadow-2xs">
              <span className="text-emerald-600">✦</span>
              <span>Alternativa self-hosted a Lemon Squeezy y Polar</span>
            </div>

            <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-slate-950 sm:text-6xl lg:text-[64px] lg:leading-[1.04]">
              Vende productos digitales{" "}
              <span className="text-teal-700">bajo tus propias reglas.</span>
            </h1>

            <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-slate-600 sm:text-lg">
              Conecta tus pasarelas locales y globales, entrega licencias,
              descargas y suscripciones en automático y cobra directo sin
              comisiones intermedias.
            </p>

            {/* Pill CTAs */}
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href={primaryHref}
                className="btn-primary inline-flex items-center gap-2 rounded-full px-7 py-3.5 text-sm font-semibold transition"
              >
                <span>
                  {props.isLoggedIn ? "Abrir mi Dashboard" : "Comenzar ahora"}
                </span>
                <span aria-hidden="true">→</span>
              </Link>
              <a
                href="#features"
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-6 py-3.5 text-sm font-semibold text-slate-800 shadow-2xs transition hover:bg-slate-50"
              >
                Explorar funciones
              </a>
              <Link
                href="/portal"
                className="px-3 py-2 text-sm font-semibold text-slate-600 transition hover:text-slate-950 hover:underline"
              >
                Portal de Clientes
              </Link>
            </div>

            <p className="mt-6 font-mono text-[11px] font-medium text-slate-500">
              0% comisión de plataforma · Corre en Docker o Cloudflare · Webhooks HMAC-SHA256
            </p>
          </div>
        </div>
      </section>

      {/* STACK / INTEGRATIONS STRIP */}
      <section className="mx-auto mt-10 max-w-5xl px-4 text-center sm:px-6">
        <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">
          CORRE EN TU INFRAESTRUCTURA · CONECTA CON TUS PASARELAS
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
          {[
            "Docker & SQLite",
            "Cloudflare R2",
            "Recurrente GT",
            "PayPal Smart Buttons",
            "Stripe",
            "Mercado Pago",
            "Telegram Alerts",
          ].map((item) => (
            <span
              key={item}
              className="card-interactive inline-flex cursor-default items-center gap-2 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {item}
            </span>
          ))}
        </div>
      </section>

      {/* COMPARISON TABLE */}
      <section id="compare" className="mx-auto mt-20 max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-teal-700">
            POR QUÉ SELF-HOSTED
          </p>
          <h2 className="mt-2.5 text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
            Mantén el control total, evita el impuesto de plataforma
          </h2>
          <p className="mt-3 text-sm leading-6 text-slate-600 sm:text-base">
            Tus ventas van directo a tu pasarela, tu base de datos vive en tu
            servidor y nadie puede congelar tu tienda ni quedarse con un 5%–10%
            de cada orden.
          </p>
        </div>

        <div className="mt-8 overflow-x-auto rounded-3xl border border-slate-200/80 bg-white shadow-[0_8px_30px_-16px_rgba(15,23,42,0.08)]">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200/80 text-xs uppercase tracking-wider text-slate-500">
                <th className="px-6 py-4 font-bold">Capacidad</th>
                <th className="bg-emerald-50 px-6 py-4 font-extrabold text-emerald-900">
                  Payments (Self-Hosted)
                </th>
                <th className="px-6 py-4 font-semibold">
                  Plataformas MoR (5%)
                </th>
                <th className="px-6 py-4 font-semibold">
                  Marketplaces (10%)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {COMPARISON_ROWS.map((row) => (
                <tr
                  key={row.feature}
                  className="transition hover:bg-slate-50/70"
                >
                  <td className="px-6 py-4 font-semibold text-slate-800">
                    {row.feature}
                  </td>
                  <td className="bg-emerald-50/50 px-6 py-4 font-bold text-emerald-900">
                    <span className="mr-1.5 text-emerald-600">✓</span>
                    {row.payments}
                  </td>
                  <td className="px-6 py-4 text-slate-500">{row.mor}</td>
                  <td className="px-6 py-4 text-slate-500">{row.marketplace}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3 STACKED VISUAL FEATURE PANELS WITH BESPOKE HTML/CSS MOCKUPS */}
      <section
        id="features"
        className="mx-auto mt-20 max-w-6xl space-y-6 px-4 sm:px-6"
      >
        {/* PANEL 1: Checkout & Multi-currency */}
        <div className="rounded-[32px] border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_-16px_rgba(15,23,42,0.07)] sm:p-10">
          <div className="mx-auto max-w-2xl text-center">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-teal-700">
              CHECKOUT Y MULTIMONEDA
            </p>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
              Cobra en GTQ, USD y más sin fricción.
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Soporta planes mensuales, anuales, vitalicios, asientos extra,
              cupones y cambio de moneda instantáneo con conversión automática.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2 text-xs font-semibold text-slate-700">
              {[
                "PCI-free certificado",
                "GTQ / USD automático",
                "PayPal Smart Buttons",
                "Recurrente embebido",
              ].map((pill) => (
                <span
                  key={pill}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-slate-50 px-3 py-1"
                >
                  <span className="text-emerald-600">✓</span>
                  {pill}
                </span>
              ))}
            </div>
          </div>

          {/* Sky Dot-Matrix Mockup Stage */}
          <div className="landing-stage-sky relative mt-8 overflow-hidden rounded-[24px] border border-slate-200/70 px-4 py-10 sm:px-10 sm:py-12">
            <div className="relative mx-auto flex max-w-3xl flex-col items-center justify-center gap-6 lg:flex-row">
              {/* Left floating micro-card */}
              <div
                className="landing-float-a hidden w-48 cursor-default rounded-2xl border border-slate-200/80 bg-white p-4 shadow-md lg:block"
                style={{ ["--card-rot" as string]: "-3deg" }}
              >
                <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                  NUEVA ORDEN
                </p>
                <p className="mt-1 text-xl font-extrabold text-slate-950 tabular-nums">
                  +GTQ 39.00
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Recurrente GT · Pagada
                </p>
              </div>

              {/* Center Checkout Card Mockup */}
              <div className="card-interactive w-full max-w-sm rounded-2xl border border-slate-200/90 bg-white p-5 shadow-lg">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                  <div>
                    <p className="text-sm font-bold text-slate-950">
                      Software Pro · Mensual
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Licencia automática · 2 cuentas base
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px] font-bold">
                    <span className="px-2 py-0.5 text-slate-500">GTQ</span>
                    <span className="btn-primary rounded-md px-2 py-0.5">
                      USD
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex items-baseline justify-between">
                  <span className="text-xs font-medium text-slate-500">
                    Total a pagar
                  </span>
                  <span className="text-xl font-extrabold text-slate-950 tabular-nums">
                    USD 5.00
                    <span className="text-xs font-normal text-slate-400">
                      /mes
                    </span>
                  </span>
                </div>

                <div className="mt-4 space-y-2">
                  <div className="flex w-full cursor-default items-center justify-center rounded-xl bg-[#FFC439] py-2.5 text-xs font-extrabold text-[#003087] transition hover:brightness-95">
                    PayPal
                  </div>
                  <div className="btn-primary flex w-full cursor-default items-center justify-center rounded-xl py-2.5 text-xs font-semibold transition">
                    Pagar con Tarjeta · Apple Pay · GPay
                  </div>
                </div>
              </div>

              {/* Right floating micro-card */}
              <div
                className="landing-float-b hidden w-48 cursor-default rounded-2xl border border-slate-200/80 bg-white p-4 shadow-md lg:block"
                style={{ ["--card-rot" as string]: "3deg", animationDelay: "0.9s" }}
              >
                <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  FLUJO DIRECTO
                </p>
                <p className="mt-1 text-sm font-bold text-slate-950">
                  Tu cuenta, tu dinero
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Payments nunca retiene tus fondos
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* PANEL 2: Licenses, Downloads & Customer Portal */}
        <div className="rounded-[32px] border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_-16px_rgba(15,23,42,0.07)] sm:p-10">
          <div className="mx-auto max-w-2xl text-center">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-teal-700">
              ENTREGA Y PORTAL DE CLIENTES
            </p>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
              Llaves de licencia, archivos protegidos y portal 24/7.
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Tus compradores consultan sus compras confirmadas, descargan
              archivos y gestionan sus licencias o suscripciones sin abrir tickets.
            </p>
          </div>

          {/* Mint Dot-Matrix Browser Mockup Stage */}
          <div className="landing-stage-mint relative mt-8 overflow-hidden rounded-[24px] border border-slate-200/70 px-4 py-10 sm:px-10 sm:py-12">
            <div className="relative mx-auto max-w-2xl">
              <div className="card-interactive overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-lg">
                {/* Fake Browser Bar */}
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2.5">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                  </div>
                  <span className="rounded-md bg-white px-3 py-0.5 font-mono text-[10px] text-slate-500 ring-1 ring-slate-200/80">
                    /portal · Mis compras y licencias
                  </span>
                  <span className="w-8" />
                </div>

                <div className="space-y-4 p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-950">
                        Software Pro — Plan Anual
                      </p>
                      <p className="text-xs text-slate-500">
                        ORD-8F2K9P-A14B · Pagada con PayPal
                      </p>
                    </div>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200/80">
                      Activa · 1 instancia
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200/80 bg-emerald-50/50 px-4 py-3">
                    <div>
                      <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-teal-800">
                        LLAVE DE LICENCIA
                      </p>
                      <p className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                        LIC-PRO-8F4A-9B2C-4D1E
                      </p>
                    </div>
                    <span className="rounded-lg border border-teal-200 bg-white px-3 py-1.5 text-xs font-semibold text-teal-800">
                      Copiar clave
                    </span>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-slate-200/80 px-4 py-2.5 text-xs">
                    <span className="font-medium text-slate-700">
                      instalador-pro-v2.4.zip (24.8 MB)
                    </span>
                    <span className="font-bold text-teal-700">Descargar ↓</span>
                  </div>
                </div>
              </div>

              {/* Floating Notification Toast */}
              <div
                className="landing-float-a mt-4 flex cursor-default items-center gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 shadow-md sm:absolute sm:-bottom-4 sm:-right-4 sm:mt-0"
                style={{ ["--card-rot" as string]: "1.5deg", animationDelay: "0.5s" }}
              >
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-bold text-emerald-700">
                  ✓
                </span>
                <div className="text-left">
                  <p className="text-xs font-bold text-slate-900">
                    Compra entregada
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Correo, webhook HMAC y alerta Telegram enviados
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* PANEL 3: Analytics, Coupons & Webhooks */}
        <div className="rounded-[32px] border border-slate-200/80 bg-white p-6 shadow-[0_8px_30px_-16px_rgba(15,23,42,0.07)] sm:p-10">
          <div className="mx-auto max-w-2xl text-center">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-teal-700">
              ANALÍTICA, CUPONES Y WEBHOOKS
            </p>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
              Mide ingresos, lanza promos y automatiza tu app.
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Gráficas comparativas por periodo, exportación CSV, cupones por
              porcentaje o monto fijo, API de licencias y reintento de webhooks
              en 1 clic.
            </p>
          </div>

          {/* Warm Amber Dot-Matrix Mockup Stage */}
          <div className="landing-stage-amber relative mt-8 overflow-hidden rounded-[24px] border border-slate-200/70 px-4 py-10 sm:px-10 sm:py-12">
            <div className="relative mx-auto flex max-w-3xl flex-col items-center justify-center gap-5 lg:flex-row">
              {/* Revenue Bar Chart Card */}
              <div className="card-interactive w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-5 shadow-lg">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-slate-500">
                      Ingresos últimos 7 días
                    </p>
                    <p className="mt-0.5 text-2xl font-extrabold text-slate-950 tabular-nums">
                      GTQ 4,875.00
                    </p>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                    +34%
                  </span>
                </div>

                <div className="mt-6 flex h-28 items-end gap-2.5">
                  {[35, 52, 44, 68, 60, 82, 96].map((pct, i) => (
                    <div
                      key={i}
                      className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                    >
                      <div
                        className="w-full origin-bottom rounded-t-lg bg-emerald-500/85 transition duration-200 hover:scale-y-105 hover:bg-emerald-400"
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Stacked Micro Cards (Coupon + Webhook) */}
              <div className="flex w-full max-w-md flex-col gap-3.5 lg:w-64">
                <div
                  className="landing-float-a cursor-default rounded-2xl border border-slate-200/90 bg-white p-4 shadow-md"
                  style={{ ["--card-rot" as string]: "2deg" }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-700">
                      CUPÓN ACTIVO
                    </span>
                    <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                      -20%
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-sm font-extrabold text-slate-950">
                    LANZAMIENTO20
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    42 usos · Válido en GTQ y USD
                  </p>
                </div>

                <div
                  className="landing-float-b cursor-default rounded-2xl border border-slate-200/90 bg-white p-4 shadow-md"
                  style={{ ["--card-rot" as string]: "-1.5deg", animationDelay: "0.8s" }}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-teal-700">
                      WEBHOOK HMAC
                    </span>
                    <span className="text-[11px] font-bold text-emerald-600">
                      200 OK
                    </span>
                  </div>
                  <p className="mt-1.5 font-mono text-xs font-bold text-slate-900">
                    order.paid · license.issued
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Firma X-Payments-Signature verificada
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* DARK ANCHOR BLOCK #1: HOW IT WORKS (3 STEPS) */}
      <section
        id="how-it-works"
        className="mx-auto mt-20 max-w-6xl px-4 sm:px-6"
      >
        <div
          className="relative overflow-hidden rounded-[32px] border border-white/10 bg-[#121215] px-6 py-14 text-zinc-100 shadow-xl sm:px-12 sm:py-16"
          style={{
            backgroundImage:
              "radial-gradient(600px circle at 12% 15%, rgba(16, 185, 129, 0.18), transparent 60%)",
          }}
        >
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-400">
              CÓMO FUNCIONA
            </p>
            <h2 className="mt-2.5 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Despliega en tu VPS y empieza a cobrar en tres pasos.
            </h2>
          </div>

          <div className="mt-10 grid gap-5 border-t border-white/10 pt-8 md:grid-cols-3">
            <div className="card-pro-glass group cursor-default rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/20 font-mono text-xs font-extrabold text-emerald-300 ring-1 ring-emerald-400/30 transition group-hover:scale-110 group-hover:bg-emerald-500/30">
                1
              </span>
              <h3 className="mt-4 text-base font-bold text-white transition group-hover:text-emerald-300">
                Levanta el contenedor
              </h3>
              <p className="mt-2 text-sm leading-6 text-zinc-400">
                Corre{" "}
                <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-emerald-300">
                  docker compose up -d
                </code>{" "}
                en tu servidor. Las tablas SQLite y secretos criptográficos se
                crean solos.
              </p>
            </div>

            <div className="card-pro-glass group cursor-default rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/20 font-mono text-xs font-extrabold text-emerald-300 ring-1 ring-emerald-400/30 transition group-hover:scale-110 group-hover:bg-emerald-500/30">
                2
              </span>
              <h3 className="mt-4 text-base font-bold text-white transition group-hover:text-emerald-300">
                Conecta tu pasarela
              </h3>
              <p className="mt-2 text-sm leading-6 text-zinc-400">
                Pega tus llaves de Recurrente GT, PayPal, Stripe, Mercado Pago o
                bancos locales. Todo se cifra con{" "}
                <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-emerald-300">
                  AES-256-GCM
                </code>
                .
              </p>
            </div>

            <div className="card-pro-glass group cursor-default rounded-2xl border border-white/10 bg-white/[0.03] p-5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/20 font-mono text-xs font-extrabold text-emerald-300 ring-1 ring-emerald-400/30 transition group-hover:scale-110 group-hover:bg-emerald-500/30">
                3
              </span>
              <h3 className="mt-4 text-base font-bold text-white transition group-hover:text-emerald-300">
                Comparte y entrega en automático
              </h3>
              <p className="mt-2 text-sm leading-6 text-zinc-400">
                Comparte tu tienda{" "}
                <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-emerald-300">
                  /store/tu-marca
                </code>{" "}
                o un enlace directo{" "}
                <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-emerald-300">
                  /buy/producto
                </code>
                .
              </p>
            </div>
          </div>

          <div className="mt-10">
            <Link
              href={primaryHref}
              className="btn-primary inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold transition"
            >
              <span>
                {props.isLoggedIn ? "Ir al Dashboard" : "Entrar al panel"}
              </span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>

      {/* DARK ANCHOR BLOCK #2: OPEN-CORE + PAYMENTS PRO */}
      <section className="mx-auto mt-6 max-w-6xl px-4 sm:px-6">
        <div
          className="relative overflow-hidden rounded-[32px] border border-white/10 bg-[#121215] px-6 py-14 text-zinc-100 shadow-xl sm:px-12 sm:py-16"
          style={{
            backgroundImage:
              "radial-gradient(560px circle at 88% 14%, rgba(16, 185, 129, 0.2), transparent 58%), radial-gradient(500px circle at 12% 88%, rgba(14, 165, 233, 0.14), transparent 58%)",
          }}
        >
          <div className="grid gap-6 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-emerald-300">
                ✦ OPEN-CORE + PAYMENTS PRO
              </span>
              <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                Potente desde el día uno, listo para escalar cuando creces.
              </h2>
            </div>
            <p className="border-l-2 border-emerald-500/60 pl-4 text-sm leading-6 text-zinc-400 lg:col-span-5">
              El núcleo incluye tienda, checkout PCI-free, las 14 pasarelas,
              licencias y webhooks. Activa <strong>Payments Pro</strong> con un
              token Ed25519 cuando necesites multi-tienda y dominios propios.
            </p>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {PRO_FEATURES.map((item) => (
              <div
                key={item.title}
                className="card-pro-glass group cursor-default rounded-2xl border border-white/10 bg-white/[0.04] p-5 backdrop-blur-xs"
              >
                <div className="relative z-10 flex items-center justify-between gap-2">
                  <span className="inline-block rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider text-emerald-300 ring-1 ring-emerald-400/20 transition group-hover:bg-emerald-500/25 group-hover:text-emerald-200">
                    {item.badge}
                  </span>
                  <span
                    aria-hidden="true"
                    className="text-xs text-emerald-400/0 transition duration-200 group-hover:translate-x-0.5 group-hover:text-emerald-300"
                  >
                    →
                  </span>
                </div>
                <h3 className="relative z-10 mt-3 text-base font-bold text-white transition group-hover:text-emerald-200">
                  {item.title}
                </h3>
                <p className="relative z-10 mt-1.5 text-xs leading-5 text-zinc-400 transition group-hover:text-zinc-300">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 14 GATEWAYS SHOWCASE */}
      <section id="gateways" className="mx-auto mt-20 max-w-6xl px-4 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-teal-700">
              {activeGateways.length} CONECTORES INTEGRADOS
            </p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
              Pasarelas listas para activar con tus llaves
            </h2>
          </div>
          <Link
            href={props.isLoggedIn ? "/dashboard?tab=gateways" : "/login"}
            className="text-sm font-semibold text-teal-700 hover:underline"
          >
            Configurar pasarelas →
          </Link>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {activeGateways.map((gw) => (
            <div
              key={gw.id}
              className="card-interactive group cursor-default rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-emerald-500/70 transition group-hover:scale-125 group-hover:bg-emerald-500" />
                  <h3 className="font-bold text-slate-900 transition group-hover:text-teal-700">
                    {gw.name}
                  </h3>
                </div>
                <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
                  {REGION_LABEL[gw.region] || gw.region}
                </span>
              </div>
              <p className="mt-2 text-xs leading-5 text-slate-600">
                {gw.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 2-COLUMN FAQ ACCORDION */}
      <section id="faq" className="mx-auto mt-24 max-w-6xl px-4 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.18em] text-teal-700">
              PREGUNTAS FRECUENTES
            </p>
            <h2 className="mt-2.5 text-3xl font-extrabold tracking-tight text-slate-950 sm:text-4xl">
              Todo claro antes de empezar
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-600">
              Respuestas directas sobre comisiones, seguridad PCI-free,
              pasarelas y alojamiento en tu propio servidor.
            </p>
          </div>

          <div className="divide-y divide-slate-200/80 rounded-3xl border border-slate-200/80 bg-white px-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] lg:col-span-7">
            {FAQ_ITEMS.map((item, idx) => (
              <details
                key={item.q}
                open={idx === 0}
                className="group py-5"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-bold text-slate-900 transition hover:text-teal-700 sm:text-base">
                  <span>{item.q}</span>
                  <span className="shrink-0 font-mono text-lg font-normal text-slate-400 transition duration-200 group-open:rotate-45 group-open:text-teal-700">
                    +
                  </span>
                </summary>
                <p className="mt-3 pr-6 text-sm leading-6 text-slate-600">
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* FINAL CTA BANNER */}
      <section className="mx-auto mt-20 max-w-6xl px-4 sm:px-6">
        <div className="landing-cta-banner overflow-hidden rounded-[32px] px-6 py-16 text-center text-white shadow-xl sm:px-12 sm:py-20">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1 text-xs font-semibold text-white ring-1 ring-white/25 backdrop-blur-xs">
            <span>✦</span>
            <span>Tu próxima venta empieza aquí</span>
          </span>
          <h2 className="mx-auto mt-5 max-w-2xl text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            Construye el negocio digital que realmente es tuyo.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-emerald-50/90 sm:text-base">
            Sin comisiones por transacción, sin retenciones arbitrarias y con
            control total sobre tus clientes, licencias y pasarelas.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href={primaryHref}
              className="inline-flex items-center gap-2 rounded-full bg-[#ffffff] px-7 py-3.5 text-sm font-bold text-[#064e3b] shadow-md transition hover:bg-[#ecfdf5]"
            >
              <span>
                {props.isLoggedIn ? "Abrir mi Dashboard" : "Entrar ahora"}
              </span>
              <span aria-hidden="true">→</span>
            </Link>
            <Link
              href="/portal"
              className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-6 py-3.5 text-sm font-semibold text-white backdrop-blur-xs transition hover:bg-white/20"
            >
              Portal de Clientes
            </Link>
          </div>
        </div>
      </section>

      {/* MINIMAL FOOTER */}
      <footer className="mx-auto mt-16 max-w-6xl px-4 pb-12 sm:px-6">
        <div className="border-t border-slate-200/80 pt-8">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <BrandLogo size="sm" />
              <span className="text-xs text-slate-500">
                Pasarela de comercio digital self-hosted · 100% PCI-free
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-600">
              <a href="#features" className="hover:text-slate-950">
                Funciones
              </a>
              <a href="#gateways" className="hover:text-slate-950">
                Pasarelas
              </a>
              <a href="#faq" className="hover:text-slate-950">
                FAQ
              </a>
              <Link href="/portal" className="hover:text-slate-950">
                Portal
              </Link>
              <Link href={primaryHref} className="hover:text-slate-950">
                {props.isLoggedIn ? "Dashboard" : "Login"}
              </Link>
            </div>
          </div>

          <div className="mt-6 flex flex-col items-start justify-between gap-2 border-t border-slate-100 pt-5 text-[11px] text-slate-400 sm:flex-row sm:items-center">
            <p>© {new Date().getFullYear()} Payments. Todos los derechos reservados.</p>
            <div className="flex flex-wrap items-center gap-3">
              <Link href="/terms" className="hover:text-slate-700 hover:underline">
                Términos
              </Link>
              <span>·</span>
              <Link href="/refunds" className="hover:text-slate-700 hover:underline">
                Reembolsos
              </Link>
              <span>·</span>
              <Link href="/privacy" className="hover:text-slate-700 hover:underline">
                Privacidad
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
