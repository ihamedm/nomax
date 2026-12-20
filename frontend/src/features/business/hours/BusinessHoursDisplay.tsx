import { Icon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { toFa } from "@/lib/digits";

import {
  WEEK_DAYS,
  dayToPeriods,
  getBusinessHoursStatus,
  getTodayDayKey,
  type HoursDay,
  type WorkingHours,
} from "./hours";

function formatDayPeriods(periods: ReturnType<typeof dayToPeriods>) {
  if (!periods.length) return "—";
  if (periods.length >= 2) {
    return periods
      .map((period, index) => `${index === 0 ? "صبح" : "عصر"} ${period.open} تا ${period.close}`)
      .join(" · ");
  }
  return `${periods[0].open} تا ${periods[0].close}`;
}

export function BusinessHoursDisplay({
  workingHours,
  summary,
  className,
}: {
  workingHours?: WorkingHours | null;
  summary?: string;
  className?: string;
}) {
  const days: HoursDay[] = workingHours?.days ?? [];
  if (!days.length && !summary) return null;

  const todayKey = getTodayDayKey();
  const status = days.length ? getBusinessHoursStatus(days) : null;
  const detail = status ? (status.isOpen ? status.closeLabel : status.openLabel) : null;

  return (
    <section
      className={cn("overflow-hidden rounded-2xl border border-slate-200 bg-white", className)}
      aria-label="ساعات کاری"
    >
      <div className="flex items-center gap-2.5 px-4 py-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
          <Icon className="h-[18px] w-[18px]">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </Icon>
        </span>
        <h2 className="text-sm font-bold text-slate-900">ساعات کاری</h2>
      </div>

      {status && days.length ? (
        <div
          className={cn(
            "flex items-center gap-2 border-t border-slate-100 px-4 py-2.5 text-xs",
            status.isOpen ? "bg-brand-50 text-brand-700" : "bg-rose-50 text-rose-700",
          )}
        >
          <span
            className={cn(
              "h-2 w-2 shrink-0 rounded-full",
              status.isOpen ? "bg-brand-600" : "bg-rose-500",
            )}
            aria-hidden
          />
          <span className="font-bold">{status.isOpen ? "باز است" : "بسته است"}</span>
          {detail ? (
            <>
              <span className="text-current/40">·</span>
              <span>{detail}</span>
            </>
          ) : null}
        </div>
      ) : null}

      {summary && !days.length ? (
        <p className="border-t border-slate-100 px-4 py-3 text-xs leading-6 text-slate-500">
          {summary}
        </p>
      ) : null}

      {days.length ? (
        <div className="border-t border-slate-100">
          {days.map((day) => {
            const isToday = day.day === todayKey;
            const label =
              day.dayLabel ?? WEEK_DAYS.find((item) => item.day === day.day)?.label ?? day.day;
            const periods = dayToPeriods(day);
            return (
              <div
                key={day.day}
                className={cn(
                  "flex items-center justify-between gap-3 px-4 py-2.5 text-xs",
                  isToday ? "bg-brand-50/60" : !day.isClosed ? "bg-white" : "bg-slate-50/60",
                )}
              >
                <span className="flex shrink-0 items-center gap-2">
                  <span
                    className={cn(
                      "font-bold",
                      isToday ? "text-brand-700" : day.isClosed ? "text-slate-400" : "text-slate-700",
                    )}
                  >
                    {label}
                  </span>
                  {isToday ? (
                    <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[9px] font-bold text-white">
                      امروز
                    </span>
                  ) : null}
                </span>
                {day.isClosed ? (
                  <span className="text-[11px] font-medium text-slate-400">تعطیل</span>
                ) : (
                  <span
                    dir="ltr"
                    className={cn(
                      "text-left font-medium tabular-nums",
                      isToday ? "text-brand-700" : "text-slate-600",
                    )}
                  >
                    {toFa(formatDayPeriods(periods))}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
