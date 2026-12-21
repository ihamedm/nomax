import { TablerIcon, type TablerIconName } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { sanitizeSvg } from "@/lib/rich-text";

interface SvgIconProps {
  /** Stored icon: SVG markup, or a legacy emoji. */
  icon?: string | null;
  className?: string;
  /** Shown when the row has no icon yet. */
  fallback?: string;
  /** Tabler icon shown when the row has no icon yet. */
  fallbackIcon?: TablerIconName;
}

/**
 * Renders a category-style icon. Stored markup is sanitized before inlining so
 * a pasted SVG can never bring script into a public page.
 */
export function SvgIcon({ icon, className, fallback, fallbackIcon }: SvgIconProps) {
  const value = (icon ?? "").trim();
  if (!value) {
    if (fallbackIcon) return <TablerIcon name={fallbackIcon} className={className} />;
    if (!fallback) return null;
    return (
      <span className={className} aria-hidden>
        {fallback}
      </span>
    );
  }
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
