import { useMemo, useState } from "react";

import { cn } from "@/lib/cn";
import { toFa } from "@/lib/digits";
import { NeshanMap, type MapMarker, type MapViewport } from "@/features/map/NeshanMap";
import { INITIAL_MAP_VIEWPORT } from "@/features/map/city";
import {
  buildClusterIndex,
  clusteredFeatures,
  clusterZoomTarget,
  isClusterFeature,
} from "@/features/map/clustering";
import type { MapPoint } from "@/features/map/types";
import type { Coordinates } from "@/types";
import type { AnalyticsMapData } from "./types";

const COLORS = {
  business: "#0b8a5c",
  quote: "#0284c7",
  urgent: "#e11d48",
} as const;

type Layer = keyof typeof COLORS;

const LAYER_LABELS: Record<Layer, string> = {
  business: "کسب‌وکار",
  quote: "استعلام",
  urgent: "استعلام فوری",
};

export function MapTab({ data }: { data: AnalyticsMapData }) {
  const [fitAll, setFitAll] = useState(false);
  const [visible, setVisible] = useState<Record<Layer, boolean>>({
    business: true,
    quote: true,
    urgent: true,
  });
  // Same viewport-clustered behaviour as the public /search map: clusters
  // below zoom 17, individual dots at street level.
  const [viewport, setViewport] = useState<MapViewport>(INITIAL_MAP_VIEWPORT);
  const [camera, setCamera] = useState<{ center: Coordinates; zoom: number } | null>(null);

  const businessPoints = useMemo<MapPoint[]>(
    () =>
      data.businesses.map((business) => ({
        id: business.id,
        slug: business.slug,
        name: business.name,
        lat: business.lat,
        lng: business.lng,
        address: "",
        rating_avg: 0,
        rating_count: 0,
        is_24h: false,
        is_verified: true,
        category: {
          id: 0,
          slug: "",
          name: business.category_name,
          icon: business.category_icon,
        },
      })),
    [data.businesses],
  );
  const businessIndex = useMemo(() => buildClusterIndex(businessPoints), [businessPoints]);

  const markers = useMemo<MapMarker[]>(() => {
    const businessMarkers: MapMarker[] =
      visible.business && businessIndex
        ? clusteredFeatures(businessIndex, viewport).map((feature) => {
            const [lng, lat] = feature.geometry.coordinates;
            if (isClusterFeature(feature)) {
              const { cluster_id, point_count } = feature.properties;
              return {
                id: `business-cluster-${cluster_id}`,
                lat,
                lng,
                count: point_count,
                expansionZoom: businessIndex.getClusterExpansionZoom(cluster_id),
                title: `${toFa(point_count)} کسب‌وکار`,
                color: COLORS.business,
              };
            }
            const point = feature.properties;
            return {
              id: `business:${point.id}`,
              lat,
              lng,
              title: point.name,
              subtitle: `${point.category?.icon ?? ""} ${point.category?.name ?? ""}`.trim(),
              color: COLORS.business,
              compact: viewport.zoom >= 17,
            };
          })
        : [];
    const quoteMarkers: MapMarker[] = visible.quote
      ? data.quotes.map((quote) => ({
          id: `quote:${quote.id}`,
          lat: quote.lat,
          lng: quote.lng,
          title: quote.title,
          subtitle: `${quote.category_name} · درخواست قیمت`,
          color: COLORS.quote,
          zIndexOffset: 1000,
          offsetX: 13,
          offsetY: -10,
        }))
      : [];
    const urgentMarkers: MapMarker[] = visible.urgent
      ? data.urgent_quotes.map((quote) => ({
          id: `urgent:${quote.id}`,
          lat: quote.lat,
          lng: quote.lng,
          title: `⚡ ${quote.title}`,
          subtitle: `${quote.category_name} · درخواست فوری`,
          color: COLORS.urgent,
          zIndexOffset: 2000,
          offsetX: -13,
          offsetY: -10,
        }))
      : [];
    return [...businessMarkers, ...quoteMarkers, ...urgentMarkers];
  }, [businessIndex, viewport, visible, data.quotes, data.urgent_quotes]);

  const allBounds = useMemo<[[number, number], [number, number]] | null>(() => {
    const points = [
      ...(visible.business ? data.businesses : []),
      ...(visible.quote ? data.quotes : []),
      ...(visible.urgent ? data.urgent_quotes : []),
    ];
    if (points.length === 0) return null;
    let south = 90;
    let north = -90;
    let west = 180;
    let east = -180;
    for (const point of points) {
      south = Math.min(south, point.lat);
      north = Math.max(north, point.lat);
      west = Math.min(west, point.lng);
      east = Math.max(east, point.lng);
    }
    return [
      [south, west],
      [north, east],
    ];
  }, [data, visible]);

  function handleViewportChange(next: MapViewport) {
    setViewport(next);
    // One-shot: after the "show all" fit lands, leave panning to the admin.
    if (fitAll) setFitAll(false);
  }

  function handleClusterClick(marker: MapMarker) {
    setCamera({
      center: { lat: marker.lat, lng: marker.lng },
      zoom: clusterZoomTarget(viewport.zoom, marker.expansionZoom),
    });
  }

  const counts: Record<Layer, number> = {
    business: data.businesses.length,
    quote: data.quotes.length,
    urgent: data.urgent_quotes.length,
  };
  const total = counts.business + counts.quote + counts.urgent;

  return (
    <div className="relative h-[calc(100dvh-13rem)] min-h-[480px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
      <NeshanMap
        center={camera?.center ?? INITIAL_MAP_VIEWPORT.center}
        zoom={camera?.zoom ?? INITIAL_MAP_VIEWPORT.zoom}
        className="h-full w-full rounded-none"
        markers={markers}
        onViewportChange={handleViewportChange}
        onClusterClick={handleClusterClick}
        fitBounds={fitAll ? allBounds : null}
      />

      <div className="absolute right-3 top-3 z-20 w-56 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur">
        <div className="flex items-center justify-between">
          <p className="text-xs font-black text-slate-900">نقشه بازار</p>
          <span className="text-[10px] text-slate-400">{toFa(total)} نقطه</span>
        </div>
        <p className="mt-1 text-[9px] leading-4 text-slate-400">
          کسب‌وکارهای تأییدشده و استعلام‌های فعال. برای پنهان‌کردن هر لایه کلیک کنید.
        </p>
        <div className="mt-2 space-y-1">
          {(Object.keys(COLORS) as Layer[]).map((layer) => (
            <button
              key={layer}
              type="button"
              onClick={() =>
                setVisible((current) => ({ ...current, [layer]: !current[layer] }))
              }
              className={cn(
                "flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[10px] transition-colors",
                visible[layer] ? "bg-slate-50 text-slate-700" : "text-slate-400",
              )}
            >
              <span className="flex items-center gap-1.5">
                <span
                  className={cn("h-2.5 w-2.5 rounded-full", !visible[layer] && "opacity-30")}
                  style={{ backgroundColor: COLORS[layer] }}
                />
                {LAYER_LABELS[layer]}
              </span>
              <span className={cn("font-bold", !visible[layer] && "line-through")}>
                {toFa(counts[layer])}
              </span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setFitAll(true)}
          className="mt-2 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-[10px] text-slate-500 hover:border-brand-300 hover:text-brand-700"
        >
          نمایش همه نقاط روی نقشه
        </button>
      </div>

      {total === 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex justify-center">
          <span className="rounded-full bg-white/95 px-4 py-2 text-[11px] text-slate-500 shadow">
            هنوز نقطه‌ای برای نمایش روی نقشه ثبت نشده است.
          </span>
        </div>
      )}
    </div>
  );
}
