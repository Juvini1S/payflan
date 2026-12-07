import Link from "next/link";
import { asc } from "drizzle-orm";
import { getDb } from "@/db";
import { stores } from "@/db/schema";

export const dynamic = "force-dynamic";

async function getPrimaryStoreInfo() {
  const db = await getDb();
  const store = await db.query.stores.findFirst({
    orderBy: [asc(stores.createdAt)],
  });
  return {
    name: store?.name || "Payments Store",
    supportEmail: store?.supportEmail || "soporte@ejemplo.com",
  };
}

export default async function PrivacyPage() {
  const brand = await getPrimaryStoreInfo();

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50/45 via-[#f8fafc] to-sky-50/55 px-6 py-12">
      <div className="mx-auto max-w-3xl space-y-6 rounded-2xl border border-slate-200/80 bg-white p-8 shadow-[0_8px_30px_rgba(15,23,42,0.05)]">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 hover:text-teal-900"
        >
          ← Volver a la tienda
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Política de Privacidad</h1>
          <p className="mt-1 text-xs text-slate-500">
            Última actualización: {new Date().getFullYear()} · {brand.name}
          </p>
        </div>

        <div className="space-y-4 text-sm leading-relaxed text-slate-700">
          <section>
            <h2 className="font-bold text-slate-900">1. Datos que recopilamos</h2>
            <p className="mt-1">
              Únicamente almacenamos los datos estrictamente necesarios para procesar tu pedido,
              entregar tus licencias y brindarte soporte: nombre, correo electrónico, historial de
              órdenes y metadatos técnicos mínimos de activación de licencias.
            </p>
          </section>

          <section>
            <h2 className="font-bold text-slate-900">2. Seguridad de pagos (PCI-Free)</h2>
            <p className="mt-1">
              <strong>Nunca almacenamos ni tocamos datos de tarjetas de crédito o débito</strong> en
              nuestros servidores. Todos los pagos se procesan directamente en las plataformas
              certificadas de nuestras pasarelas (Recurrente, Stripe, PayPal, etc.).
            </p>
          </section>

          <section>
            <h2 className="font-bold text-slate-900">3. Tus derechos</h2>
            <p className="mt-1">
              No vendemos ni compartimos tu información con terceros con fines publicitarios. Puedes
              solicitar acceso, corrección o eliminación de tus datos personales escribiendo a{" "}
              <a
                href={`mailto:${brand.supportEmail}`}
                className="font-semibold text-teal-700 underline"
              >
                {brand.supportEmail}
              </a>
              .
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
