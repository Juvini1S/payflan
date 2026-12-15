import { BRAND_LOGO_MARK, BRAND_NAME } from "@/lib/brand";

export function PoweredByBadge(props: { className?: string }) {
  return (
    <div
      className={`inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 ${props.className || ""}`}
    >
      <span>Powered by</span>
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-2.5 py-0.5 text-[11px] font-bold tracking-tight text-slate-700 shadow-2xs">
        <img
          src={BRAND_LOGO_MARK}
          alt=""
          width={15}
          height={15}
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 object-contain"
        />
        <span>{BRAND_NAME}</span>
      </span>
    </div>
  );
}
