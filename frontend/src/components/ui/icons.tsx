import type { ReactNode } from "react";

import { cn } from "@/lib/cn";

import TABLER_PATHS from "./tabler-icons.json";

export type TablerIconName = keyof typeof TABLER_PATHS;

const TABLER_WRAPPER =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"' +
  ' stroke-linecap="round" stroke-linejoin="round">';

/** Full SVG markup for a Tabler icon, for stored/legacy string icon fields. */
export function tablerIconSvg(name: TablerIconName): string {
  return `${TABLER_WRAPPER}${TABLER_PATHS[name]}</svg>`;
}

/** Shared line-icon set (Tabler paths) used across the app. */
export function TablerIcon({
  name,
  className,
  filled,
}: {
  name: TablerIconName;
  className?: string;
  /** Fill the outline, for active stars/hearts/bookmarks. */
  filled?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("h-5 w-5 shrink-0", filled && "[&_path]:fill-current", className)}
      aria-hidden
      dangerouslySetInnerHTML={{ __html: TABLER_PATHS[name] }}
    />
  );
}

/** Base for one-off icons that are not part of the shared set yet. */
export function Icon({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("h-5 w-5", className)}
      aria-hidden
    >
      {children}
    </svg>
  );
}

export function SearchIcon({ className }: { className?: string }) {
  return <TablerIcon name="search" className={className} />;
}

export function FilterIcon({ className }: { className?: string }) {
  return <TablerIcon name="filter" className={className} />;
}

export function LocationIcon({ className }: { className?: string }) {
  return <TablerIcon name="map-pin" className={className} />;
}

export function SunIcon({ className }: { className?: string }) {
  return <TablerIcon name="sun" className={className} />;
}

export function MoonIcon({ className }: { className?: string }) {
  return <TablerIcon name="moon" className={className} />;
}
