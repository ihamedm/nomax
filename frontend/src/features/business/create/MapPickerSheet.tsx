import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button, Spinner } from "@/components/ui/button";
import { SearchIcon, TablerIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { fa, normalizeAddress } from "@/lib/format";
import { geolocationNeedsPrompt } from "@/lib/geolocation";
import { useUi } from "@/stores/ui";
import { NeshanMap, type MapMarker } from "@/features/map/NeshanMap";
import { getMapProvider } from "@/features/map/osm";
import type { BusinessListItem, Coordinates } from "@/types";

import { BEHBAHAN_CENTER } from "./types";

const ACCENT = "#12b886";

interface GeocodeResult {
  display_name: string;
  lat: number;
  lng: number;
  type?: string | null;
}

interface MapPickerSheetProps {
  open: boolean;
  address: string;
  value: Coordinates | null;
  onClose: () => void;
  onConfirm: (address: string, geo: Coordinates) => void;
  /** Copy is overridable so the same picker can be used for quote requests. */
  title?: string;
  locationLabel?: string;
  /**
   * Admin-only: show approved businesses within 100 m of the pin so the
   * admin can place a shop among its neighbours.
   */
  showNearbyToggle?: boolean;
  /** The business being edited should not appear among its own neighbours. */
  excludeBusinessId?: string;
}

function shortAddress(value: string): string {
  const first = value.split(",")[0]?.trim();
  return first || value;
}

function CloseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      className="h-5 w-5"
      aria-hidden
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

function PinFilled({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M12 2a7.5 7.5 0 0 0-7.5 7.5c0 5.4 6.4 11.7 6.7 12a1.1 1.1 0 0 0 1.6 0c.3-.3 6.7-6.6 6.7-12A7.5 7.5 0 0 0 12 2Zm0 10.2a2.7 2.7 0 1 1 0-5.4 2.7 2.7 0 0 1 0 5.4Z" />
    </svg>
  );
}

function LocateIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      className={className}
      aria-hidden
    >
      <circle cx="12" cy="12" r="6.5" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
      <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function MapPickerSheet({
  open,
  address,
  value,
  onClose,
  onConfirm,
  title = "موقعیت کسب‌وکار",
  locationLabel = "موقعیت کسب‌وکار",
  showNearbyToggle = false,
  excludeBusinessId,
}: MapPickerSheetProps) {
  const toast = useToast();
  const [query, setQuery] = useState(address);
  const [nearLabel, setNearLabel] = useState(locationLabel);
  const [resolvedAddress, setResolvedAddress] = useState("");
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [marker, setMarker] = useState<Coordinates | null>(value);
  const [center, setCenter] = useState<Coordinates>(value ?? BEHBAHAN_CENTER);
  const [zoom, setZoom] = useState(value ? 16 : 15);
  const [searching, setSearching] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showNearby, setShowNearby] = useState(false);
  const [nearby, setNearby] = useState<BusinessListItem[]>([]);
  const [nearbyLoading, setNearbyLoading] = useState(false);
  const [nearbyFailed, setNearbyFailed] = useState(false);
  const nearbySeq = useRef(0);
  const lastSearched = useRef("");
  const searchSeq = useRef(0);
  // A pin moved inside the map should replace the address text with the
  // reverse-geocoded one; address text typed for search must not be replaced.
  const pickedRef = useRef(false);
  const gpsLocation = useUi((state) => state.location);
  const locationSource = useUi((state) => state.locationSource);
  const openLocationPrompt = useUi((state) => state.openLocationPrompt);
  const initialGps = useRef(gpsLocation);

  // The permission sheet stores the granted position globally; mirror it here
  // so "my location" inside the picker moves the marker.
  useEffect(() => {
    if (locationSource !== "gps" || gpsLocation === initialGps.current) return;
    initialGps.current = gpsLocation;
    pickedRef.current = true;
    setMarker(gpsLocation);
    setCenter(gpsLocation);
    setZoom(16);
  }, [gpsLocation, locationSource]);

  const search = useCallback(async (term: string) => {
    const text = normalizeAddress(term);
    if (text.length < 3) {
      setError("برای جستجو حداقل ۳ نویسه از آدرس را وارد کنید.");
      return;
    }
    // Only the newest request may move the map while the owner keeps typing.
    const request = ++searchSeq.current;
    lastSearched.current = text;
    setSearching(true);
    setError(null);
    try {
      const data = await api<{ items: GeocodeResult[] }>(
        `/geo/search?q=${encodeURIComponent(text)}`,
      );
      if (request !== searchSeq.current) return;
      setResults(data.items);
      if (data.items.length === 0) {
        setError("آدرسی با این متن پیدا نشد. عبارت دیگری امتحان کنید.");
        return;
      }
      const first = data.items[0];
      setMarker({ lat: first.lat, lng: first.lng });
      setCenter({ lat: first.lat, lng: first.lng });
      setZoom(16);
      setResolvedAddress(first.display_name);
      setNearLabel(`نزدیک ${shortAddress(first.display_name)}`);
    } catch (searchError) {
      if (request === searchSeq.current) setError(errorMessage(searchError));
    } finally {
      if (request === searchSeq.current) setSearching(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const initialAddress = normalizeAddress(address);
    setQuery(initialAddress);
    setMarker(value);
    setCenter(value ?? BEHBAHAN_CENTER);
    setZoom(value ? 16 : 15);
    setResults([]);
    setError(null);
    setResolvedAddress(initialAddress);
    setNearLabel(initialAddress ? `نزدیک ${shortAddress(initialAddress)}` : locationLabel);
    setShowNearby(false);
    setNearby([]);
    setNearbyLoading(false);
    setNearbyFailed(false);
    lastSearched.current = initialAddress;
    if (!value && initialAddress.length >= 3) void search(initialAddress);
    // Only re-initialise when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  // Search as the owner types, so the pin follows the address without a tap.
  useEffect(() => {
    if (!open) return;
    const term = normalizeAddress(query);
    if (term.length < 3 || term === lastSearched.current) return;
    const timer = window.setTimeout(() => {
      if (term !== lastSearched.current) void search(term);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [open, query, search]);

  // Keep the address line in sync with the pin, like a map application.
  useEffect(() => {
    if (!open || !marker) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const resolved = await api<{ display_name: string }>(
          `/geo/reverse?lat=${marker.lat}&lng=${marker.lng}`,
        );
        if (cancelled) return;
        const text = normalizeAddress(resolved.display_name);
        setResolvedAddress(text);
        if (pickedRef.current) {
          pickedRef.current = false;
          setQuery(text);
          lastSearched.current = text;
        }
        setNearLabel(`نزدیک ${shortAddress(resolved.display_name)}`);
      } catch {
        if (!cancelled) setNearLabel("موقعیت انتخاب‌شده");
      }
    }, 650);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [marker, open]);

  // Admin-only: approved shops within 100 m, so the pin can be placed in the
  // right spot in a row of neighbouring businesses. Debounced because the pin
  // follows map clicks and drags.
  useEffect(() => {
    if (!open || !showNearby) {
      nearbySeq.current += 1;
      setNearby((previous) => (previous.length === 0 ? previous : []));
      setNearbyLoading(false);
      setNearbyFailed(false);
      return;
    }
    if (!marker) return;

    const request = ++nearbySeq.current;
    setNearbyLoading(true);
    setNearbyFailed(false);
    setNearby([]);
    const timer = window.setTimeout(async () => {
      try {
        const data = await api<{ items: BusinessListItem[] }>(
          `/businesses?lat=${marker.lat}&lng=${marker.lng}&radius_km=0.1&limit=50&sort=nearest`,
        );
        if (request !== nearbySeq.current) return;
        setNearby(data.items.filter((item) => item.id !== excludeBusinessId));
      } catch {
        if (request === nearbySeq.current) {
          setNearby([]);
          setNearbyFailed(true);
        }
      } finally {
        if (request === nearbySeq.current) setNearbyLoading(false);
      }
    }, 400);

    return () => window.clearTimeout(timer);
    // The pin's coordinates are the only marker fields this fetch needs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, showNearby, marker?.lat, marker?.lng, excludeBusinessId]);

  const nearbyMarkers = useMemo<MapMarker[]>(
    () =>
      nearby.flatMap((item) =>
        item.geo
          ? [
              {
                id: item.id,
                lat: item.geo.lat,
                lng: item.geo.lng,
                title: item.name,
                subtitle:
                  item.distance_m === null
                    ? undefined
                    : `${fa(Math.round(item.distance_m))} متر`,
                color: "#f59e0b",
                compact: true,
              },
            ]
          : [],
      ),
    [nearby],
  );

  function pick(result: GeocodeResult) {
    setMarker({ lat: result.lat, lng: result.lng });
    setCenter({ lat: result.lat, lng: result.lng });
    setZoom(16);
    setQuery(normalizeAddress(result.display_name));
    lastSearched.current = normalizeAddress(result.display_name);
    setResolvedAddress(result.display_name);
    setNearLabel(`نزدیک ${shortAddress(result.display_name)}`);
  }

  async function useMyLocation() {
    if (!navigator.geolocation) {
      toast("مرورگر شما از موقعیت مکانی پشتیبانی نمی‌کند.");
      return;
    }
    if (locationSource !== "gps" && (await geolocationNeedsPrompt())) {
      openLocationPrompt();
      return;
    }
    pickedRef.current = true;
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next = { lat: position.coords.latitude, lng: position.coords.longitude };
        setMarker(next);
        setCenter(next);
        setZoom(16);
      },
      () => toast("دسترسی به موقعیت مکانی ممکن نشد."),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  function confirm() {
    if (!marker) {
      toast(`ابتدا ${locationLabel} را روی نقشه انتخاب کنید.`);
      return;
    }
    setConfirming(true);
    // Preserve what the owner typed; reverse geocoding is only a fallback.
    const finalAddress = normalizeAddress(
      query.trim() || resolvedAddress.trim() || address,
    );
    onConfirm(finalAddress, marker);
    setConfirming(false);
  }

  if (!open) return null;

  const nearbyHint = nearbyFailed
    ? "دریافت کسب‌وکارهای نزدیک ناموفق بود."
    : !marker
      ? "ابتدا موقعیت را روی نقشه انتخاب کنید."
      : nearby.length === 0
        ? "کسب‌وکاری در ۱۰۰ متری این نقطه ثبت نشده است."
        : null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-slate-200">
      <div className="absolute inset-0 z-0">
        <NeshanMap
          center={center}
          zoom={zoom}
          className="nomax-picker-map h-full w-full rounded-none"
          pickerMarker={marker}
          onPickerMove={(coords) => {
            pickedRef.current = true;
            setMarker(coords);
          }}
          onMapClick={(coords) => {
            pickedRef.current = true;
            setMarker(coords);
          }}
          markers={nearbyMarkers}
        />
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 z-30 grid grid-cols-[44px_1fr_44px] items-start gap-2 p-4">
        <button
          type="button"
          onClick={onClose}
          aria-label="بستن نقشه"
          className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-white text-slate-700 shadow-lg shadow-slate-900/20"
        >
          <CloseIcon />
        </button>
        <div className="pointer-events-auto mx-auto max-w-full truncate rounded-full bg-white px-6 py-3 text-base font-bold text-slate-900 shadow-lg shadow-slate-900/20">
          {title}
        </div>
        <span aria-hidden />
      </div>

      <div className="absolute inset-x-0 bottom-0 z-30 rounded-t-[28px] bg-white px-4 pb-5 pt-2 shadow-[0_-12px_44px_-14px_rgba(15,23,42,0.35)] safe-bottom">
        <button
          type="button"
          onClick={useMyLocation}
          aria-label="موقعیت فعلی من"
          className="absolute -top-16 right-4 flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#12b886] shadow-lg shadow-slate-900/20"
        >
          <LocateIcon className="h-6 w-6" />
        </button>

        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200" />

        {showNearbyToggle && (
          <div className="mb-2 rounded-2xl bg-slate-50 px-3 py-2">
            <div className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-1.5 text-[11px] font-bold text-slate-700">
                کسب‌وکارهای نزدیک
                <span className="font-medium text-slate-400">(تا ۱۰۰ متر)</span>
                {showNearby && nearbyLoading && <Spinner />}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={showNearby}
                aria-label="نمایش کسب‌وکارهای نزدیک"
                onClick={() => setShowNearby((value) => !value)}
                className={cn(
                  "relative h-5 w-9 shrink-0 rounded-full transition-colors",
                  showNearby ? "bg-[#12b886]" : "bg-slate-300",
                )}
              >
                <span
                  className={cn(
                    "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-xs transition-all",
                    showNearby ? "right-0.5" : "right-[18px]",
                  )}
                />
              </button>
            </div>
            {showNearby && !nearbyLoading && nearbyHint && (
              <p className="mt-1 text-[10px] text-slate-400">{nearbyHint}</p>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-1.5">
          <PinFilled className="h-4 w-4 shrink-0 text-rose-500" />
          <span className="truncate text-[11px] font-medium text-slate-500">{nearLabel}</span>
        </div>

        <div className="relative mt-3">
          <button
            type="button"
            onClick={() => void search(query)}
            aria-label="جستجوی آدرس"
            className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-slate-600"
          >
            {searching ? <Spinner /> : <SearchIcon className="h-5 w-5" />}
          </button>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onBlur={() => setQuery(normalizeAddress(query))}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void search(query);
              }
            }}
            placeholder="جستجوی آدرس..."
            className="h-12 w-full rounded-2xl bg-slate-100 pr-12 pl-12 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[#12b886]/40"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setResults([]);
                setError(null);
                lastSearched.current = "";
              }}
              aria-label="پاک کردن جستجو"
              className="absolute left-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-slate-200 text-sm text-slate-500"
            >
              <TablerIcon name="x" className="h-4 w-4" />
            </button>
          )}
        </div>

        {results.length > 1 && (
          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
            {results.map((result, index) => (
              <button
                key={`${result.lat}-${result.lng}-${index}`}
                type="button"
                onClick={() => pick(result)}
                className={cn(
                  "max-w-[220px] shrink-0 truncate rounded-full border px-3 py-1.5 text-[11px]",
                  marker?.lat === result.lat && marker?.lng === result.lng
                    ? "border-[#12b886]/40 bg-[#12b886]/10 text-[#0b8a5c]"
                    : "border-slate-200 bg-white text-slate-500",
                )}
                title={result.display_name}
              >
                {result.display_name}
              </button>
            ))}
          </div>
        )}

        {error && <p className="mt-2 text-[11px] leading-5 text-rose-600">{error}</p>}

        <Button
          type="button"
          onClick={confirm}
          loading={confirming}
          className="mt-4 h-12 w-full rounded-2xl text-base font-bold text-white"
          style={{ backgroundColor: ACCENT }}
        >
          تأیید موقعیت
        </Button>
        <p className="mt-2 text-center text-[9px] text-slate-400">
          {getMapProvider() === "neshan"
            ? "© Neshan · © OpenStreetMap contributors"
            : "© OpenStreetMap contributors"}
        </p>
      </div>
    </div>
  );
}
