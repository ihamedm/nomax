import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildWorkingHoursPayload,
  createDefaultHoursState,
  dayToPeriods,
  getBusinessHoursStatus,
  parseWorkingHours,
  summarizeHoursState,
  type WorkingHours,
} from "@/features/business/hours/hours";

afterEach(() => {
  vi.useRealTimers();
});

describe("business hours", () => {
  it("parses a stored weekly schedule and keeps per-day hours", () => {
    const stored: WorkingHours = {
      mode: "weekly",
      scheduleType: "continuous",
      timezone: "Asia/Tehran",
      days: [
        {
          day: "saturday",
          dayLabel: "شنبه",
          isClosed: false,
          scheduleType: "split",
          openTime: null,
          closeTime: null,
          morningOpen: "09:00",
          morningClose: "13:00",
          afternoonOpen: "16:00",
          afternoonClose: "21:00",
        },
        {
          day: "friday",
          dayLabel: "جمعه",
          isClosed: true,
          scheduleType: "continuous",
          openTime: null,
          closeTime: null,
          morningOpen: null,
          morningClose: null,
          afternoonOpen: null,
          afternoonClose: null,
        },
      ],
    };

    const state = parseWorkingHours(stored);
    expect(state.sameEveryDay).toBe(false);
    const saturday = state.days.find((day) => day.day === "saturday");
    expect(saturday?.scheduleType).toBe("split");
    expect(saturday && dayToPeriods(saturday)).toEqual([
      { open: "09:00", close: "13:00" },
      { open: "16:00", close: "21:00" },
    ]);
    expect(state.days.find((day) => day.day === "friday")?.isClosed).toBe(true);
  });

  it("falls back to defaults when no hours are stored", () => {
    const state = parseWorkingHours(null);
    expect(state.days).toHaveLength(7);
    expect(state.days.find((day) => day.day === "friday")?.isClosed).toBe(true);
  });

  it("builds a same-every-day split payload", () => {
    const state = createDefaultHoursState();
    state.sameEveryDay = true;
    state.globalScheduleType = "split";
    state.globalMorning = { open: "08:00", close: "12:00" };
    state.globalAfternoon = { open: "17:00", close: "22:00" };

    expect(buildWorkingHoursPayload(state)).toEqual({
      mode: "same_every_day",
      scheduleType: "split",
      morningOpen: "08:00",
      morningClose: "12:00",
      afternoonOpen: "17:00",
      afternoonClose: "22:00",
    });
    expect(summarizeHoursState(state)).toBe("هر روز 08:00 تا 12:00 و 17:00 تا 22:00");
  });

  it("builds a weekly payload with all seven days", () => {
    const state = createDefaultHoursState();
    const payload = buildWorkingHoursPayload(state) as {
      mode: string;
      days: Array<{ day: string }>;
    };
    expect(payload.mode).toBe("weekly");
    expect(payload.days.map((day) => day.day)).toEqual([
      "saturday",
      "sunday",
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
    ]);
  });

  it("reports open and upcoming status in Tehran time", () => {
    vi.useFakeTimers();
    // Saturday 10:00 in Tehran (UTC+3:30).
    vi.setSystemTime(new Date("2026-12-19T06:30:00Z"));
    const days = createDefaultHoursState().days;
    const status = getBusinessHoursStatus(days);
    expect(status?.isOpen).toBe(true);
    expect(status?.closeLabel).toContain("باز تا");
  });

  it("reports closed on Friday and the next opening", () => {
    vi.useFakeTimers();
    // Friday 10:00 in Tehran.
    vi.setSystemTime(new Date("2026-12-18T06:30:00Z"));
    const days = createDefaultHoursState().days;
    const status = getBusinessHoursStatus(days);
    expect(status?.isOpen).toBe(false);
    expect(status?.openLabel).toContain("شروع به کار");
  });
});
