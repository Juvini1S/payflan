"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import type { AppLocale } from "@/lib/i18n";

export type CardFinish = "payflan" | "emerald" | "gold" | "obsidian";

export interface LicensePassCard3DProps {
  storeName: string;
  storeSlug?: string | null;
  storeLogoUrl?: string | null;
  storePrimaryColor?: string | null;
  productName: string;
  holderName: string;
  orderNumber?: string | null;
  licenseKey: string;
  issuedAt?: string | null;
  verifyUrl: string;
  locale?: AppLocale;
  compact?: boolean;
}

function resolveDefaultFinish(
  storeSlug?: string | null,
  storeName?: string | null,
  primaryColor?: string | null,
): CardFinish {
  const s = `${storeSlug || ""} ${storeName || ""}`.toLowerCase();
  if (s.includes("quetzal")) return "emerald";
  if (s.includes("payflan")) return "payflan";

  // Infer from hex primaryColor hue if provided
  const hex = (primaryColor || "").trim().replace(/^#/, "");
  if (/^[0-9a-f]{6}$/i.test(hex)) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    // Emerald / green-dominant -> emerald
    if (g > r + 20 && g >= b) return "emerald";
    // Warm amber / caramel / gold -> payflan
    if (r > 180 && g > 110 && b < 110) return "payflan";
  }

  return "obsidian";
}

function buildWavePath(
  cx: number,
  cy: number,
  baseR: number,
  amp: number,
  lobes: number,
  phase: number,
): string {
  const steps = 180;
  let d = "";
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const r = baseR + amp * Math.sin(lobes * t + phase);
    const x = cx + r * Math.cos(t);
    const y = cy + r * Math.sin(t);
    d += `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
  }
  return `${d}Z`;
}

function buildDeterministicBars(seed: string): number[] {
  const widths: number[] = [];
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  for (let i = 0; i < 26; i++) {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    widths.push((Math.abs(hash) % 3) + 1);
  }
  return widths;
}

const FINISH_STYLES: Record<
  CardFinish,
  {
    bg: string;
    text: string;
    muted: string;
    border: string;
    badgeBg: string;
    badgeBorder: string;
    barcodeFill: string;
    gradStops: [string, string, string, string, string];
    dotBg: string;
    labelEs: string;
    labelEn: string;
  }
> = {
  payflan: {
    // PayFlan signature: warm caramel flan gold with deep espresso contrast & emerald-iridescent ring
    bg: "linear-gradient(140deg, #f3c97a 0%, #c8892c 36%, #7c4a12 72%, #23160a 100%)",
    text: "#fffbeb",
    muted: "rgba(255, 251, 235, 0.72)",
    border: "rgba(253, 224, 155, 0.48)",
    badgeBg: "rgba(20, 12, 4, 0.36)",
    badgeBorder: "rgba(253, 224, 155, 0.42)",
    barcodeFill: "#fef3c7",
    gradStops: ["#34d399", "#fbbf24", "#fb923c", "#10b981", "#fef08a"],
    dotBg: "linear-gradient(135deg, #f59e0b 0%, #92400e 55%, #10b981 100%)",
    labelEs: "PayFlan Caramelo",
    labelEn: "PayFlan Caramel",
  },
  emerald: {
    // QuetzalMail signature: deep emerald jade metallic
    bg: "linear-gradient(145deg, #0d5c46 0%, #06382b 48%, #031f18 100%)",
    text: "#ecfdf5",
    muted: "rgba(167, 243, 208, 0.68)",
    border: "rgba(52, 211, 153, 0.42)",
    badgeBg: "rgba(16, 185, 129, 0.18)",
    badgeBorder: "rgba(52, 211, 153, 0.42)",
    barcodeFill: "#d1fae5",
    gradStops: ["#34d399", "#2dd4bf", "#a7f3d0", "#38bdf8", "#10b981"],
    dotBg: "radial-gradient(circle at 30% 30%, #34d399, #064e3b)",
    labelEs: "Jade Esmeralda",
    labelEn: "Emerald Jade",
  },
  gold: {
    bg: "linear-gradient(135deg, #dfbe7e 0%, #a87f3d 42%, #e6c687 74%, #876026 100%)",
    text: "#1e1507",
    muted: "rgba(30, 21, 7, 0.64)",
    border: "rgba(255, 244, 214, 0.55)",
    badgeBg: "rgba(30, 21, 7, 0.12)",
    badgeBorder: "rgba(30, 21, 7, 0.24)",
    barcodeFill: "#1e1507",
    gradStops: ["#f472b6", "#fbbf24", "#34d399", "#38bdf8", "#c084fc"],
    dotBg: "radial-gradient(circle at 30% 30%, #f3d79e, #9c7234)",
    labelEs: "Dorado Metálico",
    labelEn: "Gold Foil",
  },
  obsidian: {
    bg: "linear-gradient(145deg, #27272c 0%, #151519 52%, #1e1e24 100%)",
    text: "#f4f4f5",
    muted: "rgba(244, 244, 245, 0.54)",
    border: "rgba(255, 255, 255, 0.16)",
    badgeBg: "rgba(255, 255, 255, 0.08)",
    badgeBorder: "rgba(255, 255, 255, 0.18)",
    barcodeFill: "#e4e4e7",
    gradStops: ["#f472b6", "#fbbf24", "#34d399", "#38bdf8", "#c084fc"],
    dotBg: "radial-gradient(circle at 30% 30%, #52525b, #141418)",
    labelEs: "Obsidiana Mate",
    labelEn: "Obsidian Matte",
  },
};

const TICKET_MASK = [
  "radial-gradient(circle 12px at 50% 0%, transparent 11.5px, #000 12.2px)",
  "radial-gradient(circle 12px at 50% 100%, transparent 11.5px, #000 12.2px)",
  "radial-gradient(circle 11px at 0% 50%, transparent 10.5px, #000 11.2px)",
  "radial-gradient(circle 11px at 100% 50%, transparent 10.5px, #000 11.2px)",
].join(", ");

export function LicensePassCard3D(props: LicensePassCard3DProps) {
  const isEs = (props.locale ?? "en") === "es";
  const defaultFinish = useMemo(
    () =>
      resolveDefaultFinish(
        props.storeSlug,
        props.storeName,
        props.storePrimaryColor,
      ),
    [props.storeSlug, props.storeName, props.storePrimaryColor],
  );

  const [finish, setFinish] = useState<CardFinish>(defaultFinish);
  const [flipped, setFlipped] = useState(false);
  const [copied, setCopied] = useState(false);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const flippedRef = useRef(false);
  flippedRef.current = flipped;

  // Deterministic holographic wave paths
  const waves = useMemo(
    () => [
      { d: buildWavePath(100, 100, 62, 13, 8, 0.0), sw: 1.4, op: 0.92 },
      { d: buildWavePath(100, 100, 62, 11, 8, 0.35), sw: 1.2, op: 0.72 },
      { d: buildWavePath(100, 100, 62, 9, 8, 0.7), sw: 1.0, op: 0.56 },
      { d: buildWavePath(100, 100, 62, 7, 8, 1.05), sw: 0.9, op: 0.42 },
      { d: buildWavePath(100, 100, 62, 5, 8, 1.4), sw: 0.8, op: 0.3 },
    ],
    [],
  );

  // Real scannable QR matrix
  const qrData = useMemo(() => {
    try {
      const qr = QRCode.create(props.verifyUrl || props.licenseKey, {
        errorCorrectionLevel: "M",
      });
      const size = qr.modules.size;
      const cells: Array<{ x: number; y: number }> = [];
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (qr.modules.get(x, y)) {
            cells.push({ x, y });
          }
        }
      }
      return { size, cells };
    } catch {
      return { size: 21, cells: [] };
    }
  }, [props.verifyUrl, props.licenseKey]);

  const bars = useMemo(
    () => buildDeterministicBars(props.orderNumber || props.licenseKey),
    [props.orderNumber, props.licenseKey],
  );

  // Smooth 60fps 3D drag + gentle idle float animation
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;

    let rafId = 0;
    let rotX = 5;
    let rotY = -12;
    let targetRotX = 5;
    let targetRotY = -12;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let idleTime = 0;

    const tick = () => {
      if (!dragging) {
        idleTime += 0.018;
        const baseY = flippedRef.current ? 180 : 0;
        const autoX = Math.sin(idleTime * 0.85) * 4.5;
        const autoY = baseY + Math.cos(idleTime * 0.65) * 9;
        rotX += (autoX - rotX) * 0.07;
        rotY += (autoY - rotY) * 0.07;
      } else {
        rotX += (targetRotX - rotX) * 0.25;
        rotY += (targetRotY - rotY) * 0.25;
      }

      el.style.transform = `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
      const glareX = 50 + Math.sin((rotY * Math.PI) / 180) * 36;
      const glareY = 44 - Math.sin((rotX * Math.PI) / 180) * 34;
      const hue = (rotY * 1.3 + rotX * 1.1) % 360;
      el.style.setProperty("--glare-x", `${glareX.toFixed(1)}%`);
      el.style.setProperty("--glare-y", `${glareY.toFixed(1)}%`);
      el.style.setProperty("--holo-hue", `${hue.toFixed(0)}deg`);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      targetRotX = rotX;
      targetRotY = rotY;
      el.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      targetRotY += dx * 0.65;
      targetRotX = Math.max(-32, Math.min(32, targetRotX - dy * 0.45));
    };
    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      const norm = ((rotY % 360) + 360) % 360;
      setFlipped(norm > 90 && norm < 270);
    };

    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);

    return () => {
      cancelAnimationFrame(rafId);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
    };
  }, []);

  const theme = FINISH_STYLES[finish];
  const issueDateObj = props.issuedAt ? new Date(props.issuedAt) : new Date();
  const shortDate = Number.isNaN(issueDateObj.getTime())
    ? "2026"
    : `${String(issueDateObj.getDate()).padStart(2, "0")}.${String(issueDateObj.getMonth() + 1).padStart(2, "0")}.${String(issueDateObj.getFullYear()).slice(-2)}`;
  const monthYear = Number.isNaN(issueDateObj.getTime())
    ? "2026"
    : issueDateObj
        .toLocaleDateString(isEs ? "es-ES" : "en-US", {
          month: "short",
          year: "numeric",
        })
        .toUpperCase();
  const fullMonth = Number.isNaN(issueDateObj.getTime())
    ? ""
    : issueDateObj
        .toLocaleDateString(isEs ? "es-ES" : "en-US", { month: "long" })
        .toUpperCase();
  const fullYear = Number.isNaN(issueDateObj.getTime())
    ? "2026"
    : String(issueDateObj.getFullYear());

  const shortKey =
    props.licenseKey.length > 22
      ? `${props.licenseKey.slice(0, 12)}…${props.licenseKey.slice(-6)}`
      : props.licenseKey;
  const holderDisplay = props.holderName.trim() || "Member";
  const holderInitial = holderDisplay.replace(/^@/, "").charAt(0).toUpperCase() || "P";
  const storeInitials = props.storeName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("") || "PF";

  const isPayFlanBrand = `${props.storeSlug || ""} ${props.storeName}`
    .toLowerCase()
    .includes("payflan");

  const gradId = `holo-${finish}-${(props.orderNumber || "pass").replace(/[^a-z0-9]/gi, "")}`;

  async function handleCopyKey() {
    try {
      await navigator.clipboard.writeText(props.licenseKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  }

  const cardWidth = props.compact ? 228 : 254;
  const cardHeight = props.compact ? 320 : 356;

  return (
    <div className="flex flex-col items-center gap-3.5 py-2">
      {/* Top interactive hint + action buttons */}
      <div className="flex w-full flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-slate-500">
          {isEs
            ? "Arrastra para rotar en 3D · Gira para ver el QR"
            : "Drag to tilt in 3D · Flip for scannable QR"}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            {isEs ? "↻ Girar 180°" : "↻ Flip 180°"}
          </button>
          <button
            type="button"
            onClick={() => void handleCopyKey()}
            className="btn-primary rounded-lg px-2.5 py-1 text-xs font-semibold text-white transition"
          >
            {copied
              ? isEs
                ? "✓ Copiada"
                : "✓ Copied"
              : isEs
                ? "Copiar llave"
                : "Copy key"}
          </button>
        </div>
      </div>

      {/* 3D Perspective Stage */}
      <div
        className="flex items-center justify-center py-2 select-none"
        style={{ perspective: "1100px", touchAction: "none" }}
      >
        <div
          ref={cardRef}
          className="relative cursor-grab active:cursor-grabbing"
          style={{
            width: `${cardWidth}px`,
            height: `${cardHeight}px`,
            transformStyle: "preserve-3d",
            willChange: "transform",
          }}
        >
          {/* FRONT FACE */}
          <div
            className="absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[20px] p-5"
            style={{
              background: theme.bg,
              color: theme.text,
              border: `1px solid ${theme.border}`,
              backfaceVisibility: "hidden",
              WebkitBackfaceVisibility: "hidden",
              WebkitMaskImage: TICKET_MASK,
              WebkitMaskComposite: "source-in",
              maskImage: TICKET_MASK,
              maskComposite: "intersect",
              boxShadow: "0 24px 48px -18px rgba(0, 0, 0, 0.55)",
            }}
          >
            {/* Metallic Grain */}
            <div
              className="pointer-events-none absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  "radial-gradient(rgba(255,255,255,0.45) 0.7px, transparent 0.7px), radial-gradient(rgba(255,255,255,0.22) 0.5px, transparent 0.5px)",
                backgroundSize: "26px 26px, 17px 17px",
                backgroundPosition: "0 0, 9px 11px",
              }}
            />
            {/* Dynamic Specular Sheen */}
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle 195px at var(--glare-x, 50%) var(--glare-y, 35%), rgba(255,255,255,0.28), rgba(255,255,255,0.05) 45%, transparent 75%)",
                mixBlendMode: "overlay",
              }}
            />

            {/* Header */}
            <div className="relative z-10 flex items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-widest">
              <span className="truncate font-bold">{props.storeName}</span>
              <span style={{ color: theme.muted }}>{shortDate}</span>
            </div>

            {/* Holographic Center Ring + Brand Emblem */}
            <div className="relative z-10 my-auto flex flex-col items-center justify-center">
              <div className="relative flex h-44 w-44 items-center justify-center">
                <svg
                  className="absolute inset-0 h-full w-full"
                  viewBox="0 0 200 200"
                  aria-hidden="true"
                  style={{
                    filter: "hue-rotate(var(--holo-hue, 0deg)) saturate(1.25)",
                  }}
                >
                  <defs>
                    <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor={theme.gradStops[0]} />
                      <stop offset="25%" stopColor={theme.gradStops[1]} />
                      <stop offset="50%" stopColor={theme.gradStops[2]} />
                      <stop offset="75%" stopColor={theme.gradStops[3]} />
                      <stop offset="100%" stopColor={theme.gradStops[4]} />
                    </linearGradient>
                  </defs>
                  <g fill="none" stroke={`url(#${gradId})`} strokeLinecap="round">
                    {waves.map((w, i) => (
                      <path key={i} d={w.d} strokeWidth={w.sw} opacity={w.op} />
                    ))}
                  </g>
                </svg>

                <div
                  className="relative z-10 flex h-[84px] w-[84px] items-center justify-center overflow-hidden rounded-full border p-1.5 backdrop-blur-xs"
                  style={{
                    background: theme.badgeBg,
                    borderColor: theme.badgeBorder,
                  }}
                >
                  {props.storeLogoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={props.storeLogoUrl}
                      alt={props.storeName}
                      className="h-16 w-16 rounded-full object-contain"
                    />
                  ) : isPayFlanBrand ? (
                    <span className="text-4xl leading-none" aria-hidden="true">
                      🍮
                    </span>
                  ) : (
                    <span className="font-mono text-2xl font-extrabold tracking-tight">
                      {storeInitials}
                    </span>
                  )}
                </div>
              </div>
              <p className="mt-1 max-w-full truncate font-mono text-[11px] font-bold uppercase tracking-[0.2em]">
                {props.productName}
              </p>
            </div>

            {/* Bottom Metadata + Barcode */}
            <div className="relative z-10 flex items-end justify-between gap-2">
              <div className="min-w-0">
                <p
                  className="font-mono text-[9px] uppercase tracking-widest"
                  style={{ color: theme.muted }}
                >
                  {isEs ? "EMITIDA A" : "ISSUED TO"}
                </p>
                <p className="truncate text-xs font-bold tracking-tight">
                  {holderDisplay}
                </p>
              </div>
              <div className="flex shrink-0 flex-col items-end">
                <svg width="82" height="20" viewBox="0 0 82 20" aria-hidden="true">
                  {(() => {
                    let x = 1;
                    return bars.map((w, idx) => {
                      const draw = idx % 2 === 0 && x + w * 1.6 <= 81;
                      const currX = x;
                      x += w * 1.8;
                      return draw ? (
                        <rect
                          key={idx}
                          x={currX}
                          y={0}
                          width={w * 1.5}
                          height={20}
                          fill={theme.barcodeFill}
                        />
                      ) : null;
                    });
                  })()}
                </svg>
                <span
                  className="mt-0.5 font-mono text-[9px] tracking-wider"
                  style={{ color: theme.muted }}
                >
                  {props.orderNumber ? `N.° ${props.orderNumber.slice(-8)}` : "VERIFIED"}
                </span>
              </div>
            </div>
          </div>

          {/* BACK FACE */}
          <div
            className="absolute inset-0 flex flex-col justify-between overflow-hidden rounded-[20px] p-5"
            style={{
              background: theme.bg,
              color: theme.text,
              border: `1px solid ${theme.border}`,
              transform: "rotateY(180deg)",
              backfaceVisibility: "hidden",
              WebkitBackfaceVisibility: "hidden",
              WebkitMaskImage: TICKET_MASK,
              WebkitMaskComposite: "source-in",
              maskImage: TICKET_MASK,
              maskComposite: "intersect",
              boxShadow: "0 24px 48px -18px rgba(0, 0, 0, 0.55)",
            }}
          >
            <div
              className="pointer-events-none absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  "radial-gradient(rgba(255,255,255,0.45) 0.7px, transparent 0.7px), radial-gradient(rgba(255,255,255,0.22) 0.5px, transparent 0.5px)",
                backgroundSize: "26px 26px, 17px 17px",
                backgroundPosition: "0 0, 9px 11px",
              }}
            />
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle 195px at var(--glare-x, 50%) var(--glare-y, 35%), rgba(255,255,255,0.28), rgba(255,255,255,0.05) 45%, transparent 75%)",
                mixBlendMode: "overlay",
              }}
            />

            {/* Top Info */}
            <div className="relative z-10 flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-2">
                <div>
                  <p
                    className="font-mono text-[9px] uppercase tracking-widest"
                    style={{ color: theme.muted }}
                  >
                    {isEs ? "DESDE" : "SINCE"}
                  </p>
                  <p className="font-mono text-xs font-bold tracking-wider">
                    {monthYear}
                  </p>
                </div>
                <div>
                  <p
                    className="font-mono text-[9px] uppercase tracking-widest"
                    style={{ color: theme.muted }}
                  >
                    {isEs ? "PLAN / LICENCIA" : "PLAN / LICENSE"}
                  </p>
                  <p className="truncate font-mono text-xs font-extrabold uppercase tracking-wider">
                    {props.productName}
                  </p>
                </div>
                <div>
                  <p
                    className="font-mono text-[9px] uppercase tracking-widest"
                    style={{ color: theme.muted }}
                  >
                    {isEs ? "TITULAR" : "HOLDER"}
                  </p>
                  <p className="truncate text-xs font-semibold">{holderDisplay}</p>
                </div>
              </div>
              <span className="shrink-0 font-mono text-sm font-extrabold tracking-tight">
                {storeInitials}
              </span>
            </div>

            {/* Real Scannable QR Code + Verification */}
            <div className="relative z-10 my-2 flex items-center gap-3">
              <div
                className="shrink-0 rounded-lg p-1.5 shadow-sm"
                style={{ backgroundColor: "#ffffff" }}
              >
                <svg
                  width="80"
                  height="80"
                  viewBox={`0 0 ${qrData.size} ${qrData.size}`}
                  aria-label={
                    isEs ? "Código QR de verificación" : "Verification QR code"
                  }
                >
                  <rect
                    x={0}
                    y={0}
                    width={qrData.size}
                    height={qrData.size}
                    fill="#ffffff"
                  />
                  {qrData.cells.map((c, idx) => (
                    <rect
                      key={idx}
                      x={c.x}
                      y={c.y}
                      width={1}
                      height={1}
                      fill="#09090b"
                    />
                  ))}
                </svg>
              </div>
              <div className="min-w-0">
                <p className="truncate font-mono text-xs font-bold uppercase tracking-wider">
                  {props.storeName}
                </p>
                <p
                  className="text-[11px] leading-4"
                  style={{ color: theme.muted }}
                >
                  {isEs ? "Licencia verificada" : "Verified license"}
                </p>
                <p className="mt-1.5 truncate font-mono text-[10px] opacity-85">
                  {shortKey}
                </p>
              </div>
            </div>

            {/* Bottom Footer */}
            <div
              className="relative z-10 flex items-center justify-between border-t pt-2.5"
              style={{ borderColor: theme.badgeBorder }}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold"
                  style={{
                    background: theme.badgeBg,
                    borderColor: theme.badgeBorder,
                  }}
                >
                  {holderInitial}
                </span>
                <span className="truncate text-xs font-semibold">
                  {holderDisplay}
                </span>
              </div>
              <div className="shrink-0 text-right font-mono leading-tight">
                <p
                  className="text-[9px] uppercase"
                  style={{ color: theme.muted }}
                >
                  {fullMonth}
                </p>
                <p className="text-xs font-bold">{fullYear}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Material Finish Switcher Dots */}
      <div className="flex items-center gap-3">
        {(["payflan", "emerald", "gold", "obsidian"] as const).map((key) => {
          const item = FINISH_STYLES[key];
          const active = finish === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setFinish(key)}
              title={isEs ? item.labelEs : item.labelEn}
              aria-label={isEs ? item.labelEs : item.labelEn}
              aria-pressed={active}
              className={`h-6 w-6 rounded-full transition ${
                active
                  ? "scale-110 ring-2 ring-emerald-500 ring-offset-2 ring-offset-white dark:ring-offset-zinc-900"
                  : "opacity-80 hover:scale-105 hover:opacity-100"
              }`}
              style={{ background: item.dotBg }}
            />
          );
        })}
      </div>
    </div>
  );
}
