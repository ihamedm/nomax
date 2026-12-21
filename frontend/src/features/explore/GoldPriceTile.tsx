import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { BottomSheet } from "@/components/ui/bottom-sheet";
import { TablerIcon } from "@/components/ui/icons";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatJalali, formatRelative } from "@/lib/jalali";
import type { GoldBoard, GoldItemData, GoldKey, GoldPoint } from "./gold";
import { goldPrice } from "./gold";

function changePercent(value: number | null): string {
  if (value === null) return "";
  return `${new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 }).format(Math.abs(value))}٪`;
}

function ChangeBadge({ item }: { item: GoldItemData }) {
  if (item.direction === null || item.change === null) return null;
  const up = item.direction === "up";
  const down = item.direction === "down";
  const tone = up
    ? "bg-emerald-100 text-emerald-900"
    : down
      ? "bg-rose-100 text-rose-700"
      : "bg-slate-200 text-slate-600";
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold tabular-nums sm:text-[10px]",
        tone,
      )}
    >
      <TablerIcon
        name={up ? "trending-up" : down ? "trending-down" : "minus"}
        className="h-2.5 w-2.5"
      />
      {item.change_percent !== null ? changePercent(item.change_percent) : goldPrice(item.change)}
    </span>
  );
}

function GoldChart({ points }: { points: GoldPoint[] }) {
  const W = 320;
  const H = 104;
  const pad = 8;
  const chart = useMemo(() => {
    const prices = points.map((point) => point.price);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    const span = max - min;
    const x = (index: number) => pad + (index * (W - 2 * pad)) / (points.length - 1);
    const y = (value: number) =>
      span === 0 ? H / 2 : pad + (1 - (value - min) / span) * (H - 2 * pad);
    const line = points.map((point, index) => `${x(index)},${y(point.price)}`).join(" ");
    return { min, max, line, area: `${pad},${H - pad} ${line} ${W - pad},${H - pad}` };
  }, [points]);

  if (points.length < 2) {
    return (
      <p className="py-8 text-center text-[11px] text-slate-400">
        برای رسم نمودار حداقل دو روز داده لازم است.
      </p>
    );
  }

  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="h-32 w-full"
        role="img"
        aria-label="نمودار قیمت ۷ روز اخیر"
      >
        <defs>
          <linearGradient id="goldArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#d97706" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#d97706" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((ratio) => (
          <line
            key={ratio}
            x1={pad}
            x2={W - pad}
            y1={pad + ratio * (H - 2 * pad)}
            y2={pad + ratio * (H - 2 * pad)}
            stroke="#e2e8f0"
            strokeWidth="1"
            strokeDasharray="3 4"
          />
        ))}
        <polygon points={chart.area} fill="url(#goldArea)" />
        <polyline
          points={chart.line}
          fill="none"
          stroke="#d97706"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="mt-1 flex items-center justify-between text-[9px] text-slate-400">
        <span className="tabular-nums">{goldPrice(chart.max)}</span>
        <span className="tabular-nums">{goldPrice(chart.min)}</span>
      </div>
      <div className="mt-0.5 flex items-center justify-between text-[9px] text-slate-400">
        <span>
          {formatJalali(points[points.length - 1].date, { month: "short", day: "numeric" })}
        </span>
        <span>{formatJalali(points[0].date, { month: "short", day: "numeric" })}</span>
      </div>
    </div>
  );
}

/** Compact gold/coin price card for the explorer grid, backed by dashboard entries. */
export function GoldPriceTile() {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<GoldKey>("gold18");
  const { data, isError } = useQuery({
    queryKey: ["behbahan", "gold-prices"],
    queryFn: () => api<GoldBoard>("/gold-prices/behbahan"),
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });

  const items = data?.items ?? [];
  const headline =
    items.find((item) => item.key === "gold18") ?? items[0] ?? null;
  const coin = items.find((item) => item.key === "coin_full") ?? null;
  const active = items.find((item) => item.key === selected) ?? headline;

  if (isError) {
    return (
      <div className="col-span-1 col-start-2 flex flex-col justify-between rounded-2xl border border-amber-200 bg-amber-50 p-3 text-slate-900 sm:col-start-auto">
        <span className="text-[9.5px] font-bold text-amber-700">طلای بهبهان</span>
        <p className="text-[11px] text-slate-500">قیمت طلا در دسترس نیست.</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="col-span-1 col-start-2 animate-pulse rounded-2xl bg-amber-100 sm:col-start-auto" />
    );
  }

  const updated = data.updated_at ? formatRelative(data.updated_at) : null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="col-span-1 col-start-2 relative flex flex-col justify-between overflow-hidden rounded-2xl border border-amber-200 bg-amber-50 p-3 text-right text-slate-900 shadow-sm transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 active:scale-[0.995] sm:col-start-auto sm:justify-center"
      >
        <div className="flex w-full items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2 py-0.5 text-[9px] font-bold text-amber-700 ring-1 ring-amber-200 sm:text-[10px]">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-500" />
            طلای بهبهان
          </span>
          {updated && (
            <span className="shrink-0 text-[8.5px] text-slate-500 sm:text-[9.5px]">{updated}</span>
          )}
        </div>

        <div className="mt-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-[9px] text-slate-500 sm:text-[10px]">
              {headline?.label ?? "طلای ۱۸ عیار (گرم)"}
            </p>
            {headline && <ChangeBadge item={headline} />}
          </div>
          <p className="mt-1.5 text-[22px] font-black leading-none tabular-nums text-slate-900 sm:text-2xl">
            {goldPrice(headline?.price)}
          </p>
        </div>

        {coin && (
          <div className="mt-1 flex items-end justify-between gap-2 border-t border-amber-300 pt-1">
            <div className="min-w-0">
              <p className="truncate text-[8.5px] text-slate-500 sm:text-[9.5px]">{coin.label}</p>
              <p className="mt-0.5 text-sm font-black leading-none tabular-nums text-slate-900">
                {goldPrice(coin.price)}
              </p>
            </div>
            <ChangeBadge item={coin} />
          </div>
        )}

        {headline?.price === null && (
          <p className="mt-1.5 text-[10px] text-slate-500">هنوز قیمتی ثبت نشده است.</p>
        )}
      </button>

      <BottomSheet open={open} onClose={() => setOpen(false)} title="قیمت طلای بهبهان">
        <div className="space-y-3">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-[10px] text-slate-500">
              {headline?.label ?? "طلای ۱۸ عیار (گرم)"}
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-3xl font-black leading-none tabular-nums text-slate-900">
                {goldPrice(headline?.price)}
              </span>
              <span className="text-[10px] text-slate-400">تومان</span>
              {headline && <ChangeBadge item={headline} />}
            </div>
            <p className="mt-2 text-[9.5px] text-slate-400">
              {updated ? `آخرین به‌روزرسانی ${updated}` : "قیمتی ثبت نشده است."}
            </p>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2 text-[10px] text-slate-500">
              <span className="font-bold text-slate-700">تغییرات ۷ روز اخیر</span>
              <span>تومان</span>
            </div>
            <div className="p-3">
              <p className="mb-2 text-[10px] font-bold text-slate-600">{active?.label}</p>
              <GoldChart points={active?.history ?? []} />
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200">
            {items.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setSelected(item.key)}
                className={cn(
                  "flex w-full items-center justify-between gap-2 border-b border-slate-100 px-3 py-2.5 text-right last:border-b-0",
                  item.key === active?.key ? "bg-amber-50" : "hover:bg-slate-50",
                )}
              >
                <span
                  className={cn(
                    "truncate text-[11px]",
                    item.key === active?.key
                      ? "font-black text-amber-800"
                      : "font-bold text-slate-600",
                  )}
                >
                  {item.label}
                </span>
                <span className="flex shrink-0 items-center gap-1.5">
                  <span className="text-[11px] font-black tabular-nums text-slate-900">
                    {goldPrice(item.price)}
                  </span>
                  <ChangeBadge item={item} />
                </span>
              </button>
            ))}
          </div>

        </div>
      </BottomSheet>
    </>
  );
}

