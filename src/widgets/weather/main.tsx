import { StrictMode, useEffect, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  AlertTriangle,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Droplets,
  LoaderCircle,
  MapPin,
  Moon,
  RefreshCw,
  Sun,
  Thermometer,
  Umbrella,
  Wind,
  type LucideIcon
} from "lucide-react";
import "../../shared/base.css";
import "./weather-widget.css";
import { WidgetShell, type SnapTabClient } from "../../shared/WidgetShell";

type WeatherUnits = "celsius" | "fahrenheit";
type WeatherDisplayMode = "compact" | "standard" | "expanded";

type WeatherSettings = {
  locationName: string;
  latitude: number;
  longitude: number;
  units: WeatherUnits;
  displayMode: WeatherDisplayMode;
  showFeelsLike: boolean;
  showHumidity: boolean;
  showWind: boolean;
  showPrecipitation: boolean;
  refreshMinutes: number;
};

type WeatherCondition = {
  code: number;
  label: string;
  tone: "clear" | "cloud" | "rain" | "storm" | "snow" | "fog";
};

type WeatherSnapshot = {
  locationName: string;
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  precipitation: number;
  windSpeed: number;
  isDay: boolean;
  units: {
    temperature: string;
    precipitation: string;
    windSpeed: string;
  };
  condition: WeatherCondition;
  fetchedAt: number;
};

const defaultSettings: WeatherSettings = {
  locationName: "London",
  latitude: 51.5072,
  longitude: -0.1276,
  units: "celsius",
  displayMode: "expanded",
  showFeelsLike: true,
  showHumidity: true,
  showWind: true,
  showPrecipitation: true,
  refreshMinutes: 10
};

function describeWeatherCode(code: number): WeatherCondition {
  if (code === 0) return { code, label: "Clear sky", tone: "clear" };
  if ([1, 2].includes(code)) return { code, label: "Partly cloudy", tone: "cloud" };
  if (code === 3) return { code, label: "Overcast", tone: "cloud" };
  if ([45, 48].includes(code)) return { code, label: "Fog", tone: "fog" };
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return { code, label: "Rain", tone: "rain" };
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { code, label: "Snow", tone: "snow" };
  if ([95, 96, 99].includes(code)) return { code, label: "Thunderstorm", tone: "storm" };
  return { code, label: "Cloudy", tone: "cloud" };
}

function round(value: number | undefined, digits = 0) {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  const m = 10 ** digits;
  return Math.round(value * m) / m;
}

function getWeatherCacheKey(settings: WeatherSettings): string {
  return `weather:${settings.latitude.toFixed(3)}:${settings.longitude.toFixed(3)}:${settings.units}`;
}

function readCachedWeather(storageSnapshot: Record<string, unknown>, settings: WeatherSettings): WeatherSnapshot | null {
  const raw = storageSnapshot[getWeatherCacheKey(settings)];
  if (!raw || typeof raw !== "object" || typeof (raw as WeatherSnapshot).fetchedAt !== "number") {
    return null;
  }
  return { ...(raw as WeatherSnapshot), locationName: settings.locationName };
}

async function fetchWeather(
  client: SnapTabClient,
  settings: WeatherSettings,
  seedCache: WeatherSnapshot | null,
  forceRefresh = false
): Promise<WeatherSnapshot> {
  const cacheKey = getWeatherCacheKey(settings);
  const cached = seedCache ?? (await client.storage.get<WeatherSnapshot>(cacheKey).catch(() => undefined)) ?? null;
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < settings.refreshMinutes * 60_000) {
    return { ...cached, locationName: settings.locationName };
  }

  const params = new URLSearchParams({
    latitude: String(settings.latitude),
    longitude: String(settings.longitude),
    current: "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,is_day",
    timezone: "auto"
  });
  if (settings.units === "fahrenheit") {
    params.set("temperature_unit", "fahrenheit");
  }

  try {
    const data = await client.http.fetchJson<{
      current?: {
        temperature_2m?: number;
        apparent_temperature?: number;
        relative_humidity_2m?: number;
        precipitation?: number;
        weather_code?: number;
        wind_speed_10m?: number;
        is_day?: number;
      };
      current_units?: {
        temperature_2m?: string;
        precipitation?: string;
        wind_speed_10m?: string;
      };
    }>(`https://api.open-meteo.com/v1/forecast?${params.toString()}`);

    if (!data?.current) {
      throw new Error("Weather data unavailable.");
    }

    const snapshot: WeatherSnapshot = {
      locationName: settings.locationName,
      temperature: round(data.current.temperature_2m),
      apparentTemperature: round(data.current.apparent_temperature),
      humidity: round(data.current.relative_humidity_2m),
      precipitation: round(data.current.precipitation, 1),
      windSpeed: round(data.current.wind_speed_10m),
      isDay: data.current.is_day !== 0,
      units: {
        temperature: data.current_units?.temperature_2m ?? (settings.units === "fahrenheit" ? "°F" : "°C"),
        precipitation: data.current_units?.precipitation ?? "mm",
        windSpeed: data.current_units?.wind_speed_10m ?? "km/h"
      },
      condition: describeWeatherCode(data.current.weather_code ?? 0),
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

async function resolveLocation(client: SnapTabClient, query: string) {
  const trimmed = query.trim();
  if (!trimmed) throw new Error("Enter a location.");

  const cacheKey = `geo:${trimmed.toLocaleLowerCase()}`;
  const cached = await client.storage.get<{ name: string; latitude: number; longitude: number }>(cacheKey).catch(() => undefined);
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

function getWeatherIcon(snapshot: WeatherSnapshot): LucideIcon {
  if (snapshot.condition.tone === "clear") {
    return snapshot.isDay ? Sun : Moon;
  }
  const icons: Record<WeatherCondition["tone"], LucideIcon> = {
    clear: Sun,
    cloud: Cloud,
    fog: CloudFog,
    rain: CloudRain,
    snow: CloudSnow,
    storm: CloudLightning
  };
  return icons[snapshot.condition.tone];
}

function WeatherWidget({
  client,
  settings,
  ready,
  storageSnapshot
}: {
  client: SnapTabClient;
  settings: WeatherSettings;
  ready: boolean;
  storageSnapshot: Record<string, unknown>;
}) {
  const [status, setStatus] = useState<
    { type: "loading" } | { type: "ready"; snapshot: WeatherSnapshot } | { type: "error"; message: string }
  >({ type: "loading" });
  const [nonce, setNonce] = useState(0);
  const cacheMapRef = useRef<Record<string, unknown>>({});

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const forceRefresh = nonce > 0;
    const cacheSource = { ...storageSnapshot, ...cacheMapRef.current };
    const cached = readCachedWeather(cacheSource, settings);

    if (cached) {
      setStatus({ type: "ready", snapshot: cached });
      if (!forceRefresh && Date.now() - cached.fetchedAt < settings.refreshMinutes * 60_000) {
        return;
      }
    } else {
      // Only show the spinner when we truly have nothing cached/displayed yet.
      setStatus((curr) => (curr.type === "ready" ? curr : { type: "loading" }));
    }

    fetchWeather(client, settings, cached, forceRefresh)
      .then((snapshot) => {
        if (!active) return;
        cacheMapRef.current[getWeatherCacheKey(settings)] = snapshot;
        setStatus({ type: "ready", snapshot });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setStatus((curr) =>
          curr.type === "ready"
            ? curr
            : { type: "error", message: error instanceof Error ? error.message : "Weather unavailable." }
        );
      });

    return () => {
      active = false;
    };
  }, [client, ready, storageSnapshot, settings.latitude, settings.longitude, settings.units, settings.locationName, settings.refreshMinutes, nonce]);

  if (status.type === "loading") {
    return (
      <section className="weather-widget widget-surface weather-widget-loading" aria-label="Weather loading">
        <LoaderCircle aria-hidden="true" className="weather-spin" />
        <span>Loading weather</span>
      </section>
    );
  }

  if (status.type === "error") {
    return (
      <section className="weather-widget widget-surface weather-widget-error" aria-label="Weather error">
        <AlertTriangle aria-hidden="true" />
        <div className="weather-error-body">
          <strong>Weather unavailable</strong>
          <span>{status.message}</span>
          <button className="weather-retry-button" onClick={() => setNonce((n) => n + 1)} type="button">
            <RefreshCw size={12} aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      </section>
    );
  }

  const { snapshot } = status;
  const Icon = getWeatherIcon(snapshot);
  const mode = settings.displayMode;

  return (
    <section className={`weather-widget widget-surface weather-widget-${mode}`} aria-label={`Weather for ${snapshot.locationName}`}>
      <div className="weather-primary">
        <span className={`weather-icon weather-tone-${snapshot.condition.tone}`} aria-hidden="true">
          <Icon />
        </span>
        <div className="weather-temp-group">
          <strong>{`${snapshot.temperature}${snapshot.units.temperature}`}</strong>
          <span>{snapshot.condition.label}</span>
        </div>
      </div>

      {mode !== "compact" ? (
        <div className="weather-secondary">
          <span className="weather-location">
            <MapPin aria-hidden="true" />
            {snapshot.locationName}
          </span>
          {settings.showFeelsLike ? (
            <span>
              <Thermometer aria-hidden="true" />
              {`Feels ${snapshot.apparentTemperature}${snapshot.units.temperature}`}
            </span>
          ) : null}
        </div>
      ) : (
        <span className="weather-compact-location">{snapshot.locationName}</span>
      )}

      {mode === "expanded" ? (
        <div className="weather-details">
          {settings.showHumidity ? (
            <span className="weather-detail">
              <Droplets aria-hidden="true" />
              <span>Humidity</span>
              <strong>{`${snapshot.humidity}%`}</strong>
            </span>
          ) : null}
          {settings.showWind ? (
            <span className="weather-detail">
              <Wind aria-hidden="true" />
              <span>Wind</span>
              <strong>{`${snapshot.windSpeed} ${snapshot.units.windSpeed}`}</strong>
            </span>
          ) : null}
          {settings.showPrecipitation ? (
            <span className="weather-detail">
              <Umbrella aria-hidden="true" />
              <span>Rain</span>
              <strong>{`${snapshot.precipitation} ${snapshot.units.precipitation}`}</strong>
            </span>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function WeatherSettingsPanel({
  client,
  settings,
  updateSettings
}: {
  client: SnapTabClient;
  settings: WeatherSettings;
  updateSettings: (patch: Partial<WeatherSettings>) => void;
}) {
  const [locationDraft, setLocationDraft] = useState(settings.locationName);
  const [locationStatus, setLocationStatus] = useState<string | null>(null);

  useEffect(() => {
    setLocationDraft(settings.locationName);
  }, [settings.locationName]);

  async function saveLocation(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const query = locationDraft.trim();
    if (!query) {
      setLocationStatus("Enter a location.");
      return;
    }
    setLocationStatus("Searching...");
    try {
      const result = await resolveLocation(client, query);
      updateSettings({
        locationName: result.name,
        latitude: result.latitude,
        longitude: result.longitude
      });
      setLocationDraft(result.name);
      setLocationStatus("Location updated");
    } catch (error) {
      setLocationStatus(error instanceof Error ? error.message : "Location lookup failed.");
    }
  }

  return (
    <div className="settings-panel">
      <form className="weather-context-location" onSubmit={(e) => void saveLocation(e)}>
        <label>
          <span>Location</span>
          <input onChange={(e) => setLocationDraft(e.target.value)} placeholder="London" type="text" value={locationDraft} />
        </label>
        <button onClick={() => void saveLocation()} type="button">Find location</button>
        {locationStatus ? <p>{locationStatus}</p> : null}
      </form>

      <label>
        <span>Units</span>
        <select value={settings.units} onChange={(e) => updateSettings({ units: e.target.value as WeatherUnits })}>
          <option value="celsius">Celsius</option>
          <option value="fahrenheit">Fahrenheit</option>
        </select>
      </label>

      <label>
        <span>Display</span>
        <select value={settings.displayMode} onChange={(e) => updateSettings({ displayMode: e.target.value as WeatherDisplayMode })}>
          <option value="compact">Compact</option>
          <option value="standard">Standard</option>
          <option value="expanded">Expanded</option>
        </select>
      </label>

      <label className="context-range-row">
        <span>Refresh</span>
        <output>{settings.refreshMinutes} min</output>
        <input
          max={120}
          min={5}
          type="range"
          value={settings.refreshMinutes}
          onChange={(e) => updateSettings({ refreshMinutes: Number(e.target.value) })}
        />
      </label>

      <label className="context-toggle-row">
        <span>Feels like</span>
        <input checked={settings.showFeelsLike} onChange={(e) => updateSettings({ showFeelsLike: e.target.checked })} type="checkbox" />
      </label>
      <label className="context-toggle-row">
        <span>Humidity</span>
        <input checked={settings.showHumidity} onChange={(e) => updateSettings({ showHumidity: e.target.checked })} type="checkbox" />
      </label>
      <label className="context-toggle-row">
        <span>Wind</span>
        <input checked={settings.showWind} onChange={(e) => updateSettings({ showWind: e.target.checked })} type="checkbox" />
      </label>
      <label className="context-toggle-row">
        <span>Precipitation</span>
        <input checked={settings.showPrecipitation} onChange={(e) => updateSettings({ showPrecipitation: e.target.checked })} type="checkbox" />
      </label>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WidgetShell defaults={defaultSettings}>
      {({ settings, updateSettings, mode, client, ready, storageSnapshot }) =>
        mode === "settings" ? (
          <WeatherSettingsPanel client={client} settings={settings} updateSettings={updateSettings} />
        ) : (
          <WeatherWidget client={client} ready={ready} settings={settings} storageSnapshot={storageSnapshot} />
        )
      }
    </WidgetShell>
  </StrictMode>
);
