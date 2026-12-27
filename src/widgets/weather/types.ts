export type WeatherUnits = "celsius" | "fahrenheit";
export type WindSpeedUnit = "kmh" | "mph" | "ms";
export type PressureUnit = "hpa" | "inhg";
export type TimeFormatMode = "24h" | "12h";

export type BreezyWidgetStyle =
  | "materialCurrent"
  | "materialForecast"
  | "day"
  | "dayWeek"
  | "clockDayHorizontal"
  | "clockDayVertical"
  | "clockDayDetails"
  | "trendHourly"
  | "trendDaily"
  | "text";

export type CardStyleMode = "auto" | "light" | "dark" | "translucent" | "transparent";
export type ColorToneMode = "weather" | "theme";
export type TextColorMode = "auto" | "light" | "dark";
export type ClockFontMode = "sans" | "rounded" | "light";
export type SubtitleDataMode =
  | "feelsLike"
  | "highLow"
  | "humidity"
  | "wind"
  | "precipitation"
  | "uvIndex"
  | "pressure"
  | "sunriseSunset"
  | "updatedTime"
  | "none";

export type WeatherSettings = {
  locationName: string;
  latitude: number;
  longitude: number;
  widgetStyle: BreezyWidgetStyle;
  cardStyle: CardStyleMode;
  cardOpacity: number;
  colorTone: ColorToneMode;
  textColorMode: TextColorMode;
  textSize: number;
  clockFont: ClockFontMode;
  subtitleData: SubtitleDataMode;
  forecastDays: 5 | 7;
  units: WeatherUnits;
  windUnit: WindSpeedUnit;
  pressureUnit: PressureUnit;
  timeFormat: TimeFormatMode;
  showLocation: boolean;
  showCondition: boolean;
  showHighLow: boolean;
  showFeelsLike: boolean;
  showHumidity: boolean;
  showWind: boolean;
  showPrecipitation: boolean;
  showUv: boolean;
  showPressure: boolean;
  showRefreshButton: boolean;
  useAnimatedIcons: boolean;
  enableGlassBlur?: boolean;
  refreshMinutes: number;
};

export type WeatherTone = "clearDay" | "clearNight" | "cloud" | "rain" | "storm" | "snow" | "fog";

export type WeatherCondition = {
  code: number;
  label: string;
  tone: WeatherTone;
};

export type HourlyPoint = {
  timeIso: string; // e.g. 2026-12-26T15:00
  temperature: number;
  precipProb: number;
  code: number;
  uvIndex: number;
  isDay: boolean;
};

export type DailyPoint = {
  dateIso: string; // YYYY-MM-DD
  code: number;
  tempMax: number;
  tempMin: number;
  precipProb: number;
  uvMax: number;
  sunrise?: string;
  sunset?: string;
};

export type WeatherSnapshot = {
  locationName: string;
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  precipitation: number;
  windSpeed: number;
  windDirection: number;
  pressure: number;
  cloudCover: number;
  uvIndex: number;
  isDay: boolean;
  tempUnit: string;
  condition: WeatherCondition;
  hourly: HourlyPoint[];
  daily: DailyPoint[];
  timezone?: string;
  fetchedAt: number;
};

export const defaultSettings: WeatherSettings = {
  locationName: "London",
  latitude: 51.5072,
  longitude: -0.1276,
  widgetStyle: "materialCurrent",
  cardStyle: "auto",
  cardOpacity: 96,
  colorTone: "weather",
  textColorMode: "auto",
  textSize: 100,
  clockFont: "rounded",
  subtitleData: "feelsLike",
  forecastDays: 5,
  units: "celsius",
  windUnit: "kmh",
  pressureUnit: "hpa",
  timeFormat: "24h",
  showLocation: true,
  showCondition: true,
  showHighLow: true,
  showFeelsLike: true,
  showHumidity: true,
  showWind: true,
  showPrecipitation: true,
  showUv: true,
  showPressure: false,
  showRefreshButton: true,
  useAnimatedIcons: true,
  enableGlassBlur: true,
  refreshMinutes: 15
};

export function describeWeatherCode(code: number, isDay = true): WeatherCondition {
  if (code === 0) return { code, label: "Clear sky", tone: isDay ? "clearDay" : "clearNight" };
  if (code === 1) return { code, label: "Mainly clear", tone: isDay ? "clearDay" : "clearNight" };
  if (code === 2) return { code, label: "Partly cloudy", tone: "cloud" };
  if (code === 3) return { code, label: "Overcast", tone: "cloud" };
  if (code === 45 || code === 48) return { code, label: "Fog", tone: "fog" };
  if (code >= 51 && code <= 57) return { code, label: "Drizzle", tone: "rain" };
  if (code >= 61 && code <= 67) return { code, label: "Rain", tone: "rain" };
  if (code >= 71 && code <= 77) return { code, label: "Snow", tone: "snow" };
  if (code >= 80 && code <= 82) return { code, label: "Showers", tone: "rain" };
  if (code === 85 || code === 86) return { code, label: "Snow showers", tone: "snow" };
  if (code >= 95 && code <= 99) return { code, label: "Thunderstorm", tone: "storm" };
  return { code, label: "Cloudy", tone: "cloud" };
}

export function formatWind(kmh: number, unit: WindSpeedUnit): string {
  if (unit === "mph") return `${Math.round(kmh * 0.621371)} mph`;
  if (unit === "ms") return `${(kmh / 3.6).toFixed(1)} m/s`;
  return `${Math.round(kmh)} km/h`;
}

export function formatPressure(hpa: number, unit: PressureUnit): string {
  if (unit === "inhg") return `${(hpa * 0.02953).toFixed(2)} inHg`;
  return `${Math.round(hpa)} hPa`;
}

export function formatShortHour(iso: string, timeFormat: TimeFormatMode): string {
  const hourStr = iso.split("T")[1]?.slice(0, 2);
  const hour = Number(hourStr);
  if (!Number.isFinite(hour)) return iso.slice(-5);
  if (timeFormat === "12h") {
    const suffix = hour >= 12 ? "p" : "a";
    const h12 = hour % 12 || 12;
    return `${h12}${suffix}`;
  }
  return `${String(hour).padStart(2, "0")}`;
}

export function formatTimeOnly(iso: string | undefined, timeFormat: TimeFormatMode): string {
  if (!iso) return "—";
  const part = iso.split("T")[1]?.slice(0, 5);
  if (!part) return iso;
  const [hStr, mStr] = part.split(":");
  const h = Number(hStr);
  if (!Number.isFinite(h)) return part;
  if (timeFormat === "12h") {
    const suffix = h >= 12 ? "PM" : "AM";
    return `${h % 12 || 12}:${mStr} ${suffix}`;
  }
  return `${String(h).padStart(2, "0")}:${mStr}`;
}

export function formatWeekdayShort(dateIso: string, index: number): string {
  if (index === 0) return "Today";
  const parsed = new Date(`${dateIso}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateIso.slice(5);
  return new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(parsed);
}

export function formatClockNow(date: Date, timeFormat: TimeFormatMode): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: timeFormat === "12h" ? "numeric" : "2-digit",
    minute: "2-digit",
    hour12: timeFormat === "12h"
  })
    .format(date)
    .replace(/\s?(AM|PM)$/i, "");
}

export function formatDateNow(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric"
  }).format(date);
}

export function getSubtitleText(snapshot: WeatherSnapshot, settings: WeatherSettings): string | null {
  const mode = settings.subtitleData;
  if (mode === "none") return null;
  const today = snapshot.daily[0];
  switch (mode) {
    case "feelsLike":
      return `Feels ${snapshot.apparentTemperature}°`;
    case "highLow":
      return today ? `H ${today.tempMax}° · L ${today.tempMin}°` : `${snapshot.temperature}°`;
    case "humidity":
      return `Humidity ${snapshot.humidity}%`;
    case "wind":
      return `Wind ${formatWind(snapshot.windSpeed, settings.windUnit)}`;
    case "precipitation":
      return today ? `Rain ${today.precipProb}%` : `${snapshot.precipitation} mm`;
    case "uvIndex":
      return `UV ${Math.round(snapshot.uvIndex)}`;
    case "pressure":
      return formatPressure(snapshot.pressure, settings.pressureUnit);
    case "sunriseSunset": {
      if (!today) return null;
      return snapshot.isDay
        ? `Sunset ${formatTimeOnly(today.sunset, settings.timeFormat)}`
        : `Sunrise ${formatTimeOnly(today.sunrise, settings.timeFormat)}`;
    }
    case "updatedTime": {
      const updated = new Date(snapshot.fetchedAt);
      return `Updated ${formatClockNow(updated, settings.timeFormat)}`;
    }
    default:
      return null;
  }
}

export function getShortCityName(fullName: string): string {
  return fullName.split(",")[0]?.trim() || fullName;
}
