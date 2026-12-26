import { Droplets, Gauge, MapPin, Sun, Umbrella, Wind } from "lucide-react";
import { DailyTrendChart, HourlyTrendChart } from "./TrendCharts";
import {
  formatClockNow,
  formatDateNow,
  formatPressure,
  formatShortHour,
  formatWeekdayShort,
  formatWind,
  getShortCityName,
  getSubtitleText,
  type WeatherSettings,
  type WeatherSnapshot
} from "./types";
import { BreezyIcon } from "./WeatherIcons";

type ViewProps = {
  snapshot: WeatherSnapshot;
  settings: WeatherSettings;
  now: Date;
};

function DetailChips({ snapshot, settings }: { snapshot: WeatherSnapshot; settings: WeatherSettings }) {
  const chips: Array<{ key: string; icon: typeof Wind; label: string; value: string }> = [];
  if (settings.showFeelsLike) {
    chips.push({ key: "feels", icon: Sun, label: "Feels", value: `${snapshot.apparentTemperature}°` });
  }
  if (settings.showHumidity) {
    chips.push({ key: "hum", icon: Droplets, label: "Humidity", value: `${snapshot.humidity}%` });
  }
  if (settings.showWind) {
    chips.push({ key: "wind", icon: Wind, label: "Wind", value: formatWind(snapshot.windSpeed, settings.windUnit) });
  }
  if (settings.showPrecipitation) {
    const prob = snapshot.daily[0]?.precipProb;
    chips.push({
      key: "rain",
      icon: Umbrella,
      label: "Rain",
      value: typeof prob === "number" ? `${prob}%` : `${snapshot.precipitation}mm`
    });
  }
  if (settings.showUv) {
    chips.push({ key: "uv", icon: Sun, label: "UV", value: `${Math.round(snapshot.uvIndex)}` });
  }
  if (settings.showPressure) {
    chips.push({ key: "pres", icon: Gauge, label: "Pressure", value: formatPressure(snapshot.pressure, settings.pressureUnit) });
  }

  if (chips.length === 0) return null;
  return (
    <div className="bz-detail-grid">
      {chips.slice(0, 6).map((c) => {
        const Icon = c.icon;
        return (
          <div className="bz-detail-chip" key={c.key}>
            <Icon size={13} aria-hidden="true" />
            <span>{c.label}</span>
            <strong>{c.value}</strong>
          </div>
        );
      })}
    </div>
  );
}

function WeekRows({ snapshot, settings }: { snapshot: WeatherSnapshot; settings: WeatherSettings }) {
  const slice = snapshot.daily.slice(0, settings.forecastDays);
  const allTemps = slice.flatMap((d) => [d.tempMin, d.tempMax]);
  const minAll = Math.min(...allTemps);
  const span = Math.max(1, Math.max(...allTemps) - minAll);

  return (
    <div className="bz-week-rows">
      {slice.map((day, idx) => {
        const leftPct = ((day.tempMin - minAll) / span) * 100;
        const widthPct = Math.max(10, ((day.tempMax - day.tempMin) / span) * 100);
        return (
          <div className="bz-week-row" key={day.dateIso}>
            <span className="bz-week-day">{formatWeekdayShort(day.dateIso, idx)}</span>
            <BreezyIcon animated={settings.useAnimatedIcons} className="bz-week-icon" code={day.code} isDay={true} />
            <span className="bz-week-prob">{day.precipProb > 0 ? `${day.precipProb}%` : ""}</span>
            <span className="bz-week-lo">{day.tempMin}°</span>
            <span className="bz-range-track" aria-hidden="true">
              <i style={{ left: `${leftPct}%`, width: `${widthPct}%` }} />
            </span>
            <span className="bz-week-hi">{day.tempMax}°</span>
          </div>
        );
      })}
    </div>
  );
}

export function BreezyWidgetView({ snapshot, settings, now }: ViewProps) {
  const city = getShortCityName(snapshot.locationName);
  const subtitle = getSubtitleText(snapshot, settings);
  const today = snapshot.daily[0];
  const clockText = formatClockNow(now, settings.timeFormat);
  const dateText = formatDateNow(now);

  switch (settings.widgetStyle) {
    /* 1. Material You Current — expressive scalloped pill inspired by Pixel / Breezy */
    case "materialCurrent":
      return (
        <div className="bz-view bz-m3-current">
          <div className="bz-m3-top">
            <BreezyIcon
              animated={settings.useAnimatedIcons}
              className="bz-hero-icon"
              code={snapshot.condition.code}
              isDay={snapshot.isDay}
            />
            <strong className="bz-hero-temp">{snapshot.temperature}°</strong>
          </div>
          <div className="bz-m3-meta">
            {settings.showLocation ? (
              <span className="bz-city">
                <MapPin size={12} aria-hidden="true" />
                {city}
              </span>
            ) : null}
            {settings.showCondition ? <span className="bz-cond">{snapshot.condition.label}</span> : null}
            {settings.showHighLow && today ? (
              <span className="bz-hl">
                H:{today.tempMax}° L:{today.tempMin}°
              </span>
            ) : subtitle ? (
              <span className="bz-sub">{subtitle}</span>
            ) : null}
          </div>
        </div>
      );

    /* 2. Material You Forecast — hero current + 5-hour strip + daily bar */
    case "materialForecast":
      return (
        <div className="bz-view bz-m3-forecast">
          <div className="bz-forecast-head">
            <div className="bz-forecast-current">
              <strong className="bz-temp-lg">{snapshot.temperature}°</strong>
              <div className="bz-forecast-text">
                {settings.showLocation ? <span className="bz-city">{city}</span> : null}
                {settings.showCondition ? <span className="bz-cond">{snapshot.condition.label}</span> : null}
                {subtitle ? <span className="bz-sub">{subtitle}</span> : null}
              </div>
            </div>
            <BreezyIcon
              animated={settings.useAnimatedIcons}
              className="bz-icon-md"
              code={snapshot.condition.code}
              isDay={snapshot.isDay}
            />
          </div>
          <div className="bz-hourly-strip">
            {snapshot.hourly.slice(0, 6).map((h, i) => (
              <div className="bz-hour-cell" key={h.timeIso}>
                <span className="bz-hour-label">{i === 0 ? "Now" : formatShortHour(h.timeIso, settings.timeFormat)}</span>
                <BreezyIcon animated={settings.useAnimatedIcons} className="bz-icon-xs" code={h.code} isDay={h.isDay} />
                <strong className="bz-hour-temp">{h.temperature}°</strong>
                {h.precipProb > 0 ? <span className="bz-hour-prob">{h.precipProb}%</span> : null}
              </div>
            ))}
          </div>
        </div>
      );

    /* 3. Classic Day */
    case "day":
      return (
        <div className="bz-view bz-day">
          <BreezyIcon
            animated={settings.useAnimatedIcons}
            className="bz-hero-icon"
            code={snapshot.condition.code}
            isDay={snapshot.isDay}
          />
          <div className="bz-day-body">
            <strong className="bz-hero-temp">{snapshot.temperature}°</strong>
            {settings.showCondition ? <span className="bz-cond">{snapshot.condition.label}</span> : null}
            <div className="bz-inline-meta">
              {settings.showLocation ? <span className="bz-city">{city}</span> : null}
              {settings.showHighLow && today ? <span className="bz-hl">{today.tempMax}° / {today.tempMin}°</span> : null}
              {subtitle ? <span className="bz-sub">{subtitle}</span> : null}
            </div>
          </div>
        </div>
      );

    /* 4. Day + Week */
    case "dayWeek":
      return (
        <div className="bz-view bz-day-week">
          <div className="bz-forecast-head">
            <div className="bz-forecast-current">
              <BreezyIcon
                animated={settings.useAnimatedIcons}
                className="bz-icon-md"
                code={snapshot.condition.code}
                isDay={snapshot.isDay}
              />
              <strong className="bz-temp-lg">{snapshot.temperature}°</strong>
              <div className="bz-forecast-text">
                {settings.showLocation ? <span className="bz-city">{city}</span> : null}
                {settings.showCondition ? <span className="bz-cond">{snapshot.condition.label}</span> : null}
              </div>
            </div>
            {subtitle ? <span className="bz-pill-badge">{subtitle}</span> : null}
          </div>
          <WeekRows settings={settings} snapshot={snapshot} />
        </div>
      );

    /* 5. Clock + Day (Horizontal) */
    case "clockDayHorizontal":
      return (
        <div className="bz-view bz-clock-horiz">
          <div className="bz-clock-block">
            <strong className={`bz-clock font-${settings.clockFont}`}>{clockText}</strong>
            <span className="bz-date">{dateText}</span>
          </div>
          <div className="bz-clock-weather">
            <BreezyIcon
              animated={settings.useAnimatedIcons}
              className="bz-icon-md"
              code={snapshot.condition.code}
              isDay={snapshot.isDay}
            />
            <div className="bz-forecast-text right">
              <strong className="bz-temp-md">{snapshot.temperature}°</strong>
              {settings.showCondition ? <span className="bz-cond">{snapshot.condition.label}</span> : null}
              {settings.showLocation ? <span className="bz-city">{city}</span> : null}
            </div>
          </div>
        </div>
      );

    /* 6. Clock + Day (Vertical) */
    case "clockDayVertical":
      return (
        <div className="bz-view bz-clock-vert">
          <strong className={`bz-clock font-${settings.clockFont}`}>{clockText}</strong>
          <span className="bz-date">{dateText}</span>
          <div className="bz-clock-vert-row">
            <BreezyIcon
              animated={settings.useAnimatedIcons}
              className="bz-icon-sm"
              code={snapshot.condition.code}
              isDay={snapshot.isDay}
            />
            <strong className="bz-temp-sm">{snapshot.temperature}°</strong>
            {settings.showCondition ? <span className="bz-cond">{snapshot.condition.label}</span> : null}
          </div>
          {(settings.showLocation || subtitle) ? (
            <span className="bz-sub">
              {[settings.showLocation ? city : null, subtitle].filter(Boolean).join(" · ")}
            </span>
          ) : null}
        </div>
      );

    /* 7. Clock + Day + Details */
    case "clockDayDetails":
      return (
        <div className="bz-view bz-clock-details">
          <div className="bz-forecast-head">
            <div className="bz-clock-block">
              <strong className={`bz-clock sm font-${settings.clockFont}`}>{clockText}</strong>
              <span className="bz-date">
                {dateText}
                {settings.showLocation ? ` · ${city}` : ""}
              </span>
            </div>
            <div className="bz-clock-weather compact">
              <BreezyIcon
                animated={settings.useAnimatedIcons}
                className="bz-icon-sm"
                code={snapshot.condition.code}
                isDay={snapshot.isDay}
              />
              <strong className="bz-temp-md">{snapshot.temperature}°</strong>
            </div>
          </div>
          <DetailChips settings={settings} snapshot={snapshot} />
        </div>
      );

    /* 8. Hourly Trend */
    case "trendHourly":
      return (
        <div className="bz-view bz-trend-view">
          <div className="bz-trend-head">
            <div className="bz-trend-title">
              <strong>{snapshot.temperature}°</strong>
              <span>
                {[settings.showLocation ? city : null, settings.showCondition ? snapshot.condition.label : null]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
            <span className="bz-pill-badge">Hourly</span>
          </div>
          <HourlyTrendChart hourly={snapshot.hourly} settings={settings} />
        </div>
      );

    /* 9. Daily Trend */
    case "trendDaily":
      return (
        <div className="bz-view bz-trend-view">
          <div className="bz-trend-head">
            <div className="bz-trend-title">
              <strong>{snapshot.temperature}°</strong>
              <span>
                {[settings.showLocation ? city : null, `${settings.forecastDays}-day trend`]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
            {subtitle ? <span className="bz-pill-badge">{subtitle}</span> : null}
          </div>
          <DailyTrendChart daily={snapshot.daily} settings={settings} />
        </div>
      );

    /* 10. Minimal Text */
    case "text":
      return (
        <div className="bz-view bz-text-only">
          <strong className="bz-text-headline">
            {`${snapshot.temperature}°`}
            {settings.showCondition ? ` · ${snapshot.condition.label}` : ""}
          </strong>
          <span className="bz-text-sub">
            {[
              settings.showLocation ? city : null,
              settings.showHighLow && today ? `H ${today.tempMax}° L ${today.tempMin}°` : null,
              subtitle
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
      );
  }
}
