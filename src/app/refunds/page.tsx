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

export default async function RefundsPage() {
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
          <h1 className="text-2xl font-bold text-slate-900">Política de Reembolsos</h1>
          <p className="mt-1 text-xs text-slate-500">
            Última actualización: {new Date().getFullYear()} · {brand.name}
          </p>
        </div>

        <div className="space-y-4 text-sm leading-relaxed text-slate-700">
          <section>
            <h2 className="font-bold text-slate-900">1. Garantía de satisfacción</h2>
            <p className="mt-1">
              Si experimentas un problema técnico que no podamos resolver o el software no cumple
              con lo descrito, puedes solicitar un reembolso dentro de los primeros{" "}
              <strong>14 días calendario</strong> posteriores a tu compra inicial.
            </p>
          </section>

          <section>
            <h2 className="font-bold text-slate-900">2. Efecto sobre licencias</h2>
            <p className="mt-1">
              Al aprobarse y procesarse un reembolso (o ante un contracargo bancario), la clave de
              licencia asociada a la orden será revocada automáticamente de manera inmediata.
            </p>
          </section>

          <section>
            <h2 className="font-bold text-slate-900">3. Cómo solicitar un reembolso</h2>
            <p className="mt-1">
              Envía un correo a{" "}
              <a
                href={`mailto:${brand.supportEmail}`}
                className="font-semibold text-teal-700 underline"
              >
                {brand.supportEmail}
              </a>{" "}
              indicando el correo usado en la compra y tu número de orden. Respondemos normalmente
              en un plazo de 24 a 48 horas hábiles.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
