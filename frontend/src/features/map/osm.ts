import L from "leaflet";
import "leaflet/dist/leaflet.css";

/**
 * OpenStreetMap tiles rendered by the bundled Leaflet library.
 * Kept next to the Neshan loader so VITE_MAP_PROVIDER can switch providers.
 */
export const OSM_TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

export type MapProvider = "osm" | "neshan";

export function getMapProvider(): MapProvider {
  return (import.meta.env.VITE_MAP_PROVIDER ?? "osm").trim() === "neshan" ? "neshan" : "osm";
}

function loadOsmSdk(): Promise<Record<string, any>> {
  // Leaflet is bundled, so there is no script to fetch.
  return Promise.resolve(L as unknown as Record<string, any>);
}

export { loadOsmSdk };
