"use client";

import { useState } from "react";
import type { AppLocale } from "@/lib/i18n";

export function ReviewSubmitCard(props: {
  orderId: string;
  orderNumber: string;
  productName: string;
  defaultAuthorName: string;
  locale?: AppLocale;
  initialReview?: {
    authorName: string;
    rating: number;
    comment: string;
  } | null;
}) {
  const isEs = props.locale === "es";
  const [rating, setRating] = useState(props.initialReview?.rating ?? 5);
  const [authorName, setAuthorName] = useState(
    props.initialReview?.authorName || props.defaultAuthorName,
  );
  const [comment, setComment] = useState(props.initialReview?.comment ?? "");
  const [saved, setSaved] = useState(Boolean(props.initialReview));
  const [editing, setEditing] = useState(!props.initialReview);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: props.orderId,
          orderNumber: props.orderNumber,
          authorName: authorName.trim(),
          rating,
          comment: comment.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(
          data.error ||
            (isEs
              ? "No se pudo guardar tu reseña."
              : "Could not save your review."),
        );
      }
      setSaved(true);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  if (saved && !editing) {
    return (
      <div className="mt-5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-900">
              {isEs ? "Tu reseña verificada" : "Your verified review"}
            </span>
            <span className="font-semibold text-amber-600">
              {"★".repeat(rating)}
              <span className="text-slate-300">{"★".repeat(5 - rating)}</span>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="font-semibold text-teal-700 hover:underline"
          >
            {isEs ? "Editar" : "Edit"}
          </button>
        </div>
        {comment && (
          <p className="mt-1.5 leading-5 text-slate-600">{comment}</p>
        )}
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-5 space-y-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-slate-900">
            {isEs
              ? `¿Qué te pareció ${props.productName}?`
              : `How was ${props.productName}?`}
          </p>
          <p className="text-[11px] text-slate-500">
            {isEs
              ? "Tu opinión ayuda a otros compradores (se muestra como Compra verificada)."
              : "Your feedback helps other buyers (shown as Verified purchase)."}
          </p>
        </div>
        <div
          className="flex items-center gap-1"
          role="radiogroup"
          aria-label={isEs ? "Calificación" : "Rating"}
        >
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onClick={() => setRating(star)}
              aria-label={`${star} / 5`}
              className={`text-lg leading-none transition ${
                star <= rating
                  ? "text-amber-500 hover:scale-110"
                  : "text-slate-300 hover:text-amber-300"
              }`}
            >
              ★
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700">
          {error}
        </p>
      )}

      <div className="grid gap-2.5 sm:grid-cols-2">
        <input
          required
          minLength={2}
          maxLength={80}
          value={authorName}
          onChange={(e) => setAuthorName(e.target.value)}
          placeholder={isEs ? "Tu nombre (ej. Carlos M.)" : "Your name"}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
        />
        <input
          maxLength={600}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder={
            isEs
              ? "Comentario breve (opcional)"
              : "Short comment (optional)"
          }
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
        />
      </div>

      <div className="flex items-center justify-end gap-2">
        {saved && (
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            {isEs ? "Cancelar" : "Cancel"}
          </button>
        )}
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 transition hover:border-teal-300 hover:bg-teal-50/50 hover:text-teal-800 disabled:opacity-60"
        >
          {busy
            ? isEs ? "Guardando..." : "Saving..."
            : isEs ? "Publicar reseña" : "Post review"}
        </button>
      </div>
    </form>
  );
}
