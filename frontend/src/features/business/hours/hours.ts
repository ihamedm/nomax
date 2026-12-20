import { toFa } from "@/lib/digits";

export const SCHEDULE_CONTINUOUS = "continuous";
export const SCHEDULE_SPLIT = "split";

export type ScheduleType = typeof SCHEDULE_CONTINUOUS | typeof SCHEDULE_SPLIT;
export type WorkingHoursMode = "weekly" | "same_every_day";

export const WEEK_DAYS = [
  { day: "saturday", label: "شنبه" },
  { day: "sunday", label: "یکشنبه" },
  { day: "monday", label: "دوشنبه" },
  { day: "tuesday", label: "سه‌شنبه" },
  { day: "wednesday", label: "چهارشنبه" },
  { day: "thursday", label: "پنج‌شنبه" },
  { day: "friday", label: "جمعه" },
] as const;

export const DAY_ORDER: string[] = WEEK_DAYS.map((item) => item.day);

export interface HoursDay {
  day: string;
  dayLabel?: string;
  isClosed: boolean;
  scheduleType: ScheduleType;
  openTime: string | null;
  closeTime: string | null;
  morningOpen: string | null;
  morningClose: string | null;
  afternoonOpen: string | null;
  afternoonClose: string | null;
}

export interface WorkingHours {
  mode: WorkingHoursMode;
  scheduleType: ScheduleType;
  timezone: string;
  days: HoursDay[];
  openTime?: string | null;
  closeTime?: string | null;
  morningOpen?: string | null;
  morningClose?: string | null;
  afternoonOpen?: string | null;
  afternoonClose?: string | null;
}

export interface TimeRange {
  open: string;
  close: string;
}

export interface HoursState {
  sameEveryDay: boolean;
  globalScheduleType: ScheduleType;
  globalContinuous: TimeRange;
  globalMorning: TimeRange;
  globalAfternoon: TimeRange;
  days: HoursDay[];
}

export interface HoursStatus {
  isOpen: boolean;
  closeLabel?: string;
  closedLabel?: string;
  openLabel?: string | null;
}

export const AFTERNOON_DEFAULT: TimeRange = { open: "17:00", close: "22:00" };
export const MORNING_DEFAULT: TimeRange = { open: "08:00", close: "12:00" };
export const CONTINUOUS_DEFAULT: TimeRange = { open: "08:00", close: "22:00" };

function createDayEntry(day: string, overrides: Partial<HoursDay> = {}): HoursDay {
  const isFriday = day === "friday";
  return {
    day,
    isClosed: isFriday,
    scheduleType: SCHEDULE_CONTINUOUS,
    openTime: isFriday ? null : CONTINUOUS_DEFAULT.open,
    closeTime: isFriday ? null : CONTINUOUS_DEFAULT.close,
    morningOpen: null,
    morningClose: null,
    afternoonOpen: null,
    afternoonClose: null,
    ...overrides,
  };
}

function createDefaultSaturday(): HoursDay {
  return createDayEntry("saturday", {
    isClosed: false,
    scheduleType: SCHEDULE_SPLIT,
    openTime: null,
    closeTime: null,
    morningOpen: MORNING_DEFAULT.open,
    morningClose: MORNING_DEFAULT.close,
    afternoonOpen: AFTERNOON_DEFAULT.open,
    afternoonClose: AFTERNOON_DEFAULT.close,
  });
}

export const DEFAULT_WEEKLY_DAYS = WEEK_DAYS.map(({ day }) => {
  if (day === "friday") return createDayEntry("friday");
  if (day === "saturday") return createDefaultSaturday();
  return createDayEntry(day, { isClosed: false });
});

export function dayToPeriods(day: HoursDay | null | undefined): TimeRange[] {
  if (!day || day.isClosed) return [];
  if (day.scheduleType === SCHEDULE_SPLIT) {
    const periods: TimeRange[] = [];
    if (day.morningOpen && day.morningClose) {
      periods.push({ open: day.morningOpen, close: day.morningClose });
    }
    if (day.afternoonOpen && day.afternoonClose) {
      periods.push({ open: day.afternoonOpen, close: day.afternoonClose });
    }
    return periods;
  }
  if (day.openTime && day.closeTime) {
    return [{ open: day.openTime, close: day.closeTime }];
  }
  return [];
}

export function periodsToDayFields(
  dayKey: string,
  periods: TimeRange[],
  isClosed = false,
): HoursDay {
  if (isClosed || periods.length === 0) {
    return createDayEntry(dayKey, { isClosed: true });
  }
  if (periods.length >= 2) {
    return createDayEntry(dayKey, {
      isClosed: false,
      scheduleType: SCHEDULE_SPLIT,
      openTime: null,
      closeTime: null,
      morningOpen: periods[0].open,
      morningClose: periods[0].close,
      afternoonOpen: periods[1].open,
      afternoonClose: periods[1].close,
    });
  }
  return createDayEntry(dayKey, {
    isClosed: false,
    scheduleType: SCHEDULE_CONTINUOUS,
    openTime: periods[0].open,
    closeTime: periods[0].close,
  });
}

export function createDefaultHoursState(): HoursState {
  return {
    sameEveryDay: false,
    globalScheduleType: SCHEDULE_CONTINUOUS,
    globalContinuous: { ...CONTINUOUS_DEFAULT },
    globalMorning: { ...MORNING_DEFAULT },
    globalAfternoon: { ...AFTERNOON_DEFAULT },
    days: DEFAULT_WEEKLY_DAYS.map((day) => ({ ...day })),
  };
}

function normalizeDayFromApi(day: HoursDay): HoursDay {
  if (day.isClosed) {
    return createDayEntry(day.day, {
      isClosed: true,
      scheduleType:
        day.scheduleType === SCHEDULE_SPLIT ? SCHEDULE_SPLIT : SCHEDULE_CONTINUOUS,
    });
  }
  if (day.scheduleType === SCHEDULE_SPLIT || (day.morningOpen && day.afternoonOpen)) {
    return createDayEntry(day.day, {
      isClosed: false,
      scheduleType: SCHEDULE_SPLIT,
      morningOpen: day.morningOpen || MORNING_DEFAULT.open,
      morningClose: day.morningClose || MORNING_DEFAULT.close,
      afternoonOpen: day.afternoonOpen || AFTERNOON_DEFAULT.open,
      afternoonClose: day.afternoonClose || AFTERNOON_DEFAULT.close,
      openTime: null,
      closeTime: null,
    });
  }
  return createDayEntry(day.day, {
    isClosed: false,
    scheduleType: SCHEDULE_CONTINUOUS,
    openTime: day.openTime || CONTINUOUS_DEFAULT.open,
    closeTime: day.closeTime || CONTINUOUS_DEFAULT.close,
  });
}

function globalFieldsFromDay(day: HoursDay) {
  if (day.scheduleType === SCHEDULE_SPLIT) {
    return {
      globalScheduleType: SCHEDULE_SPLIT as ScheduleType,
      globalMorning: {
        open: day.morningOpen || MORNING_DEFAULT.open,
        close: day.morningClose || MORNING_DEFAULT.close,
      },
      globalAfternoon: {
        open: day.afternoonOpen || AFTERNOON_DEFAULT.open,
        close: day.afternoonClose || AFTERNOON_DEFAULT.close,
      },
      globalContinuous: { ...CONTINUOUS_DEFAULT },
    };
  }
  return {
    globalScheduleType: SCHEDULE_CONTINUOUS as ScheduleType,
    globalContinuous: {
      open: day.openTime || CONTINUOUS_DEFAULT.open,
      close: day.closeTime || CONTINUOUS_DEFAULT.close,
    },
    globalMorning: { ...MORNING_DEFAULT },
    globalAfternoon: { ...AFTERNOON_DEFAULT },
  };
}

export function parseWorkingHours(workingHours?: WorkingHours | null): HoursState {
  if (!workingHours?.days?.length) {
    return createDefaultHoursState();
  }

  const days = workingHours.days.map(normalizeDayFromApi);
  const filledDays = WEEK_DAYS.map(({ day }) => {
    const entry = days.find((item) => item.day === day);
    return entry ? { ...entry } : createDayEntry(day, { isClosed: true });
  });

  const sameEveryDay = (workingHours.mode || "weekly") === "same_every_day";
  const templateDay = filledDays.find((day) => !day.isClosed) || filledDays[0];

  return {
    sameEveryDay,
    ...globalFieldsFromDay(templateDay),
    days: filledDays,
  };
}

function buildDayPayload(day: HoursDay) {
  const payload: Record<string, unknown> = {
    day: day.day,
    isClosed: day.isClosed,
    scheduleType: day.scheduleType || SCHEDULE_CONTINUOUS,
  };
  if (day.isClosed) return payload;
  if (day.scheduleType === SCHEDULE_SPLIT) {
    return {
      ...payload,
      morningOpen: day.morningOpen,
      morningClose: day.morningClose,
      afternoonOpen: day.afternoonOpen,
      afternoonClose: day.afternoonClose,
    };
  }
  return {
    ...payload,
    openTime: day.openTime,
    closeTime: day.closeTime,
  };
}

function globalTemplateFromState(state: HoursState): HoursDay {
  if (state.globalScheduleType === SCHEDULE_SPLIT) {
    return periodsToDayFields(
      "saturday",
      [state.globalMorning, state.globalAfternoon],
      false,
    );
  }
  return periodsToDayFields("saturday", [state.globalContinuous], false);
}

function weeklyDaysFromState(state: HoursState): HoursDay[] {
  return WEEK_DAYS.map(({ day }) => {
    const entry = state.days.find((item) => item.day === day);
    return entry ? { ...entry } : createDayEntry(day, { isClosed: true });
  });
}

export function buildWorkingHoursPayload(state: HoursState) {
  if (state.sameEveryDay) {
    if (state.globalScheduleType === SCHEDULE_SPLIT) {
      return {
        mode: "same_every_day",
        scheduleType: SCHEDULE_SPLIT,
        morningOpen: state.globalMorning.open,
        morningClose: state.globalMorning.close,
        afternoonOpen: state.globalAfternoon.open,
        afternoonClose: state.globalAfternoon.close,
      };
    }
    return {
      mode: "same_every_day",
      scheduleType: SCHEDULE_CONTINUOUS,
      openTime: state.globalContinuous.open,
      closeTime: state.globalContinuous.close,
    };
  }
  return {
    mode: "weekly",
    days: weeklyDaysFromState(state).map(buildDayPayload),
  };
}

/** Applies the "same every day" switch transition to the editor state. */
export function toggleSameEveryDay(prev: HoursState, checked: boolean): HoursState {
  if (checked) {
    const templateDay = prev.days.find((day) => !day.isClosed) || prev.days[0];
    return {
      ...prev,
      sameEveryDay: true,
      ...globalFieldsFromDay(templateDay),
    };
  }
  const template = globalTemplateFromState(prev);
  return {
    ...prev,
    sameEveryDay: false,
    days: WEEK_DAYS.map(({ day }) => {
      if (day === "friday") return createDayEntry("friday", { isClosed: true });
      return { ...template, day };
    }),
  };
}

export function switchDayScheduleType(day: HoursDay, scheduleType: ScheduleType): HoursDay {
  if (scheduleType === SCHEDULE_SPLIT) {
    return periodsToDayFields(
      day.day,
      [
        {
          open: day.openTime || day.morningOpen || MORNING_DEFAULT.open,
          close: day.closeTime || day.morningClose || MORNING_DEFAULT.close,
        },
        {
          open: day.afternoonOpen || AFTERNOON_DEFAULT.open,
          close: day.afternoonClose || AFTERNOON_DEFAULT.close,
        },
      ],
      false,
    );
  }
  const periods = dayToPeriods(day);
  return periodsToDayFields(day.day, [periods[0] || CONTINUOUS_DEFAULT], false);
}

export function formatDayHoursLabel(day: HoursDay): string {
  if (day.isClosed) return "تعطیل";
  const periods = dayToPeriods(day);
  if (periods.length >= 2) {
    return periods
      .map((period, index) => {
        const label = index === 0 ? "صبح" : "عصر";
        return `${label} ${period.open}–${period.close}`;
      })
      .join(" · ");
  }
  if (periods.length === 1) {
    return `${periods[0].open} – ${periods[0].close}`;
  }
  return "—";
}

export function summarizeHoursState(state: HoursState): string {
  if (state.sameEveryDay) {
    const day =
      state.globalScheduleType === SCHEDULE_SPLIT
        ? periodsToDayFields("saturday", [state.globalMorning, state.globalAfternoon])
        : periodsToDayFields("saturday", [state.globalContinuous]);
    const periods = dayToPeriods(day);
    if (!periods.length) return "";
    return `هر روز ${periods.map((period) => `${period.open} تا ${period.close}`).join(" و ")}`;
  }
  const openDays = weeklyDaysFromState(state).filter((day) => dayToPeriods(day).length > 0);
  if (!openDays.length) return "";
  const formatPeriods = (day: HoursDay) =>
    dayToPeriods(day)
      .map((period) => `${period.open} تا ${period.close}`)
      .join(" و ");
  const first = openDays[0];
  const last = openDays[openDays.length - 1];
  const firstLabel = WEEK_DAYS.find((item) => item.day === first.day)?.label ?? first.day;
  const lastLabel = WEEK_DAYS.find((item) => item.day === last.day)?.label ?? last.day;
  const firstPeriods = formatPeriods(first);
  if (openDays.length === 7 && openDays.every((day) => formatPeriods(day) === firstPeriods)) {
    return `هر روز ${firstPeriods}`;
  }
  return `${firstLabel} تا ${lastLabel} ${firstPeriods}`;
}

function getTehranDateTime() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Tehran",
      weekday: "long",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .formatToParts(new Date())
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value] as const),
  );

  const weekday = parts.weekday?.toLowerCase();
  const hour = Number.parseInt(parts.hour, 10);
  const minute = Number.parseInt(parts.minute, 10);

  return { weekday, nowMinutes: hour * 60 + minute };
}

function parseTimeMinutes(value: string | null | undefined): number | null {
  if (!value) return null;
  const [hours, minutes] = String(value).split(":").map(Number);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return null;
  return hours * 60 + minutes;
}

function isOpenInPeriod(nowMinutes: number, openTime: string, closeTime: string) {
  const open = parseTimeMinutes(openTime);
  const close = parseTimeMinutes(closeTime);
  if (open == null || close == null) return false;
  if (close <= open) {
    return nowMinutes >= open || nowMinutes < close;
  }
  return nowMinutes >= open && nowMinutes < close;
}

function minutesUntilPeriodEnd(nowMinutes: number, openMin: number, closeMin: number) {
  if (closeMin > openMin) {
    return closeMin - nowMinutes;
  }
  if (nowMinutes >= openMin) {
    return 24 * 60 - nowMinutes + closeMin;
  }
  return closeMin - nowMinutes;
}

function formatHoursLabel(totalMinutes: number) {
  const hours = Math.max(1, Math.ceil(totalMinutes / 60));
  return `${toFa(hours)} ساعت`;
}

export function getTodayDayKey(): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tehran",
    weekday: "long",
  })
    .format(new Date())
    .toLowerCase();
}

export function getBusinessHoursStatus(days: HoursDay[] | null | undefined): HoursStatus | null {
  if (!days?.length) return null;

  const { weekday, nowMinutes } = getTehranDateTime();
  const todayIndex = weekday ? DAY_ORDER.indexOf(weekday) : -1;
  if (todayIndex < 0) return null;

  let earliestOpenInMinutes: number | null = null;
  const considerOpen = (minutesUntilOpen: number) => {
    if (minutesUntilOpen < 0) return;
    if (earliestOpenInMinutes == null || minutesUntilOpen < earliestOpenInMinutes) {
      earliestOpenInMinutes = minutesUntilOpen;
    }
  };

  for (let offset = 0; offset < 7; offset += 1) {
    const dayKey = DAY_ORDER[(todayIndex + offset) % 7];
    const day = days.find((entry) => entry.day === dayKey);
    if (!day || day.isClosed) continue;

    const periods = dayToPeriods(day)
      .map((period) => ({
        openMin: parseTimeMinutes(period.open),
        closeMin: parseTimeMinutes(period.close),
        open: period.open,
        close: period.close,
      }))
      .filter(
        (period): period is { openMin: number; closeMin: number; open: string; close: string } =>
          period.openMin != null && period.closeMin != null,
      )
      .sort((a, b) => a.openMin - b.openMin);

    for (const period of periods) {
      const { openMin, closeMin, open, close } = period;
      if (offset === 0 && isOpenInPeriod(nowMinutes, open, close)) {
        const untilClose = minutesUntilPeriodEnd(nowMinutes, openMin, closeMin);
        return {
          isOpen: true,
          closeLabel: `باز تا ${formatHoursLabel(untilClose)} دیگه`,
        };
      }
      if (offset === 0) {
        if (nowMinutes < openMin) {
          considerOpen(openMin - nowMinutes);
        }
      } else {
        considerOpen(offset * 24 * 60 + openMin - nowMinutes);
      }
    }

    if (offset === 0 && periods.length > 1) {
      for (let index = 0; index < periods.length - 1; index += 1) {
        const endOfCurrent = periods[index].closeMin;
        const startOfNext = periods[index + 1].openMin;
        if (nowMinutes >= endOfCurrent && nowMinutes < startOfNext) {
          considerOpen(startOfNext - nowMinutes);
        }
      }
    }
  }

  if (earliestOpenInMinutes != null) {
    return {
      isOpen: false,
      closedLabel: "بسته",
      openLabel: `شروع به کار، ${formatHoursLabel(earliestOpenInMinutes)} دیگه`,
    };
  }

  return { isOpen: false, closedLabel: "بسته", openLabel: null };
}
