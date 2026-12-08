import { BRAND_NAME } from "@/lib/brand";

export function BrandLogo(props: {
  size?: "sm" | "md";
  showText?: boolean;
  className?: string;
}) {
  const size = props.size ?? "md";
  const showText = props.showText ?? true;
  const boxClass = size === "sm" ? "h-7 w-7 rounded-lg" : "h-8 w-8 rounded-xl";
  const svgClass = size === "sm" ? "h-4 w-4" : "h-4.5 w-4.5";

  return (
    <span
      className={`inline-flex items-center gap-2.5 ${props.className ?? ""}`}
    >
      <span
        className={`brand-mark flex shrink-0 items-center justify-center shadow-xs ${boxClass}`}
        style={{ backgroundColor: "#111114" }}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className={svgClass}
          aria-hidden="true"
        >
          <path
            d="M12 2.5L20.5 12L12 21.5L3.5 12L12 2.5Z"
            fill="#10b981"
            fillOpacity="0.22"
            stroke="#10b981"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path
            d="M12 7.2L16.3 12L12 16.8L7.7 12L12 7.2Z"
            fill="#34d399"
          />
        </svg>
      </span>
      {showText && (
        <span className="text-[15px] font-bold tracking-tight text-zinc-950">
          {BRAND_NAME}
        </span>
      )}
    </span>
  );
}
