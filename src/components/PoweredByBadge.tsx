import { BRAND_NAME } from "@/lib/brand";

export function PoweredByBadge(props: { className?: string }) {
  return (
    <div
      className={`inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 ${props.className || ""}`}
    >
      <span>Powered by</span>
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-2.5 py-0.5 text-[11px] font-bold tracking-tight text-slate-700 shadow-2xs">
        <span className="brand-mark inline-flex h-4 w-4 items-center justify-center rounded-md bg-zinc-900 text-emerald-400">
          <svg
            width="10"
            height="10"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 2L3 7l9 5 9-5-9-5z" />
            <path d="M3 17l9 5 9-5" />
            <path d="M3 12l9 5 9-5" />
          </svg>
        </span>
        <span>{BRAND_NAME}</span>
      </span>
    </div>
  );
}
