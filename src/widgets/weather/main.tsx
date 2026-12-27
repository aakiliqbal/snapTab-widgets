import { StrictMode, useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { AlertTriangle, LoaderCircle, RefreshCw } from "lucide-react";
import "../../shared/base.css";
import "./weather-widget.css";
import { WidgetShell, type SnapTabClient } from "../../shared/WidgetShell";
import { fetchWeather, getWeatherCacheKey, readCachedWeather, resolveLocation } from "./api";
import {
  defaultSettings,
  type BreezyWidgetStyle,
  type CardStyleMode,
  type ClockFontMode,
  type ColorToneMode,
  type PressureUnit,
  type SubtitleDataMode,
  type TextColorMode,
  type TimeFormatMode,
  type WeatherSettings,
  type WeatherSnapshot,
  type WeatherUnits,
  type WindSpeedUnit
} from "./types";
import { BreezyWidgetView } from "./WidgetViews";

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
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [nonce, setNonce] = useState(0);
  const cacheMapRef = useRef<Record<string, unknown>>({});
  const lastCacheKeyRef = useRef<string | null>(null);

  const needsClock =
    settings.widgetStyle === "clockDayHorizontal" ||
    settings.widgetStyle === "clockDayVertical" ||
    settings.widgetStyle === "clockDayDetails";

  useEffect(() => {
    if (!needsClock) return;
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 15_000);
    const onVisibility = () => {
      document.body.classList.toggle("is-tab-hidden", document.hidden);
    };
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [needsClock]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const forceRefresh = nonce > 0;
    const cacheKey = getWeatherCacheKey(settings);
    const locationChanged = lastCacheKeyRef.current !== null && lastCacheKeyRef.current !== cacheKey;
    lastCacheKeyRef.current = cacheKey;
    const cacheSource = { ...storageSnapshot, ...cacheMapRef.current };
    const cached = readCachedWeather(cacheSource, settings);

    if (cached) {
      setStatus({ type: "ready", snapshot: cached });
      if (!forceRefresh && Date.now() - cached.fetchedAt < Math.max(5, settings.refreshMinutes) * 60_000) {
        setIsRefreshing(false);
        return;
      }
    } else if (locationChanged) {
      setStatus({ type: "loading" });
    } else {
      setStatus((curr) => (curr.type === "ready" ? curr : { type: "loading" }));
    }

    setIsRefreshing(true);
    fetchWeather(client, settings, cached, forceRefresh)
      .then((snapshot) => {
        if (!active) return;
        cacheMapRef.current[cacheKey] = snapshot;
        setStatus({ type: "ready", snapshot });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setStatus((curr) =>
          curr.type === "ready"
            ? curr
            : { type: "error", message: error instanceof Error ? error.message : "Weather unavailable." }
        );
      })
      .finally(() => {
        if (active) setIsRefreshing(false);
      });

    return () => {
      active = false;
    };
  }, [
    client,
    ready,
    storageSnapshot,
    settings.latitude,
    settings.longitude,
    settings.units,
    settings.locationName,
    settings.refreshMinutes,
    nonce
  ]);

  const cardAlpha = settings.cardStyle === "transparent" ? 0 : Math.min(1, Math.max(0, settings.cardOpacity / 100));
  const toneClass = `bz-tone-${settings.colorTone}`;
  const cardClass = `bz-card-${settings.cardStyle}${settings.enableGlassBlur === false ? " no-glass-blur" : ""}`;
  const textClass = settings.textColorMode === "auto" ? "" : `bz-text-${settings.textColorMode}`;
  const condClass = status.type === "ready" ? `bz-cond-${status.snapshot.condition.tone}` : "bz-cond-cloud";
  const shellStyle = {
    "--bz-card-alpha": cardAlpha,
    "--bz-scale": Math.min(1.3, Math.max(0.8, settings.textSize / 100))
  } as CSSProperties;

  if (!ready) {
    return <section className="bz-shell" aria-hidden="true" />;
  }

  if (status.type === "loading") {
    return (
      <section className={`bz-shell bz-loading ${cardClass} ${toneClass} ${textClass}`} style={shellStyle} aria-label="Weather loading">
        <LoaderCircle className="weather-spin" size={28} aria-hidden="true" />
        <span className="bz-sub">Loading weather</span>
      </section>
    );
  }

  if (status.type === "error") {
    return (
      <section className={`bz-shell bz-error ${cardClass} ${toneClass} ${textClass}`} style={shellStyle} aria-label="Weather error">
        <AlertTriangle size={28} aria-hidden="true" />
        <div className="bz-error-body">
          <strong>Weather unavailable</strong>
          <span>{status.message}</span>
          <button className="bz-retry-btn" onClick={() => setNonce((n) => n + 1)} type="button">
            <RefreshCw size={12} aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      className={`bz-shell ${cardClass} ${toneClass} ${condClass} ${textClass}`}
      style={shellStyle}
      aria-label={`Weather for ${status.snapshot.locationName}`}
    >
      {settings.showRefreshButton ? (
        <button
          aria-label="Refresh weather"
          className={`bz-refresh-btn${isRefreshing ? " busy" : ""}`}
          onClick={() => setNonce((n) => n + 1)}
          title="Refresh"
          type="button"
        >
          <RefreshCw size={13} className={isRefreshing ? "weather-spin" : undefined} aria-hidden="true" />
        </button>
      ) : null}
      <BreezyWidgetView now={now} settings={settings} snapshot={status.snapshot} />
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
    <div className="settings-panel bz-settings">
      <div className="bz-settings-group">
        <strong className="bz-settings-heading">Location</strong>
        <form className="bz-loc-form" onSubmit={(e) => void saveLocation(e)}>
          <label>
            <span>City</span>
            <input onChange={(e) => setLocationDraft(e.target.value)} placeholder="London" type="text" value={locationDraft} />
          </label>
          <button onClick={() => void saveLocation()} type="button">Find location</button>
          {locationStatus ? <p>{locationStatus}</p> : null}
        </form>
      </div>

      <div className="bz-settings-group">
        <strong className="bz-settings-heading">Breezy widget style</strong>
        <label>
          <span>Layout</span>
          <select value={settings.widgetStyle} onChange={(e) => updateSettings({ widgetStyle: e.target.value as BreezyWidgetStyle })}>
            <optgroup label="Material You">
              <option value="materialCurrent">Material You — Current</option>
              <option value="materialForecast">Material You — Forecast</option>
            </optgroup>
            <optgroup label="Forecast & Trends">
              <option value="day">Day</option>
              <option value="dayWeek">Day + Week</option>
              <option value="trendHourly">Hourly trend (curve + rain)</option>
              <option value="trendDaily">Daily trend (high / low)</option>
            </optgroup>
            <optgroup label="Clock + Weather">
              <option value="clockDayHorizontal">Clock + Day (Horizontal)</option>
              <option value="clockDayVertical">Clock + Day (Vertical)</option>
              <option value="clockDayDetails">Clock + Day + Details</option>
            </optgroup>
            <optgroup label="Minimal">
              <option value="text">Text only</option>
            </optgroup>
          </select>
        </label>
        <label>
          <span>Subtitle data</span>
          <select value={settings.subtitleData} onChange={(e) => updateSettings({ subtitleData: e.target.value as SubtitleDataMode })}>
            <option value="feelsLike">Feels like</option>
            <option value="highLow">High / Low</option>
            <option value="humidity">Humidity</option>
            <option value="wind">Wind</option>
            <option value="precipitation">Rain probability</option>
            <option value="uvIndex">UV index</option>
            <option value="pressure">Pressure</option>
            <option value="sunriseSunset">Sunrise / Sunset</option>
            <option value="updatedTime">Last updated time</option>
            <option value="none">Hidden</option>
          </select>
        </label>
        <label>
          <span>Forecast days</span>
          <select value={settings.forecastDays} onChange={(e) => updateSettings({ forecastDays: Number(e.target.value) as 5 | 7 })}>
            <option value={5}>5 days</option>
            <option value={7}>7 days</option>
          </select>
        </label>
      </div>

      <div className="bz-settings-group">
        <strong className="bz-settings-heading">Appearance</strong>
        <label>
          <span>Card style</span>
          <select value={settings.cardStyle} onChange={(e) => updateSettings({ cardStyle: e.target.value as CardStyleMode })}>
            <option value="auto">Auto (Material You)</option>
            <option value="light">Light card</option>
            <option value="dark">Dark card</option>
            <option value="translucent">Translucent glass</option>
            <option value="transparent">Transparent (no card)</option>
          </select>
        </label>
        {settings.cardStyle !== "transparent" ? (
          <label className="context-range-row">
            <span>Card opacity</span>
            <output>{settings.cardOpacity}%</output>
            <input max={100} min={10} type="range" value={settings.cardOpacity} onChange={(e) => updateSettings({ cardOpacity: Number(e.target.value) })} />
          </label>
        ) : null}
        <label>
          <span>Color tone</span>
          <select value={settings.colorTone} onChange={(e) => updateSettings({ colorTone: e.target.value as ColorToneMode })}>
            <option value="weather">Follow weather & day/night</option>
            <option value="theme">Follow SnapTab theme</option>
          </select>
        </label>
        <label>
          <span>Text color</span>
          <select value={settings.textColorMode} onChange={(e) => updateSettings({ textColorMode: e.target.value as TextColorMode })}>
            <option value="auto">Auto</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <label className="context-range-row">
          <span>Text size</span>
          <output>{settings.textSize}%</output>
          <input max={130} min={80} step={5} type="range" value={settings.textSize} onChange={(e) => updateSettings({ textSize: Number(e.target.value) })} />
        </label>
        <label>
          <span>Clock font</span>
          <select value={settings.clockFont} onChange={(e) => updateSettings({ clockFont: e.target.value as ClockFontMode })}>
            <option value="rounded">Rounded</option>
            <option value="sans">Bold sans</option>
            <option value="light">Light</option>
          </select>
        </label>
        <label className="context-toggle-row">
          <span>Animated weather icons</span>
          <input checked={settings.useAnimatedIcons} onChange={(e) => updateSettings({ useAnimatedIcons: e.target.checked })} type="checkbox" />
        </label>
        <label className="context-toggle-row">
          <span>Glass blur (translucent card)</span>
          <input checked={settings.enableGlassBlur !== false} onChange={(e) => updateSettings({ enableGlassBlur: e.target.checked })} type="checkbox" />
        </label>
      </div>

      <div className="bz-settings-group">
        <strong className="bz-settings-heading">Visible elements</strong>
        <label className="context-toggle-row"><span>Location name</span><input checked={settings.showLocation} onChange={(e) => updateSettings({ showLocation: e.target.checked })} type="checkbox" /></label>
        <label className="context-toggle-row"><span>Condition label</span><input checked={settings.showCondition} onChange={(e) => updateSettings({ showCondition: e.target.checked })} type="checkbox" /></label>
        <label className="context-toggle-row"><span>High / Low</span><input checked={settings.showHighLow} onChange={(e) => updateSettings({ showHighLow: e.target.checked })} type="checkbox" /></label>
        <label className="context-toggle-row"><span>Feels like</span><input checked={settings.showFeelsLike} onChange={(e) => updateSettings({ showFeelsLike: e.target.checked })} type="checkbox" /></label>
        <label className="context-toggle-row"><span>Humidity</span><input checked={settings.showHumidity} onChange={(e) => updateSettings({ showHumidity: e.target.checked })} type="checkbox" /></label>
        <label className="context-toggle-row"><span>Wind</span><input checked={settings.showWind} onChange={(e) => updateSettings({ showWind: e.target.checked })} type="checkbox" /></label>
        <label className="context-toggle-row"><span>Precipitation</span><input checked={settings.showPrecipitation} onChange={(e) => updateSettings({ showPrecipitation: e.target.checked })} type="checkbox" /></label>
        <label className="context-toggle-row"><span>UV index</span><input checked={settings.showUv} onChange={(e) => updateSettings({ showUv: e.target.checked })} type="checkbox" /></label>
        <label className="context-toggle-row"><span>Pressure</span><input checked={settings.showPressure} onChange={(e) => updateSettings({ showPressure: e.target.checked })} type="checkbox" /></label>
        <label className="context-toggle-row"><span>Refresh button on hover</span><input checked={settings.showRefreshButton} onChange={(e) => updateSettings({ showRefreshButton: e.target.checked })} type="checkbox" /></label>
      </div>

      <div className="bz-settings-group">
        <strong className="bz-settings-heading">Units & refresh</strong>
        <label>
          <span>Temperature</span>
          <select value={settings.units} onChange={(e) => updateSettings({ units: e.target.value as WeatherUnits })}>
            <option value="celsius">Celsius (°C)</option>
            <option value="fahrenheit">Fahrenheit (°F)</option>
          </select>
        </label>
        <label>
          <span>Wind speed</span>
          <select value={settings.windUnit} onChange={(e) => updateSettings({ windUnit: e.target.value as WindSpeedUnit })}>
            <option value="kmh">km/h</option>
            <option value="mph">mph</option>
            <option value="ms">m/s</option>
          </select>
        </label>
        <label>
          <span>Pressure</span>
          <select value={settings.pressureUnit} onChange={(e) => updateSettings({ pressureUnit: e.target.value as PressureUnit })}>
            <option value="hpa">hPa</option>
            <option value="inhg">inHg</option>
          </select>
        </label>
        <label>
          <span>Time format</span>
          <select value={settings.timeFormat} onChange={(e) => updateSettings({ timeFormat: e.target.value as TimeFormatMode })}>
            <option value="24h">24-hour</option>
            <option value="12h">12-hour</option>
          </select>
        </label>
        <label className="context-range-row">
          <span>Refresh interval</span>
          <output>{settings.refreshMinutes} min</output>
          <input max={180} min={10} step={5} type="range" value={settings.refreshMinutes} onChange={(e) => updateSettings({ refreshMinutes: Number(e.target.value) })} />
        </label>
      </div>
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
