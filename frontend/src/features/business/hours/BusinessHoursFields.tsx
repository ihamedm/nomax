import { cn } from "@/lib/cn";

import {
  AFTERNOON_DEFAULT,
  CONTINUOUS_DEFAULT,
  MORNING_DEFAULT,
  SCHEDULE_CONTINUOUS,
  SCHEDULE_SPLIT,
  WEEK_DAYS,
  periodsToDayFields,
  switchDayScheduleType,
  toggleSameEveryDay,
  type HoursDay,
  type HoursState,
  type ScheduleType,
} from "./hours";

export function BusinessHoursFields({
  value,
  onChange,
}: {
  value: HoursState;
  onChange: (updater: (prev: HoursState) => HoursState) => void;
}) {
  const setSameEveryDay = (checked: boolean) => {
    onChange((prev) => toggleSameEveryDay(prev, checked));
  };

  const updateDay = (dayKey: string, nextDay: HoursDay) => {
    onChange((prev) => ({
      ...prev,
      days: prev.days.map((day) => (day.day === dayKey ? nextDay : day)),
    }));
  };

  const patchValue = (patch: Partial<HoursState>) => {
    onChange((prev) => ({ ...prev, ...patch }));
  };

  return (
    <div className="space-y-2.5">
      <div className={HOURS_CARD_CLASS}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-slate-700">هر روز مثل هم (جمعه تعطیل)</span>
          <ToggleSwitch
            checked={value.sameEveryDay}
            onChange={setSameEveryDay}
            ariaLabel="هر روز مثل هم"
          />
        </div>
        {value.sameEveryDay ? <GlobalHoursEditor value={value} onChange={patchValue} /> : null}
      </div>

      {!value.sameEveryDay ? (
        <div className="space-y-2">
          {value.days.map((day) => {
            const meta = WEEK_DAYS.find((item) => item.day === day.day);
            return (
              <DayHoursRow
                key={day.day}
                day={day}
                label={meta?.label ?? day.day}
                onChange={(nextDay) => updateDay(day.day, nextDay)}
              />
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

const HOURS_CARD_CLASS = "rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5";
const HOURS_CARD_CLOSED_CLASS = "border-dashed border-brand-300 bg-slate-50 opacity-90";

function TimeInput({
  value,
  onChange,
  disabled,
}: {
  value: string | null;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <input
      type="time"
      dir="ltr"
      step={60}
      value={value || ""}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs tabular-nums text-slate-800 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 disabled:cursor-not-allowed disabled:opacity-50"
    />
  );
}

function TimeRangeRow({
  open,
  close,
  onOpenChange,
  onCloseChange,
  disabled,
  label,
}: {
  open: string;
  close: string;
  onOpenChange: (value: string) => void;
  onCloseChange: (value: string) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <div className="flex items-center gap-1.5">
      {label ? (
        <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
          {label}
        </span>
      ) : null}
      <TimeInput value={open} onChange={onOpenChange} disabled={disabled} />
      <span className="shrink-0 text-[11px] text-slate-400">تا</span>
      <TimeInput value={close} onChange={onCloseChange} disabled={disabled} />
    </div>
  );
}

function ToggleSwitch({
  checked,
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={cn(
        "flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition-colors",
        checked ? "border-brand-600 bg-brand-600" : "border-slate-300 bg-slate-200",
      )}
    >
      <span
        className={cn(
          "h-4 w-4 shrink-0 rounded-full bg-white shadow-sm transition-all",
          checked ? "ms-0" : "ms-auto",
        )}
      />
    </button>
  );
}

function ScheduleTypeTabs({
  value,
  onChange,
}: {
  value: ScheduleType;
  onChange: (value: ScheduleType) => void;
}) {
  const tabs: Array<{ id: ScheduleType; label: string }> = [
    { id: SCHEDULE_CONTINUOUS, label: "یکسره" },
    { id: SCHEDULE_SPLIT, label: "صبح و عصر" },
  ];
  return (
    <div className="flex gap-0.5 rounded-lg bg-slate-100 p-0.5">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
          className={cn(
            "rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors",
            value === tab.id
              ? "bg-brand-600 text-white shadow-xs"
              : "text-slate-500 hover:text-slate-700",
          )}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

function HoursFieldsEditor({
  scheduleType,
  day,
  onChange,
}: {
  scheduleType: ScheduleType;
  day: Partial<
    Pick<
      HoursDay,
      | "openTime"
      | "closeTime"
      | "morningOpen"
      | "morningClose"
      | "afternoonOpen"
      | "afternoonClose"
    >
  >;
  onChange: (patch: Partial<HoursDay>) => void;
}) {
  if (scheduleType === SCHEDULE_SPLIT) {
    return (
      <div className="space-y-2">
        <TimeRangeRow
          label="صبح"
          open={day.morningOpen || MORNING_DEFAULT.open}
          close={day.morningClose || MORNING_DEFAULT.close}
          onOpenChange={(morningOpen) => onChange({ morningOpen })}
          onCloseChange={(morningClose) => onChange({ morningClose })}
        />
        <TimeRangeRow
          label="عصر"
          open={day.afternoonOpen || AFTERNOON_DEFAULT.open}
          close={day.afternoonClose || AFTERNOON_DEFAULT.close}
          onOpenChange={(afternoonOpen) => onChange({ afternoonOpen })}
          onCloseChange={(afternoonClose) => onChange({ afternoonClose })}
        />
      </div>
    );
  }

  return (
    <TimeRangeRow
      open={day.openTime || CONTINUOUS_DEFAULT.open}
      close={day.closeTime || CONTINUOUS_DEFAULT.close}
      onOpenChange={(openTime) => onChange({ openTime })}
      onCloseChange={(closeTime) => onChange({ closeTime })}
    />
  );
}

function DayHoursRow({
  day,
  label,
  onChange,
}: {
  day: HoursDay;
  label: string;
  onChange: (day: HoursDay) => void;
}) {
  const isOpen = !day.isClosed;
  const scheduleType =
    day.scheduleType === SCHEDULE_SPLIT ? SCHEDULE_SPLIT : SCHEDULE_CONTINUOUS;

  const setOpen = (open: boolean) => {
    if (!open) {
      onChange(periodsToDayFields(day.day, [], true));
      return;
    }
    onChange(switchDayScheduleType({ ...day, isClosed: false }, scheduleType));
  };

  return (
    <div className={cn(HOURS_CARD_CLASS, !isOpen && HOURS_CARD_CLOSED_CLASS)}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span
            className={cn(
              "text-xs font-bold",
              !isOpen && "font-medium text-slate-400",
            )}
          >
            {label}
          </span>
          {isOpen ? (
            <ScheduleTypeTabs
              value={scheduleType}
              onChange={(nextType) => onChange(switchDayScheduleType(day, nextType))}
            />
          ) : (
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-400">
              تعطیل
            </span>
          )}
        </div>
        <ToggleSwitch checked={isOpen} onChange={setOpen} ariaLabel={`${label} باز است`} />
      </div>

      {isOpen ? (
        <div className="mt-2 border-t border-slate-200/70 pt-2">
          <HoursFieldsEditor
            scheduleType={scheduleType}
            day={day}
            onChange={(patch) => onChange({ ...day, ...patch })}
          />
        </div>
      ) : null}
    </div>
  );
}

function GlobalHoursEditor({
  value,
  onChange,
}: {
  value: HoursState;
  onChange: (patch: Partial<HoursState>) => void;
}) {
  const scheduleType =
    value.globalScheduleType === SCHEDULE_SPLIT ? SCHEDULE_SPLIT : SCHEDULE_CONTINUOUS;

  const globalDayShape =
    scheduleType === SCHEDULE_SPLIT
      ? {
          morningOpen: value.globalMorning.open,
          morningClose: value.globalMorning.close,
          afternoonOpen: value.globalAfternoon.open,
          afternoonClose: value.globalAfternoon.close,
        }
      : {
          openTime: value.globalContinuous.open,
          closeTime: value.globalContinuous.close,
        };

  const patchGlobal = (patch: Partial<HoursDay>) => {
    if (scheduleType === SCHEDULE_SPLIT) {
      onChange({
        globalMorning: {
          open: patch.morningOpen ?? value.globalMorning.open,
          close: patch.morningClose ?? value.globalMorning.close,
        },
        globalAfternoon: {
          open: patch.afternoonOpen ?? value.globalAfternoon.open,
          close: patch.afternoonClose ?? value.globalAfternoon.close,
        },
      });
      return;
    }
    onChange({
      globalContinuous: {
        open: patch.openTime ?? value.globalContinuous.open,
        close: patch.closeTime ?? value.globalContinuous.close,
      },
    });
  };

  return (
    <div className="mt-2 space-y-2 border-t border-slate-200/70 pt-2">
      <ScheduleTypeTabs
        value={scheduleType}
        onChange={(globalScheduleType) => onChange({ globalScheduleType })}
      />
      <HoursFieldsEditor
        scheduleType={scheduleType}
        day={globalDayShape}
        onChange={patchGlobal}
      />
    </div>
  );
}
