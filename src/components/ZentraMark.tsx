import { useId } from "react";

/**
 * The Zentra mark: a lead (the ring) travels the Z — the pipeline — and arrives as a won customer (the tick).
 */
export function ZentraMark({ size = 32, className }: { size?: number; className?: string }) {
  const g = `zg${useId().replace(/:/g, "")}`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} role="img" aria-label="Zentra">
      <defs>
        <linearGradient id={g} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7C6CFF" />
          <stop offset="1" stopColor="#3B2BC4" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={`url(#${g})`} />
      <path d="M16 19.5H47.5L18 45.5H40" fill="none" stroke="#fff" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="16" cy="19.5" r="5.5" fill="#3B2BC4" stroke="#fff" strokeWidth="3" />
      <circle cx="47" cy="45.5" r="6.5" fill="#7CF5D4" />
      <path d="M44 45.6l2.1 2.1 4-4.2" fill="none" stroke="#1D1A5E" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Mark + wordmark, for the top bar and sign-in pages. */
export function ZentraLogo({ size = 34, className, tone = "ink" }: { size?: number; className?: string; tone?: "ink" | "white" }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className ?? ""}`}>
      <ZentraMark size={size} />
      <span className={`text-[19px] font-bold leading-none tracking-[0.22em] ${tone === "white" ? "text-white" : "text-ink"}`}>ZENTRA</span>
    </span>
  );
}
