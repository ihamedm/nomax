import { cn } from "@/lib/cn";
import { sanitizeSvg } from "@/lib/rich-text";

interface SvgIconProps {
  /** Stored icon: SVG markup, or a legacy emoji. */
  icon?: string | null;
  className?: string;
  /** Shown when the row has no icon yet. */
  fallback?: string;
}

/**
 * Renders a category-style icon. Stored markup is sanitized before inlining so
 * a pasted SVG can never bring script into a public page.
 */
export function SvgIcon({ icon, className, fallback }: SvgIconProps) {
  const value = (icon ?? "").trim() || fallback;
  if (!value) return null;
  if (!value.startsWith("<")) {
    return (
      <span className={className} aria-hidden>
        {value}
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex h-5 w-5 shrink-0 items-center justify-center [&>svg]:h-full [&>svg]:w-full",
        className,
      )}
      dangerouslySetInnerHTML={{ __html: sanitizeSvg(value) }}
    />
  );
}
