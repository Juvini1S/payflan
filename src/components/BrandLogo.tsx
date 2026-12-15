import { BRAND_LOGO_MARK, BRAND_NAME } from "@/lib/brand";

export function BrandLogo(props: {
  size?: "sm" | "md";
  showText?: boolean;
  className?: string;
}) {
  const size = props.size ?? "md";
  const showText = props.showText ?? true;
  const imgClass = size === "sm" ? "h-7 w-7" : "h-8 w-8";
  const textClass =
    size === "sm"
      ? "text-[16px] font-extrabold tracking-tight text-zinc-950"
      : "text-[18px] font-extrabold tracking-tight text-zinc-950";

  return (
    <span
      className={`inline-flex items-center gap-2 ${props.className ?? ""}`}
    >
      <img
        src={BRAND_LOGO_MARK}
        alt={BRAND_NAME}
        width={size === "sm" ? 28 : 32}
        height={size === "sm" ? 28 : 32}
        className={`shrink-0 object-contain drop-shadow-[0_1px_1px_rgba(0,0,0,0.08)] ${imgClass}`}
      />
      {showText && <span className={textClass}>{BRAND_NAME}</span>}
    </span>
  );
}
