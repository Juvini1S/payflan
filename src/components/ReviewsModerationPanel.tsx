"use client";

import { useEffect, useState } from "react";

interface ModeratedReviewRow {
  id: string;
  productId: string;
  orderId: string;
  customerEmail: string;
  authorName: string;
  rating: number;
  comment: string;
  hidden: boolean;
  createdAt: string;
}

export function ReviewsModerationPanel(props: {
  storeId: string;
  products: Array<{ id: string; name: string }>;
  locale?: "es" | "en";
}) {
  const isEs = props.locale !== "en";
  const [reviews, setReviews] = useState<ModeratedReviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const productNameById = new Map(props.products.map((p) => [p.id, p.name]));

  async function loadReviews() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `/api/reviews?storeId=${encodeURIComponent(props.storeId)}`,
      );
      const data = (await res.json().catch(() => ({}))) as {
        reviews?: ModeratedReviewRow[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "No se pudieron cargar las reseñas.");
      }
      setReviews(data.reviews ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error cargando reseñas.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!props.storeId) return;
    void loadReviews();
  }, [props.storeId]);

  async function toggleHidden(rev: ModeratedReviewRow) {
    setBusyId(rev.id);
    setError("");
    try {
      const res = await fetch(`/api/reviews/${rev.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hidden: !rev.hidden }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "No se pudo actualizar la reseña.");
      }
      setReviews((prev) =>
        prev.map((r) => (r.id === rev.id ? { ...r, hidden: !r.hidden } : r)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusyId(null);
    }
  }

  async function deleteReview(rev: ModeratedReviewRow) {
    if (
      !window.confirm(
        `¿Eliminar permanentemente la reseña de "${rev.authorName}"?`,
      )
    ) {
      return;
    }
    setBusyId(rev.id);
    setError("");
    try {
      const res = await fetch(`/api/reviews/${rev.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "No se pudo eliminar la reseña.");
      }
      setReviews((prev) => prev.filter((r) => r.id !== rev.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusyId(null);
    }
  }

  const visibleCount = reviews.filter((r) => !r.hidden).length;
  const avgRating =
    visibleCount > 0
      ? (
          reviews
            .filter((r) => !r.hidden)
            .reduce((s, r) => s + r.rating, 0) / visibleCount
        ).toFixed(1)
      : null;

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {isEs
              ? `Reseñas verificadas (${reviews.length})`
              : `Verified reviews (${reviews.length})`}
          </h2>
          <p className="text-xs text-slate-500">
            {isEs
              ? "Calificaciones dejadas por compradores reales desde su recibo de orden. Puedes ocultar o eliminar cualquiera."
              : "Ratings submitted by verified buyers from their order receipt. You can hide or delete any review."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {avgRating && (
            <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800 ring-1 ring-amber-200/80 tabular-nums">
              ★ {avgRating} ({visibleCount} {isEs ? "visibles" : "visible"})
            </span>
          )}
          <button
            type="button"
            onClick={() => void loadReviews()}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            {isEs ? "↻ Actualizar" : "↻ Refresh"}
          </button>
        </div>
      </div>

      {error && (
        <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {error}
        </p>
      )}

      {loading ? (
        <p className="py-6 text-center text-xs text-slate-500">
          {isEs ? "Cargando reseñas..." : "Loading reviews..."}
        </p>
      ) : reviews.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 py-8 text-center text-xs text-slate-500">
          {isEs
            ? "Aún no tienes reseñas en esta tienda. Cuando un cliente pague una orden podrá dejar su calificación verificada en su recibo."
            : "No reviews yet for this store. Once a customer completes an order, they can submit a verified review from their receipt."}
        </p>
      ) : (
        <div className="divide-y divide-slate-100">
          {reviews.map((rev) => (
            <div
              key={rev.id}
              className={`flex flex-wrap items-start justify-between gap-4 py-3.5 ${
                rev.hidden ? "opacity-60" : ""
              }`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-slate-900">
                    {rev.authorName}
                  </span>
                  <span className="text-amber-500">
                    {"★".repeat(rev.rating)}
                    <span className="text-slate-200">
                      {"★".repeat(5 - rev.rating)}
                    </span>
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                    {productNameById.get(rev.productId) || "Producto"}
                  </span>
                  {rev.hidden && (
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      Oculta
                    </span>
                  )}
                </div>
                {rev.comment ? (
                  <p className="text-xs leading-5 text-slate-700">
                    {rev.comment}
                  </p>
                ) : (
                  <p className="text-xs italic text-slate-400">
                    (Sin comentario escrito)
                  </p>
                )}
                <p className="text-[11px] text-slate-400">
                  {rev.customerEmail} ·{" "}
                  {new Date(rev.createdAt).toLocaleDateString("es-GT")}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={busyId === rev.id}
                  onClick={() => void toggleHidden(rev)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  {rev.hidden ? (isEs ? "Mostrar" : "Show") : (isEs ? "Ocultar" : "Hide")}
                </button>
                <button
                  type="button"
                  disabled={busyId === rev.id}
                  onClick={() => void deleteReview(rev)}
                  className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                >
                  {isEs ? "Eliminar" : "Delete"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
