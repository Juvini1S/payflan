"use client";

import { useEffect, useState } from "react";

export interface CustomSelectOption {
  value: string;
  label: string;
}

export function CustomSelect(props: {
  value: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<CustomSelectOption>;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  size?: "sm" | "md";
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const size = props.size ?? "md";
  const selected = props.options.find((o) => o.value === props.value);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const sizeClass =
    size === "sm"
      ? "px-3 py-1.5 text-xs"
      : "px-3 py-2 text-sm";

  return (
    <div className={`relative ${props.className ?? "w-full"}`}>
      <button
        type="button"
        disabled={props.disabled}
        aria-label={props.ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`flex w-full items-center justify-between gap-2 rounded-lg border bg-[#f8fafc] text-left font-normal text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-60 ${sizeClass} ${
          open
            ? "border-teal-600 bg-white ring-3 ring-teal-500/15"
            : "border-slate-200 hover:border-slate-300"
        }`}
      >
        <span className="min-w-0 flex-1 truncate">
          {selected ? selected.label : (props.placeholder ?? "Seleccionar...")}
        </span>
        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
            open ? "rotate-180 text-teal-600" : ""
          }`}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 8l4 4 4-4" />
        </svg>
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={() => setOpen(false)}
          />
          <div
            role="listbox"
            className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-60 min-w-[160px] overflow-y-auto rounded-xl border border-slate-200/90 bg-white p-1 shadow-[0_12px_32px_rgba(15,23,42,0.12)]"
          >
            {props.options.map((opt) => {
              const isSelected = opt.value === props.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    props.onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition ${
                    size === "sm" ? "text-xs" : "text-[13px]"
                  } ${
                    isSelected
                      ? "bg-gradient-to-r from-teal-50 to-sky-50 font-semibold text-teal-900"
                      : "text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && (
                    <span className="shrink-0 text-xs font-bold text-teal-600">
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
