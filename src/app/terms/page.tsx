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

export default async function TermsPage() {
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
          <h1 className="text-2xl font-bold text-slate-900">Términos de Servicio</h1>
          <p className="mt-1 text-xs text-slate-500">
            Última actualización: {new Date().getFullYear()} · {brand.name}
          </p>
        </div>

        <div className="space-y-4 text-sm leading-relaxed text-slate-700">
          <section>
            <h2 className="font-bold text-slate-900">1. Entrega digital y licencias</h2>
            <p className="mt-1">
              Los productos digitales, archivos descargables y claves de licencia se entregan
              electrónicamente al correo proporcionado durante el pago una vez confirmada la
              transacción. Las licencias de software están sujetas al límite de asientos o
              instancias indicado en el plan contratado.
            </p>
          </section>

          <section>
            <h2 className="font-bold text-slate-900">2. Suscripciones y renovaciones</h2>
            <p className="mt-1">
              Los planes recurrentes (mensuales o anuales) se renuevan automáticamente al final de
              cada periodo hasta que sean cancelados. Puedes cancelar tu suscripción en cualquier
              momento desde el{" "}
              <Link href="/portal" className="font-semibold text-teal-700 underline">
                Portal de Clientes
              </Link>
              , conservando acceso hasta finalizar el periodo ya pagado.
            </p>
          </section>

          <section>
            <h2 className="font-bold text-slate-900">3. Uso aceptable</h2>
            <p className="mt-1">
              No está permitida la redistribución pública, reventa no autorizada ni alteración de
              las claves de licencia. Ante fraude, disputa bancaria o abuso comprobado, la licencia
              podrá ser revocada inmediatamente.
            </p>
          </section>

          <section>
            <h2 className="font-bold text-slate-900">4. Contacto</h2>
            <p className="mt-1">
              Para cualquier consulta sobre estos términos o tu compra, escríbenos a{" "}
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
