import { TablerIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

export function RatingStars({
  rating,
  size = "sm",
  className,
}: {
  rating: number;
  size?: "xs" | "sm" | "md";
  className?: string;
}) {
  const sizeClass = size === "xs" ? "h-3 w-3" : size === "md" ? "h-4 w-4" : "h-3.5 w-3.5";
  return (
    <span
      className={cn("inline-flex items-center gap-0.5 leading-none", className)}
      aria-label={`${rating} از ۵ ستاره`}
    >
      {[1, 2, 3, 4, 5].map((value) => (
        <TablerIcon
          key={value}
          name="star"
          filled={value <= rating}
          className={cn(sizeClass, value <= rating ? "text-amber-500" : "text-slate-300")}
        />
      ))}
    </span>
  );
}
