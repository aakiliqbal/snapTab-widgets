import type { SnapTabClient } from "../../shared/WidgetShell";
import { describeWeatherCode, type DailyPoint, type HourlyPoint, type WeatherSettings, type WeatherSnapshot } from "./types";

function round(value: number | undefined, digits = 0): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  const m = 10 ** digits;
  return Math.round(value * m) / m;
}

export function getWeatherCacheKey(settings: WeatherSettings): string {
  return `breezy:v3:${settings.latitude.toFixed(3)}:${settings.longitude.toFixed(3)}:${settings.units}`;
}

export function readCachedWeather(storageSnapshot: Record<string, unknown>, settings: WeatherSettings): WeatherSnapshot | null {
  const raw = storageSnapshot[getWeatherCacheKey(settings)] as Partial<WeatherSnapshot> | undefined;
  if (!raw || typeof raw !== "object" || typeof raw.fetchedAt !== "number" || !Array.isArray(raw.daily) || !Array.isArray(raw.hourly)) {
    return null;
  }
  return { ...(raw as WeatherSnapshot), locationName: settings.locationName };
}

type OpenMeteoResponse = {
  timezone?: string;
  current?: {
    time?: string;
    temperature_2m?: number;
    apparent_temperature?: number;
    relative_humidity_2m?: number;
    precipitation?: number;
    weather_code?: number;
    wind_speed_10m?: number;
    wind_direction_10m?: number;
    surface_pressure?: number;
    cloud_cover?: number;
    is_day?: number;
  };
  current_units?: {
    temperature_2m?: string;
  };
  hourly?: {
    time?: string[];
    temperature_2m?: number[];
    precipitation_probability?: number[];
    weather_code?: number[];
    uv_index?: number[];
    is_day?: number[];
  };
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_probability_max?: number[];
    uv_index_max?: number[];
    sunrise?: string[];
    sunset?: string[];
  };
};

export async function fetchWeather(
  client: SnapTabClient,
  settings: WeatherSettings,
  seedCache: WeatherSnapshot | null,
  forceRefresh = false
): Promise<WeatherSnapshot> {
  const cacheKey = getWeatherCacheKey(settings);
  const cached = seedCache ?? (await client.storage.get<WeatherSnapshot>(cacheKey).catch(() => undefined)) ?? null;
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < Math.max(5, settings.refreshMinutes) * 60_000) {
    return { ...cached, locationName: settings.locationName };
  }

  const params = new URLSearchParams({
    latitude: String(settings.latitude),
    longitude: String(settings.longitude),
    current:
      "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_direction_10m,surface_pressure,cloud_cover,is_day",
    hourly: "temperature_2m,precipitation_probability,weather_code,uv_index,is_day",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,sunrise,sunset",
    forecast_days: "7",
    timezone: "auto"
  });
  if (settings.units === "fahrenheit") {
    params.set("temperature_unit", "fahrenheit");
  }

  try {
    const data = await client.http.fetchJson<OpenMeteoResponse>(
      `https://api.open-meteo.com/v1/forecast?${params.toString()}`
    );
    if (!data?.current) {
      throw new Error("Weather data unavailable.");
    }

    const currentHourPrefix = data.current.time?.slice(0, 13);
    const hourlyTimes = data.hourly?.time ?? [];
    let startIdx = 0;
    if (currentHourPrefix) {
      const found = hourlyTimes.findIndex((t) => t.startsWith(currentHourPrefix));
      if (found >= 0) startIdx = found;
    }

    const hourly: HourlyPoint[] = hourlyTimes.slice(startIdx, startIdx + 12).map((timeIso, offset) => {
      const idx = startIdx + offset;
      return {
        timeIso,
        temperature: round(data.hourly?.temperature_2m?.[idx]),
        precipProb: round(data.hourly?.precipitation_probability?.[idx]),
        code: Number(data.hourly?.weather_code?.[idx] ?? 0),
        uvIndex: round(data.hourly?.uv_index?.[idx], 1),
        isDay: data.hourly?.is_day?.[idx] !== 0
      };
    });

    const daily: DailyPoint[] = (data.daily?.time ?? []).slice(0, 7).map((dateIso, idx) => ({
      dateIso,
      code: Number(data.daily?.weather_code?.[idx] ?? 0),
      tempMax: round(data.daily?.temperature_2m_max?.[idx]),
      tempMin: round(data.daily?.temperature_2m_min?.[idx]),
      precipProb: round(data.daily?.precipitation_probability_max?.[idx]),
      uvMax: round(data.daily?.uv_index_max?.[idx], 1),
      sunrise: data.daily?.sunrise?.[idx],
      sunset: data.daily?.sunset?.[idx]
    }));

    const isDay = data.current.is_day !== 0;
    const currentUv = hourly[0]?.uvIndex ?? daily[0]?.uvMax ?? 0;

    const snapshot: WeatherSnapshot = {
      locationName: settings.locationName,
      temperature: round(data.current.temperature_2m),
      apparentTemperature: round(data.current.apparent_temperature),
      humidity: round(data.current.relative_humidity_2m),
      precipitation: round(data.current.precipitation, 1),
      windSpeed: round(data.current.wind_speed_10m, 1),
      windDirection: round(data.current.wind_direction_10m),
      pressure: round(data.current.surface_pressure),
      cloudCover: round(data.current.cloud_cover),
      uvIndex: currentUv,
      isDay,
      tempUnit: data.current_units?.temperature_2m ?? (settings.units === "fahrenheit" ? "°F" : "°C"),
      condition: describeWeatherCode(Number(data.current.weather_code ?? 0), isDay),
      hourly,
      daily,
      timezone: data.timezone,
      fetchedAt: Date.now()
    };

    void client.storage.set(cacheKey, snapshot).catch(() => {});
    return snapshot;
  } catch (error) {
    if (cached) {
      return { ...cached, locationName: settings.locationName };
    }
    throw error;
  }
}

export async function resolveLocation(client: SnapTabClient, query: string) {
  const trimmed = query.trim();
  if (!trimmed) throw new Error("Enter a location.");

  const cacheKey = `geo:${trimmed.toLocaleLowerCase()}`;
  const cached = await client.storage
    .get<{ name: string; latitude: number; longitude: number }>(cacheKey)
    .catch(() => undefined);
  if (cached) return cached;

  const params = new URLSearchParams({ name: trimmed, count: "1", language: "en", format: "json" });
  const data = await client.http.fetchJson<{
    results?: Array<{ name: string; admin1?: string; country?: string; latitude: number; longitude: number }>;
  }>(`https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`);

  const result = data.results?.[0];
  if (!result) throw new Error("Location not found.");

  const location = {
    name: [result.name, result.admin1, result.country].filter(Boolean).join(", "),
    latitude: result.latitude,
    longitude: result.longitude
  };
  void client.storage.set(cacheKey, location).catch(() => {});
  return location;
}
