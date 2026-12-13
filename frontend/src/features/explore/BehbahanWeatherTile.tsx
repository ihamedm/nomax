import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { BottomSheet } from "@/components/ui/bottom-sheet";
import { readCache, writeCache } from "@/features/explore/weather-cache";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { fa } from "@/lib/format";

const BEHBAHAN = { lat: 30.5959, lon: 50.2417 };
const FORECAST_CACHE_KEY = "nomax:weather:behbahan";
const AIR_CACHE_KEY = "nomax:air:behbahan";

interface Forecast {
  temperature: number;
  humidity: number;
  wind: number;
  code: number;
  max: number;
  min: number;
}

interface AirQuality {
  aqi: number | null;
  pm25: number | null;
}

type WeatherData = Forecast & AirQuality;

const isForecast = (data: unknown): data is Forecast => {
  const value = data as Forecast;
  return (
    typeof value?.temperature === "number" &&
    typeof value.humidity === "number" &&
    typeof value.wind === "number" &&
    typeof value.code === "number" &&
    typeof value.max === "number" &&
    typeof value.min === "number"
  );
};

const isAirQuality = (data: unknown): data is AirQuality => {
  const value = data as AirQuality;
  return typeof value?.aqi === "number" || typeof value?.pm25 === "number";
};

function weatherLook(code: number): { label: string } {
  if (code === 0) return { label: "آسمان صاف" };
  if (code <= 2) return { label: "نیمه‌ابری" };
  if (code === 3) return { label: "ابری" };
  if (code <= 48) return { label: "مه و غبار" };
  if (code <= 57) return { label: "ریزباران" };
  if (code <= 67) return { label: "بارانی" };
  if (code <= 77) return { label: "برفی" };
  if (code <= 82) return { label: "رگبار پراکنده" };
  if (code <= 86) return { label: "برف و رگبار" };
  return { label: "رعد و برق" };
}

/** AQI bands and colors match the familiar DoE AQMS gauge. */
const AQI_BANDS = [
  { to: 50, color: "#00C853", label: "پاک", text: "text-emerald-600 dark:text-emerald-300" },
  { to: 100, color: "#FFEE58", label: "قابل قبول", text: "text-amber-600 dark:text-amber-300" },
  { to: 150, color: "#FF8F00", label: "گروه‌های حساس", text: "text-orange-600 dark:text-orange-300" },
  { to: 200, color: "#FF3D00", label: "ناسالم", text: "text-red-600 dark:text-red-400" },
  { to: 300, color: "#B06CFF", label: "بسیار ناسالم", text: "text-purple-600 dark:text-purple-300" },
  { to: 400, color: "#C89B7B", label: "خطرناک", text: "text-amber-800 dark:text-amber-200" },
];

function aqiBand(aqi: number | null) {
  if (aqi === null) {
    return { color: "#94a3b8", label: "بدون داده", text: "text-slate-500 dark:text-slate-400" };
  }
  return AQI_BANDS.find((band) => aqi <= band.to) ?? AQI_BANDS[AQI_BANDS.length - 1];
}

// 270° arc, open at the bottom, like the AQMS gauge.
const GAUGE_START = 135;
const GAUGE_SWEEP = 270;
const GAUGE_MAX = 400;
const GAUGE_CENTER = 60;
const GAUGE_RADIUS = 51;

function gaugePoint(angle: number): [number, number] {
  const rad = (angle * Math.PI) / 180;
  return [
    GAUGE_CENTER + GAUGE_RADIUS * Math.cos(rad),
    GAUGE_CENTER + GAUGE_RADIUS * Math.sin(rad),
  ];
}

function gaugeArc(fromValue: number, toValue: number): string {
  const from = GAUGE_START + (Math.min(fromValue, GAUGE_MAX) / GAUGE_MAX) * GAUGE_SWEEP;
  const to = GAUGE_START + (Math.min(toValue, GAUGE_MAX) / GAUGE_MAX) * GAUGE_SWEEP;
  const [x1, y1] = gaugePoint(from);
  const [x2, y2] = gaugePoint(to);
  const largeArc = to - from > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${GAUGE_RADIUS} ${GAUGE_RADIUS} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

function AqiGauge({
  aqi,
  large = false,
  themed = false,
}: {
  aqi: number | null;
  large?: boolean;
  /** True when the gauge sits on a themed surface; false for the dark card. */
  themed?: boolean;
}) {
  const band = aqiBand(aqi);
  const value = aqi === null ? 0 : Math.min(Math.max(aqi, 0), GAUGE_MAX);
  const segments = AQI_BANDS.map((segment, index) => ({
    ...segment,
    from: index === 0 ? 0 : AQI_BANDS[index - 1].to,
  }));

  return (
    <div
      className={cn(
        "relative shrink-0",
        large ? "h-36 w-36" : "h-28 w-28 sm:h-32 sm:w-32",
        // Neutral disc behind the gauge: the AQI greens/yellows otherwise blend
        // into the dark-emerald card gradient.
        !themed && "rounded-full bg-slate-950/60 ring-1 ring-white/10",
      )}
      role="img"
      aria-label={aqi === null ? "شاخص کیفیت هوا: بدون داده" : `شاخص کیفیت هوا ${fa(Math.round(aqi))}، ${band.label}`}
    >
      <svg viewBox="0 0 120 120" className="h-full w-full">
        {segments.map((segment) => (
          <path
            key={`track-${segment.to}`}
            d={gaugeArc(segment.from, segment.to)}
            fill="none"
            stroke={segment.color}
            strokeOpacity={themed ? 0.2 : 0.4}
            strokeWidth={10}
            strokeLinecap="butt"
          />
        ))}
        {segments.map((segment) => {
          if (value <= segment.from) return null;
          return (
            <path
              key={`fill-${segment.to}`}
              d={gaugeArc(segment.from, Math.min(value, segment.to))}
              fill="none"
              stroke={segment.color}
              strokeWidth={10}
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pb-1">
        <span
          className={cn(
            "text-[8px] font-bold tracking-[0.18em]",
            themed ? "text-slate-400" : "text-emerald-100/60",
          )}
        >
          AQI
        </span>
        <span
          className={cn(
            "font-black leading-none tabular-nums",
            large ? "text-4xl" : "text-[26px] sm:text-3xl",
            themed && band.text,
          )}
          style={themed ? undefined : { color: band.color }}
        >
          {aqi === null ? "—" : fa(Math.round(aqi))}
        </span>
      </div>
    </div>
  );
}

function SunGlyph({
  cx = 24,
  cy = 24,
  r = 7.5,
  rayFrom = 11,
  rayTo = 15,
}: {
  cx?: number;
  cy?: number;
  r?: number;
  rayFrom?: number;
  rayTo?: number;
}) {
  const rays = [0, 45, 90, 135, 180, 225, 270, 315];
  return (
    <g className="text-amber-300">
      <circle cx={cx} cy={cy} r={r} fill="currentColor" />
      <g stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
        {rays.map((angle) => (
          <line
            key={angle}
            x1={cx}
            y1={cy - rayFrom}
            x2={cx}
            y2={cy - rayTo}
            transform={`rotate(${angle} ${cx} ${cy})`}
          />
        ))}
      </g>
    </g>
  );
}

function CloudGlyph() {
  return (
    <g className="text-emerald-50" fill="currentColor">
      <circle cx="16" cy="20" r="7" />
      <circle cx="25" cy="16" r="8" />
      <circle cx="34" cy="22" r="6" />
      <rect x="11" y="20" width="27" height="9" rx="4.5" />
    </g>
  );
}

const PRECIP_ANGLES = [18, 26, 34];

/** Large, high-contrast weather glyph for the current condition. */
function WeatherGlyph({ code, className }: { code: number; className?: string }) {
  let content;
  if (code === 0) {
    content = <SunGlyph />;
  } else if (code <= 2) {
    content = (
      <>
        <SunGlyph cx={37} cy={12} r={4.2} rayFrom={6.5} rayTo={9} />
        <CloudGlyph />
      </>
    );
  } else if (code === 3) {
    content = <CloudGlyph />;
  } else if (code <= 48) {
    content = (
      <>
        <CloudGlyph />
        <g stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className="text-emerald-100/70">
          <line x1="15" y1="35" x2="31" y2="35" />
          <line x1="19" y1="40" x2="37" y2="40" />
          <line x1="14" y1="45" x2="28" y2="45" />
        </g>
      </>
    );
  } else if (code <= 57) {
    content = (
      <>
        <CloudGlyph />
        <g stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" className="text-sky-300">
          <line x1="20" y1="34" x2="18.5" y2="38" />
          <line x1="30" y1="35" x2="28.5" y2="39" />
        </g>
      </>
    );
  } else if (code <= 67 || (code >= 80 && code <= 82)) {
    content = (
      <>
        <CloudGlyph />
        <g stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" className="text-sky-300">
          {PRECIP_ANGLES.map((x) => (
            <line key={x} x1={x} y1="35" x2={x - 1.5} y2="40" />
          ))}
        </g>
      </>
    );
  } else if (code <= 77 || code === 85 || code === 86) {
    content = (
      <>
        <CloudGlyph />
        <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" className="text-sky-200">
          {PRECIP_ANGLES.map((x) => (
            <g key={x}>
              <line x1={x} y1="36" x2={x} y2="40" />
              <line x1={x - 2} y1="37" x2={x + 2} y2="39" />
              <line x1={x - 2} y1="39" x2={x + 2} y2="37" />
            </g>
          ))}
        </g>
      </>
    );
  } else {
    content = (
      <>
        <CloudGlyph />
        <path d="M27 29l-7 11h5l-2 6 8-10h-5l3-7Z" fill="currentColor" className="text-amber-300" />
      </>
    );
  }

  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      {content}
    </svg>
  );
}

async function loadForecast(): Promise<Forecast> {
  const response = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${BEHBAHAN.lat}&longitude=${BEHBAHAN.lon}` +
      "&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code" +
      "&daily=temperature_2m_max,temperature_2m_min&timezone=Asia%2FTehran&forecast_days=1",
  );
  if (!response.ok) throw new Error("weather_unavailable");
  const forecast = await response.json();
  return {
    temperature: forecast.current.temperature_2m,
    humidity: forecast.current.relative_humidity_2m,
    wind: forecast.current.wind_speed_10m,
    code: forecast.current.weather_code,
    max: forecast.daily.temperature_2m_max[0],
    min: forecast.daily.temperature_2m_min[0],
  };
}

async function loadAirQuality(): Promise<AirQuality> {
  const air = await api<AirQuality>("/air-quality/behbahan");
  return { aqi: air.aqi ?? null, pm25: air.pm25 ?? null };
}

/** Placeholder that keeps the card's exact height while the first fetch runs. */
function WeatherTileSkeleton() {
  return (
    <div
      role="status"
      aria-label="در حال دریافت داده هواشناسی"
      className="col-span-2 flex animate-pulse items-center justify-between gap-3 overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-slate-900 px-3.5 py-3 sm:px-4 sm:py-4"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="h-4 w-24 rounded-full bg-white/15" />
        <div className="flex items-center gap-2.5">
          <div className="h-14 w-14 shrink-0 rounded-full bg-white/10 sm:h-16 sm:w-16" />
          <div className="h-8 w-20 rounded-lg bg-white/15" />
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-center gap-1.5">
        <div className="h-28 w-28 rounded-full bg-white/10 sm:h-32 sm:w-32" />
        <div className="h-2.5 w-16 rounded-full bg-white/15" />
      </div>
    </div>
  );
}

/** Fixed first tile of the explorer grid: live weather and air quality for Behbahan. */
export function BehbahanWeatherTile() {
  const [open, setOpen] = useState(false);
  // Read once during the first render so a returning visitor sees the card
  // immediately instead of a skeleton.
  const [cachedForecast] = useState(() => readCache(FORECAST_CACHE_KEY, isForecast));
  const [cachedAir] = useState(() => readCache(AIR_CACHE_KEY, isAirQuality));

  const forecast = useQuery({
    queryKey: ["behbahan", "weather"],
    queryFn: loadForecast,
    initialData: cachedForecast?.data,
    initialDataUpdatedAt: cachedForecast?.savedAt,
    staleTime: 15 * 60 * 1000,
    // Cached data may be hours old: always revalidate, keep it on screen meanwhile.
    refetchOnMount: "always",
    retry: 1,
  });

  const air = useQuery({
    queryKey: ["behbahan", "air"],
    queryFn: loadAirQuality,
    initialData: cachedAir?.data,
    initialDataUpdatedAt: cachedAir?.savedAt,
    staleTime: 5 * 60 * 1000,
    refetchOnMount: "always",
    retry: 1,
  });

  useEffect(() => {
    if (forecast.data) writeCache(FORECAST_CACHE_KEY, forecast.data);
  }, [forecast.data]);
  useEffect(() => {
    if (air.data) writeCache(AIR_CACHE_KEY, air.data);
  }, [air.data]);

  if (forecast.isError && !forecast.data) {
    return (
      <div className="col-span-2 flex items-center justify-between gap-3 rounded-3xl bg-gradient-to-br from-emerald-900 via-emerald-800 to-slate-900 px-4 text-white">
        <div>
          <p className="text-sm font-black">هواشناسی بهبهان</p>
          <p className="mt-1 text-[10px] text-emerald-100/70">
            داده هواشناسی در دسترس نیست.
          </p>
        </div>
        <WeatherGlyph code={3} className="h-10 w-10 opacity-40 sm:h-12 sm:w-12" />
      </div>
    );
  }

  if (!forecast.data) {
    return <WeatherTileSkeleton />;
  }

  const data: WeatherData = {
    ...forecast.data,
    aqi: air.data?.aqi ?? null,
    pm25: air.data?.pm25 ?? null,
  };
  const sky = weatherLook(data.code);
  const band = aqiBand(data.aqi);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="col-span-2 relative flex items-center justify-between gap-3 overflow-hidden rounded-3xl bg-gradient-to-br from-emerald-950 via-emerald-900 to-slate-900 px-3.5 py-3 text-right text-white shadow-lg shadow-emerald-950/20 ring-1 ring-white/10 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 active:scale-[0.995] sm:px-4 sm:py-4"
      >
        <div className="pointer-events-none absolute -left-8 -top-10 h-28 w-28 rounded-full bg-emerald-400/20 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-12 right-6 h-24 w-24 rounded-full bg-amber-300/15 blur-2xl" />

        <div className="relative flex h-full min-w-0 flex-1 flex-col justify-between gap-1">
          <div className="flex w-full items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2 py-0.5 text-[9.5px] font-bold text-emerald-50">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300" />
              هواشناسی بهبهان
            </span>
          </div>

          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <WeatherGlyph code={data.code} className="h-14 w-14 sm:h-16 sm:w-16" />
            <div className="min-w-0">
              <div className="flex items-baseline gap-1.5">
                <span className="text-4xl font-black leading-none tabular-nums">
                  {fa(Math.round(data.temperature))}°
                </span>
                <span className="truncate text-[11px] font-bold text-emerald-50/90">
                  {sky.label}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="relative flex shrink-0 flex-col items-center">
          <AqiGauge aqi={data.aqi} />
          <span
            className="mt-0.5 max-w-[7.5rem] text-center text-[10px] font-black leading-4"
            style={{ color: band.color }}
          >
            {band.label}
          </span>
        </div>
      </button>

      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title="هواشناسی بهبهان"
      >
        <div className="space-y-3">
          <div className="flex items-center justify-center gap-3 rounded-2xl bg-gradient-to-br from-emerald-900 via-emerald-800 to-slate-900 p-4 text-white">
            <WeatherGlyph code={data.code} className="h-16 w-16" />
            <div>
              <div className="flex items-baseline gap-2">
                <span className="text-4xl font-black leading-none tabular-nums">
                  {fa(Math.round(data.temperature))}°
                </span>
                <span className="text-sm font-bold text-emerald-50/90">{sky.label}</span>
              </div>
              <p className="mt-1.5 text-[10px] text-emerald-100/70">
                کمینه {fa(Math.round(data.min))}° و بیشینه {fa(Math.round(data.max))}°
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex flex-col items-center">
              <AqiGauge aqi={data.aqi} large themed />
              <span
                className={cn("-mt-1 text-center text-xs font-black", band.text)}
              >
                {band.label}
              </span>
              <span className="mt-0.5 text-[10px] text-slate-400">
                شاخص کیفیت هوا
              </span>
            </div>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5 border-t border-slate-200 pt-3">
              {AQI_BANDS.map((item) => (
                <span
                  key={item.to}
                  className="inline-flex items-center gap-1 rounded-full bg-white px-1.5 py-0.5 text-[9px] text-slate-500"
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  {item.label}
                </span>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2 text-[10px] text-slate-500">
              <span>ذرات معلق PM2.5</span>
              <span className="font-black text-slate-700 tabular-nums">
                {data.pm25 === null ? "—" : `${fa(Math.round(data.pm25))} میکروگرم`}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Stat label="کمینه" value={`${fa(Math.round(data.min))}°`} />
            <Stat label="بیشینه" value={`${fa(Math.round(data.max))}°`} />
            <Stat label="رطوبت" value={`${fa(Math.round(data.humidity))}٪`} />
            <Stat label="باد" value={`${fa(Math.round(data.wind))} ک‌م/س`} />
          </div>

          <p className="text-center text-[9.5px] leading-5 text-slate-400">
            داده‌های هوا از Open-Meteo و سامانه پایش کیفیت هوای کشور؛ هر ۱۵ دقیقه
            به‌روز می‌شود.
          </p>
        </div>
      </BottomSheet>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-center">
      <p className="text-[10px] text-slate-500">{label}</p>
      <p className="mt-1 text-sm font-black text-slate-900 tabular-nums">{value}</p>
    </div>
  );
}
