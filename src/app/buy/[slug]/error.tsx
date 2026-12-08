"use client";

export default function CheckoutError(props: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#fafafa] p-6 text-slate-900">
      <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-7 text-center shadow-xs">
        <p className="text-xs font-semibold uppercase tracking-wider text-amber-600">
          Checkout
        </p>
        <h1 className="mt-2 text-lg font-bold text-slate-950">
          Ocurrió un problema al cargar el checkout
        </h1>
        <p className="mt-2 text-xs leading-5 text-slate-500">
          {props.error?.message || "Intenta recargar esta pantalla para continuar con tu compra."}
        </p>
        <div className="mt-5 flex justify-center gap-2.5">
          <button
            type="button"
            onClick={() => props.reset()}
            className="btn-primary rounded-lg px-4 py-2 text-sm font-semibold transition"
          >
            Reintentar
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Recargar página
          </button>
        </div>
      </div>
    </div>
  );
}
