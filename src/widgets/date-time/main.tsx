import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "../../shared/base.css";
import "./date-time-widget.css";
import "./clock-styles.css";
import { WidgetShell } from "../../shared/WidgetShell";
import { AnalogClock, DialClock, FlipClock, LcdClock, RollerClock, VinylClock } from "./ClockStyles";

type DateTimeClockMode =
  | "digital"
  | "verticalClock"
  | "percentageComplete"
  | "flipClock"
  | "analogClock"
  | "lcdClock"
  | "rollerClock"
  | "dialClock"
  | "vinylClock";
type DateTimeFormat = "twentyFourHour" | "twelveHour";
type DateTimeDateMode = "hidden" | "long" | "short";
type DateTimeDateOrder = "DMY" | "MDY" | "YMD";
type DateTimeShortSeparator = "dash" | "dots" | "gaps" | "slashes";

type DateTimeSettings = {
  clockMode: DateTimeClockMode;
  timeFormat: DateTimeFormat;
  showSeconds: boolean;
  padHour: boolean;
  dateMode: DateTimeDateMode;
  dateOrder: DateTimeDateOrder;
  shortSeparator: DateTimeShortSeparator;
  showWeekday: boolean;
  showOrdinalDay: boolean;
  showWeekNumber: boolean;
  padDate: boolean;
  timezone: string;
  hourColor: string;
  minuteColor: string;
  secondColor: string;
  hwUseCustomColors: boolean;
  hwPrimaryColor: string;
  hwSecondaryColor: string;
  hwAccentColor: string;
};

const defaultSettings: DateTimeSettings = {
  clockMode: "verticalClock",
  timeFormat: "twentyFourHour",
  showSeconds: true,
  padHour: true,
  dateMode: "long",
  dateOrder: "DMY",
  shortSeparator: "dots",
  showWeekday: true,
  showOrdinalDay: true,
  showWeekNumber: false,
  padDate: true,
  timezone: "auto",
  hourColor: "#f8fafc",
  minuteColor: "#7dd3fc",
  secondColor: "#fde68a",
  hwUseCustomColors: false,
  hwPrimaryColor: "#f97316",
  hwSecondaryColor: "#18181b",
  hwAccentColor: "#f8fafc"
};

type HardwareColorMeta = {
  labels: [string, string, string];
  defaults: [string, string, string];
};

const HARDWARE_COLOR_META: Partial<Record<DateTimeClockMode, HardwareColorMeta>> = {
  flipClock: { labels: ["Shell", "Flap", "Digits"], defaults: ["#f97316", "#1f1f23", "#f8fafc"] },
  analogClock: { labels: ["Shell", "Dial", "Second"], defaults: ["#18181b", "#18181b", "#fbbf24"] },
  lcdClock: { labels: ["Bezel", "Screen", "Digits"], defaults: ["#e2e8f0", "#b8d0e2", "#0f172a"] },
  rollerClock: { labels: ["Shell", "Window", "Needle"], defaults: ["#f5f0dc", "#356164", "#dc2626"] },
  dialClock: { labels: ["Shell", "Dial", "Pivot"], defaults: ["#f1f5f9", "#09090b", "#2563eb"] },
  vinylClock: { labels: ["Plate", "Disc", "Label"], defaults: ["#f1f5f9", "#18181b", "#b91c1c"] }
};

const separators: Record<DateTimeShortSeparator, string> = {
  dash: "-",
  dots: ".",
  gaps: " ",
  slashes: "/"
};

type ColorSettingKey = "hourColor" | "minuteColor" | "secondColor";

const clockColorSettings: Array<{ key: ColorSettingKey; label: string }> = [
  { key: "hourColor", label: "Hour" },
  { key: "minuteColor", label: "Minute" },
  { key: "secondColor", label: "Second" }
];

const clockColorPalette = [
  "#f8fafc", "#e2e8f0", "#94a3b8", "#475569", "#1e293b", "#020617",
  "#fee2e2", "#fecaca", "#f87171", "#ef4444", "#b91c1c", "#7f1d1d",
  "#ffedd5", "#fed7aa", "#fb923c", "#f97316", "#c2410c", "#7c2d12",
  "#fef3c7", "#fde68a", "#fbbf24", "#f59e0b", "#b45309", "#78350f",
  "#dcfce7", "#bbf7d0", "#4ade80", "#22c55e", "#15803d", "#14532d",
  "#ccfbf1", "#99f6e4", "#2dd4bf", "#14b8a6", "#0f766e", "#134e4a",
  "#e0f2fe", "#bae6fd", "#38bdf8", "#0ea5e9", "#0369a1", "#0c4a6e",
  "#dbeafe", "#bfdbfe", "#60a5fa", "#3b82f6", "#1d4ed8", "#1e3a8a",
  "#ede9fe", "#ddd6fe", "#a78bfa", "#8b5cf6", "#6d28d9", "#4c1d95",
  "#fce7f3", "#fbcfe8", "#f472b6", "#ec4899", "#be185d", "#831843"
];

const HARDWARE_MODES = new Set<DateTimeClockMode>([
  "flipClock",
  "analogClock",
  "lcdClock",
  "rollerClock",
  "dialClock",
  "vinylClock"
]);

function DateTimeWidget({ settings }: { settings: DateTimeSettings }) {
  const now = useCurrentDate(settings);
  const timeParts = getTimeParts(now, settings);
  const rawTime = getRawTime(now, settings.timezone);
  const dateParts = getDateParts(now, settings);
  const weekText = settings.showWeekNumber ? `Week ${getIsoWeekNumber(now, settings.timezone)}` : null;

  const customColors = settings.hwUseCustomColors
    ? {
        primary: settings.hwPrimaryColor,
        secondary: settings.hwSecondaryColor,
        accent: settings.hwAccentColor
      }
    : null;

  const visualProps = {
    hour: timeParts.hour,
    minute: timeParts.minute,
    second: timeParts.second,
    period: timeParts.period,
    isTwelveHour: settings.timeFormat === "twelveHour",
    showSeconds: settings.showSeconds,
    hourColor: settings.hourColor,
    minuteColor: settings.minuteColor,
    secondColor: settings.secondColor,
    rawHour24: rawTime.hour24,
    rawMinute: rawTime.minute,
    rawSecond: rawTime.second,
    accessibleLabel: timeParts.accessibleLabel,
    customColors
  };

  return (
    <section className="date-time-widget widget-surface" aria-label="Date and time">
      {HARDWARE_MODES.has(settings.clockMode) ? (
        <div className="clk-stage">
          {settings.clockMode === "flipClock" ? (
            <FlipClock {...visualProps} />
          ) : settings.clockMode === "analogClock" ? (
            <AnalogClock {...visualProps} />
          ) : settings.clockMode === "lcdClock" ? (
            <LcdClock {...visualProps} />
          ) : settings.clockMode === "rollerClock" ? (
            <RollerClock {...visualProps} />
          ) : settings.clockMode === "dialClock" ? (
            <DialClock {...visualProps} />
          ) : (
            <VinylClock {...visualProps} />
          )}
        </div>
      ) : settings.clockMode === "percentageComplete" ? (
        <div className="date-time-percentage" aria-label={`${getDayPercent(now, settings.timezone)}% of today complete`}>
          <strong style={{ color: settings.hourColor }}>{getDayPercent(now, settings.timezone)}%</strong>
          <span>
            <span style={{ color: settings.minuteColor }}>day</span>{" "}
            <span style={{ color: settings.secondColor }}>complete</span>
          </span>
          <div className="date-time-progress-track" aria-hidden="true">
            <div
              className="date-time-progress-fill"
              style={{ width: `${getDayPercent(now, settings.timezone)}%`, background: settings.hourColor }}
            />
          </div>
        </div>
      ) : settings.clockMode === "verticalClock" ? (
        <div
          className={`date-time-vertical${settings.showSeconds || timeParts.period ? " has-sub" : ""}`}
          aria-label={timeParts.accessibleLabel}
        >
          <strong className="date-time-vertical-hour" style={{ color: settings.hourColor }}>
            <span className="date-time-vertical-digit">{timeParts.hour}</span>
          </strong>
          <span className="date-time-vertical-sep" aria-hidden="true">:</span>
          <strong className="date-time-vertical-minute" style={{ color: settings.minuteColor }}>
            <span className="date-time-vertical-digit">{timeParts.minute}</span>
          </strong>
          {settings.showSeconds || timeParts.period ? (
            <div className="date-time-vertical-sub">
              {settings.showSeconds ? (
                <span className="date-time-vertical-seconds" style={{ color: settings.secondColor }}>
                  {timeParts.second}
                </span>
              ) : null}
              {timeParts.period ? <span className="date-time-vertical-period">{timeParts.period}</span> : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div
          className={`date-time-digital${settings.showSeconds ? " has-seconds" : ""}`}
          aria-label={timeParts.accessibleLabel}
        >
          <strong className="date-time-digital-time">
            <span className="date-time-part date-time-hour" style={{ color: settings.hourColor }}>{timeParts.hour}</span>
            <span className="date-time-sep" aria-hidden="true">:</span>
            <span className="date-time-part date-time-minute" style={{ color: settings.minuteColor }}>{timeParts.minute}</span>
            {settings.showSeconds ? (
              <>
                <span className="date-time-sep date-time-sep-sec" aria-hidden="true">:</span>
                <span className="date-time-part date-time-sec" style={{ color: settings.secondColor }}>{timeParts.second}</span>
              </>
            ) : null}
          </strong>
          {timeParts.period ? <span className="date-time-period">{timeParts.period}</span> : null}
        </div>
      )}

      {settings.dateMode !== "hidden" ? (
        <div className="date-time-date-group">
          <div className="date-time-date-row">
            {dateParts.weekday ? <span className="date-time-weekday">{dateParts.weekday}</span> : null}
            {dateParts.date ? <span className="date-time-date-line">{dateParts.date}</span> : null}
          </div>
          {weekText ? <small>{weekText}</small> : null}
        </div>
      ) : null}
    </section>
  );
}

type HardwareColorKey = "hwPrimaryColor" | "hwSecondaryColor" | "hwAccentColor";

function DateTimeSettingsPanel({
  settings,
  updateSettings
}: {
  settings: DateTimeSettings;
  updateSettings: (patch: Partial<DateTimeSettings>) => void;
}) {
  const isHardware = HARDWARE_MODES.has(settings.clockMode);
  const hwMeta = HARDWARE_COLOR_META[settings.clockMode] ?? {
    labels: ["Shell", "Face", "Accent"] as [string, string, string],
    defaults: ["#f97316", "#18181b", "#f8fafc"] as [string, string, string]
  };

  const [activeClassicSlot, setActiveClassicSlot] = useState<ColorSettingKey>("hourColor");
  const [activeHwSlot, setActiveHwSlot] = useState<0 | 1 | 2>(0);

  const hwKeys: [HardwareColorKey, HardwareColorKey, HardwareColorKey] = [
    "hwPrimaryColor",
    "hwSecondaryColor",
    "hwAccentColor"
  ];

  const activeColorValue = isHardware
    ? settings.hwUseCustomColors
      ? settings[hwKeys[activeHwSlot]]
      : hwMeta.defaults[activeHwSlot]
    : settings[activeClassicSlot];

  const activeLabel = isHardware
    ? hwMeta.labels[activeHwSlot]
    : (clockColorSettings.find((s) => s.key === activeClassicSlot)?.label ?? "Clock");

  const [hexDraft, setHexDraft] = useState(activeColorValue);

  useEffect(() => {
    setHexDraft(activeColorValue);
  }, [activeColorValue, settings.clockMode, activeClassicSlot, activeHwSlot]);

  function changeActiveColor(value: string) {
    if (isHardware) {
      const base = settings.hwUseCustomColors
        ? {
            hwPrimaryColor: settings.hwPrimaryColor,
            hwSecondaryColor: settings.hwSecondaryColor,
            hwAccentColor: settings.hwAccentColor
          }
        : {
            hwPrimaryColor: hwMeta.defaults[0],
            hwSecondaryColor: hwMeta.defaults[1],
            hwAccentColor: hwMeta.defaults[2]
          };
      updateSettings({
        hwUseCustomColors: true,
        ...base,
        [hwKeys[activeHwSlot]]: value
      } as Partial<DateTimeSettings>);
      return;
    }
    updateSettings({ [activeClassicSlot]: value } as Partial<DateTimeSettings>);
  }

  function changeHexDraft(value: string) {
    setHexDraft(value);
    if (/^#[0-9a-fA-F]{6}$/.test(value)) {
      changeActiveColor(value);
    }
  }

  function resetHardwareColors() {
    updateSettings({
      hwUseCustomColors: false,
      hwPrimaryColor: hwMeta.defaults[0],
      hwSecondaryColor: hwMeta.defaults[1],
      hwAccentColor: hwMeta.defaults[2]
    });
  }

  function changeClockMode(nextMode: DateTimeClockMode) {
    const nextMeta = HARDWARE_COLOR_META[nextMode];
    if (nextMeta && !settings.hwUseCustomColors) {
      updateSettings({
        clockMode: nextMode,
        hwPrimaryColor: nextMeta.defaults[0],
        hwSecondaryColor: nextMeta.defaults[1],
        hwAccentColor: nextMeta.defaults[2]
      });
      return;
    }
    updateSettings({ clockMode: nextMode });
  }

  return (
    <div className="settings-panel dt-settings">
      <div className="dt-settings-group">
        <strong className="dt-settings-heading">Clock style</strong>
        <label>
          <span>Style</span>
          <select value={settings.clockMode} onChange={(e) => changeClockMode(e.target.value as DateTimeClockMode)}>
            <optgroup label="Classic">
              <option value="digital">Digital</option>
              <option value="verticalClock">Vertical stack</option>
              <option value="percentageComplete">Day progress (%)</option>
            </optgroup>
            <optgroup label="Hardware">
              <option value="flipClock">Retro flip clock</option>
              <option value="analogClock">Braun analog</option>
              <option value="lcdClock">LCD 7-segment</option>
              <option value="rollerClock">Sliding roller</option>
              <option value="dialClock">Rotating dial</option>
              <option value="vinylClock">Vinyl turntable</option>
            </optgroup>
          </select>
        </label>
        <label>
          <span>Time format</span>
          <select value={settings.timeFormat} onChange={(e) => updateSettings({ timeFormat: e.target.value as DateTimeFormat })}>
            <option value="twentyFourHour">24 hour</option>
            <option value="twelveHour">12 hour</option>
          </select>
        </label>
        <label className="context-toggle-row">
          <span>Seconds</span>
          <input checked={settings.showSeconds} onChange={(e) => updateSettings({ showSeconds: e.target.checked })} type="checkbox" />
        </label>
        <label className="context-toggle-row">
          <span>Leading zero</span>
          <input checked={settings.padHour} onChange={(e) => updateSettings({ padHour: e.target.checked })} type="checkbox" />
        </label>
        <label>
          <span>Timezone</span>
          <input
            placeholder="auto (e.g. Asia/Kolkata)"
            spellCheck={false}
            type="text"
            value={settings.timezone}
            onChange={(e) => updateSettings({ timezone: e.target.value || "auto" })}
          />
        </label>
      </div>

      <div className="dt-settings-group">
        <div className="dt-settings-head-row">
          <strong className="dt-settings-heading">Colours</strong>
          {isHardware && settings.hwUseCustomColors ? (
            <button className="dt-reset-btn" onClick={resetHardwareColors} type="button">
              Reset to classic
            </button>
          ) : null}
        </div>
        <div className="date-time-color-row" role="group" aria-label="Clock colours">
          {isHardware
            ? hwMeta.labels.map((label, idx) => {
                const slot = idx as 0 | 1 | 2;
                const swatch = settings.hwUseCustomColors ? settings[hwKeys[slot]] : hwMeta.defaults[slot];
                return (
                  <button
                    aria-label={`Choose ${label.toLowerCase()} colour`}
                    aria-pressed={activeHwSlot === slot}
                    className={`date-time-color-button${activeHwSlot === slot ? " active" : ""}`}
                    key={label}
                    onClick={() => setActiveHwSlot(slot)}
                    type="button"
                  >
                    <span>{label}</span>
                    <span className="date-time-color-swatch" style={{ backgroundColor: swatch }} />
                  </button>
                );
              })
            : clockColorSettings.map((cs) => (
                <button
                  aria-label={`Choose ${cs.label.toLowerCase()} colour`}
                  aria-pressed={activeClassicSlot === cs.key}
                  className={`date-time-color-button${activeClassicSlot === cs.key ? " active" : ""}`}
                  key={cs.key}
                  onClick={() => setActiveClassicSlot(cs.key)}
                  type="button"
                >
                  <span>{cs.label}</span>
                  <span className="date-time-color-swatch" style={{ backgroundColor: settings[cs.key] }} />
                </button>
              ))}
          <div className="date-time-palette" aria-label={`${activeLabel} colour palette`} role="group">
            <div className="date-time-palette-preview">
              <span>{activeLabel} colour</span>
              <strong>{activeColorValue}</strong>
              <i aria-hidden="true" style={{ backgroundColor: activeColorValue }} />
            </div>
            <div className="date-time-palette-grid">
              {clockColorPalette.map((color) => (
                <button
                  aria-label={`Use ${color} for ${activeLabel}`}
                  aria-pressed={activeColorValue.toLowerCase() === color}
                  className="date-time-palette-swatch"
                  data-color={color}
                  key={color}
                  onClick={() => changeActiveColor(color)}
                  style={{ backgroundColor: color }}
                  type="button"
                />
              ))}
            </div>
            <label className="date-time-palette-hex">
              <span>Hex</span>
              <input
                aria-label={`${activeLabel} hex colour`}
                value={hexDraft}
                onChange={(e) => changeHexDraft(e.currentTarget.value)}
                spellCheck={false}
                type="text"
              />
            </label>
          </div>
        </div>
      </div>

      <div className="dt-settings-group">
        <strong className="dt-settings-heading">Date & month</strong>
        <label className="context-toggle-row">
          <span>Show date & month</span>
          <input
            checked={settings.dateMode !== "hidden"}
            onChange={(e) => updateSettings({ dateMode: e.target.checked ? "long" : "hidden" })}
            type="checkbox"
          />
        </label>
        {settings.dateMode !== "hidden" ? (
          <>
            <label>
              <span>Date format</span>
              <select value={settings.dateMode} onChange={(e) => updateSettings({ dateMode: e.target.value as DateTimeDateMode })}>
                <option value="long">Long</option>
                <option value="short">Short</option>
              </select>
            </label>
            <label>
              <span>Date order</span>
              <select value={settings.dateOrder} onChange={(e) => updateSettings({ dateOrder: e.target.value as DateTimeDateOrder })}>
                <option value="DMY">Day month year</option>
                <option value="MDY">Month day year</option>
                <option value="YMD">Year month day</option>
              </select>
            </label>
            {settings.dateMode === "short" ? (
              <label>
                <span>Separator</span>
                <select value={settings.shortSeparator} onChange={(e) => updateSettings({ shortSeparator: e.target.value as DateTimeShortSeparator })}>
                  <option value="dash">Dash</option>
                  <option value="dots">Dots</option>
                  <option value="gaps">Spaces</option>
                  <option value="slashes">Slashes</option>
                </select>
              </label>
            ) : null}
            <label className="context-toggle-row">
              <span>Weekday</span>
              <input checked={settings.showWeekday} onChange={(e) => updateSettings({ showWeekday: e.target.checked })} type="checkbox" />
            </label>
            <label className="context-toggle-row">
              <span>Ordinal day</span>
              <input checked={settings.showOrdinalDay} onChange={(e) => updateSettings({ showOrdinalDay: e.target.checked })} type="checkbox" />
            </label>
            <label className="context-toggle-row">
              <span>Week number</span>
              <input checked={settings.showWeekNumber} onChange={(e) => updateSettings({ showWeekNumber: e.target.checked })} type="checkbox" />
            </label>
            <label className="context-toggle-row">
              <span>Pad date</span>
              <input checked={settings.padDate} onChange={(e) => updateSettings({ padDate: e.target.checked })} type="checkbox" />
            </label>
          </>
        ) : null}
      </div>
    </div>
  );
}

function useCurrentDate(settings: DateTimeSettings) {
  const [now, setNow] = useState(() => new Date());
  const tickToSecond =
    settings.showSeconds ||
    settings.clockMode === "analogClock" ||
    settings.clockMode === "dialClock" ||
    settings.clockMode === "rollerClock" ||
    settings.clockMode === "vinylClock";

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    function scheduleNextTick() {
      setNow(new Date());
      const interval = tickToSecond ? 1000 : 60_000;
      timer = setTimeout(scheduleNextTick, interval - (Date.now() % interval));
    }
    function resync() {
      if (document.visibilityState === "visible") setNow(new Date());
    }
    scheduleNextTick();
    document.addEventListener("visibilitychange", resync);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", resync);
    };
  }, [tickToSecond, settings.timezone]);

  return now;
}

function safeTz(tz: string): string | undefined {
  if (!tz || tz === "auto") return undefined;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return undefined;
  }
}

function getRawTime(now: Date, tz: string): { hour24: number; minute: number; second: number } {
  const timeZone = safeTz(tz);
  const parts = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hour12: false,
    timeZone
  }).formatToParts(now);
  return {
    hour24: Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24,
    minute: Number(parts.find((p) => p.type === "minute")?.value ?? 0),
    second: Number(parts.find((p) => p.type === "second")?.value ?? 0)
  };
}

function getTimeParts(now: Date, settings: DateTimeSettings) {
  const timeZone = safeTz(settings.timezone);
  const parts = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: settings.showSeconds ? "2-digit" : undefined,
    hour12: settings.timeFormat === "twelveHour",
    timeZone
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const rawHour = get("hour");
  const hour = settings.padHour && rawHour.length === 1 ? `0${rawHour}` : rawHour;
  const minute = get("minute");
  const second = get("second");
  const period = get("dayPeriod");
  return {
    hour,
    minute,
    second,
    period,
    accessibleLabel: [hour, minute, settings.showSeconds ? second : null, period].filter(Boolean).join(" ")
  };
}

function getDateParts(now: Date, settings: DateTimeSettings): { weekday: string | null; date: string } {
  const timeZone = safeTz(settings.timezone);
  const weekday = settings.showWeekday ? new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone }).format(now) : null;
  if (settings.dateMode === "short") {
    const parts = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "numeric", year: "numeric", timeZone }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    const pad = (v: string) => (settings.padDate && v.length === 1 ? `0${v}` : v);
    return {
      weekday,
      date: orderDateParts(settings.dateOrder, { day: pad(get("day")), month: pad(get("month")), year: get("year") }).join(
        separators[settings.shortSeparator]
      )
    };
  }
  const dayVal = new Intl.DateTimeFormat("en-US", { day: "numeric", timeZone }).format(now);
  const day = settings.showOrdinalDay ? ordinal(Number(dayVal)) : dayVal;
  const month = new Intl.DateTimeFormat("en-US", { month: "long", timeZone }).format(now);
  const year = new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone }).format(now);
  return {
    weekday,
    date: orderDateParts(settings.dateOrder, { day, month, year }).join(" ")
  };
}

function orderDateParts(order: DateTimeDateOrder, p: { day: string; month: string; year: string }) {
  if (order === "MDY") return [p.month, p.day, p.year];
  if (order === "YMD") return [p.year, p.month, p.day];
  return [p.day, p.month, p.year];
}

function ordinal(value: number) {
  const mod10 = value % 10;
  const mod100 = value % 100;
  if (mod10 === 1 && mod100 !== 11) return `${value}st`;
  if (mod10 === 2 && mod100 !== 12) return `${value}nd`;
  if (mod10 === 3 && mod100 !== 13) return `${value}rd`;
  return `${value}th`;
}

function getDayPercent(now: Date, tz: string) {
  const timeZone = safeTz(tz);
  const parts = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "numeric", second: "numeric", hour12: false, timeZone }).formatToParts(now);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const s = Number(parts.find((p) => p.type === "second")?.value ?? 0);
  return Math.floor(((h * 3600 + m * 60 + s) / 86_400) * 100);
}

function getIsoWeekNumber(now: Date, tz: string) {
  const timeZone = safeTz(tz);
  const parts = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "numeric", day: "numeric", timeZone }).formatToParts(now);
  const y = Number(parts.find((p) => p.type === "year")?.value ?? now.getFullYear());
  const m = Number(parts.find((p) => p.type === "month")?.value ?? now.getMonth() + 1);
  const d = Number(parts.find((p) => p.type === "day")?.value ?? now.getDate());
  const date = new Date(Date.UTC(y, m - 1, d));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil(((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WidgetShell defaults={defaultSettings}>
      {({ settings, updateSettings, mode }) =>
        mode === "settings" ? (
          <DateTimeSettingsPanel settings={settings} updateSettings={updateSettings} />
        ) : (
          <DateTimeWidget settings={settings} />
        )
      }
    </WidgetShell>
  </StrictMode>
);
