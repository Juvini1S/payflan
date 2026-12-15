import { BRAND_LOGO_MARK, BRAND_NAME } from "@/lib/brand";

export function PoweredByBadge(props: { className?: string }) {
  return (
    <div
      className={`inline-flex items-center gap-2 text-xs font-medium text-slate-500 ${props.className || ""}`}
    >
      <span>Powered by</span>
      <span className="inline-flex items-center gap-2 rounded-full border border-slate-200/90 bg-white px-3.5 py-1.5 text-[13px] font-extrabold tracking-tight text-slate-800 shadow-xs">
        <img
          src={BRAND_LOGO_MARK}
          alt=""
          width={22}
          height={22}
          aria-hidden="true"
          className="h-5 w-5 shrink-0 object-contain"
        />
        <span>{BRAND_NAME}</span>
      </span>
    </div>
  );
}
