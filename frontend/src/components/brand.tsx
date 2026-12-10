import Image from "next/image";

import { BRAND_MARK_GLYPHS, BRAND_MARK_TILE } from "@/lib/brand-mark";
import { cn } from "@/lib/utils";

/**
 * Proficio brand components.
 *
 * Artwork source: the official Proficio identity (blue / navy squircle with
 * the white ribbon "P"). The vector mark is traced from that artwork; the
 * lockups are transparent PNGs generated from the supplied logo files.
 *
 * - `BrandMark`  — inline SVG mark (crisp at any size, optional motion)
 * - `BrandImage` — full colour lockup (icon + wordmark)
 * - `Brand`      — convenience wrapper used by the header/footer/sidebar
 */

const MARK_TILE = {
  blue: "#103FFD",
  navy: "#081738",
} as const;

export function BrandMark({
  className,
  animated = false,
  tone = "blue",
}: {
  className?: string;
  /** Gently floats the ribbon glyph (hero / intro surfaces). */
  animated?: boolean;
  tone?: keyof typeof MARK_TILE;
}) {
  return (
    <svg
      viewBox="0 0 64 64"
      role="img"
      aria-label="Proficio"
      focusable="false"
      className={cn("pf-mark shrink-0", animated && "pf-mark-animated", className)}
      xmlns="http://www.w3.org/2000/svg"
    >
      <path fill={MARK_TILE[tone]} d={BRAND_MARK_TILE} />
      <g className="pf-mark-glyph">
        {BRAND_MARK_GLYPHS.map((d) => (
          <path key={d.slice(0, 24)} fill="#ffffff" d={d} />
        ))}
      </g>
    </svg>
  );
}

const SIZE = {
  sm: { mark: "size-8", logo: "h-8", text: "text-base" },
  md: { mark: "size-9", logo: "h-9", text: "text-lg" },
  lg: { mark: "size-12", logo: "h-12", text: "text-2xl" },
} as const;

const LOCKUPS = {
  compact: {
    dark: { src: "/brand/proficio-logo-compact-dark.png", width: 572, height: 180 },
    light: { src: "/brand/proficio-logo-compact-light.png", width: 572, height: 180 },
  },
  full: {
    dark: { src: "/brand/proficio-logo-full-dark.png", width: 1121, height: 296 },
    light: { src: "/brand/proficio-logo-full-light.png", width: 1121, height: 296 },
  },
} as const;

/**
 * Transparent Proficio lockup. `tone="dark"` means "made for dark surfaces"
 * (white wordmark + blue icon); `tone="light"` keeps the navy wordmark.
 */
export function BrandImage({
  className,
  priority = false,
  tone = "light",
  full = false,
}: {
  className?: string;
  priority?: boolean;
  tone?: "dark" | "light";
  full?: boolean;
}) {
  const art = LOCKUPS[full ? "full" : "compact"][tone];
  return (
    <Image
      src={art.src}
      alt="Proficio"
      width={art.width}
      height={art.height}
      priority={priority}
      className={cn("w-auto object-contain", className)}
    />
  );
}

/**
 * Proficio brand lockup. `showText={false}` renders only the icon.
 * `variant="mark"` uses the inline vector mark (sidebar / compact chrome)
 * while `variant="image"` uses the supplied official lockup.
 */
export function Brand({
  className,
  size = "md",
  showText = true,
  animated = false,
  variant = "image",
  tone = "light",
}: {
  className?: string;
  size?: keyof typeof SIZE;
  showText?: boolean;
  animated?: boolean;
  variant?: "image" | "mark";
  tone?: "dark" | "light";
}) {
  const s = SIZE[size];

  if (!showText) {
    if (variant === "mark") {
      return <BrandMark className={cn(s.mark, className)} animated={animated} tone={tone === "light" ? "navy" : "blue"} />;
    }
    return (
      <span className={cn("inline-flex shrink-0 items-center", className)} role="img" aria-label="Proficio">
        <Image
          src="/brand/proficio-icon-blue.png"
          alt=""
          width={1024}
          height={1024}
          priority
          className={cn(s.mark, "object-contain")}
        />
      </span>
    );
  }

  if (variant === "mark") {
    return (
      <span className={cn("inline-flex items-center gap-2.5", className)}>
        <BrandMark className={s.mark} animated={animated} tone={tone === "light" ? "navy" : "blue"} />
        <span className={cn("font-extrabold leading-none tracking-tight text-fg", s.text)}>
          Proficio
        </span>
      </span>
    );
  }

  return (
    <span className={cn("inline-flex items-center", className)}>
      <BrandImage priority full={size === "lg"} tone={tone} className={s.logo} />
    </span>
  );
}
