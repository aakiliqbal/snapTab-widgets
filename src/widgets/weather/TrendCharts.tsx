import type { DailyPoint, HourlyPoint, WeatherSettings } from "./types";
import { formatShortHour, formatWeekdayShort } from "./types";
import { BreezyIcon } from "./WeatherIcons";

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

export function HourlyTrendChart({
  hourly,
  settings,
  maxPoints = 8
}: {
  hourly: HourlyPoint[];
  settings: WeatherSettings;
  maxPoints?: number;
}) {
  const slice = hourly.slice(0, maxPoints);
  if (slice.length === 0) return null;

  const width = 420;
  const height = 104;
  const padX = 24;
  const topY = 26;
  const botY = 74;

  const temps = slice.map((p) => p.temperature);
  const minT = Math.min(...temps);
  const maxT = Math.max(...temps);
  const range = Math.max(2, maxT - minT);

  const stepX = slice.length > 1 ? (width - padX * 2) / (slice.length - 1) : 0;
  const pts = slice.map((p, i) => ({
    x: padX + i * stepX,
    y: botY - ((p.temperature - minT) / range) * (botY - topY),
    point: p
  }));

  const linePath = buildSmoothPath(pts);
  const areaPath = `${linePath} L ${pts[pts.length - 1].x} ${height - 6} L ${pts[0].x} ${height - 6} Z`;

  return (
    <div className="bz-trend-wrap">
      <div className="bz-trend-labels-top" style={{ gridTemplateColumns: `repeat(${slice.length}, minmax(0, 1fr))` }}>
        {slice.map((p, i) => (
          <div className="bz-trend-col-top" key={p.timeIso}>
            <BreezyIcon animated={settings.useAnimatedIcons} code={p.code} isDay={p.isDay} />
            <span className="bz-trend-time">{i === 0 ? "Now" : formatShortHour(p.timeIso, settings.timeFormat)}</span>
          </div>
        ))}
      </div>
      <svg className="bz-trend-svg" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
        {/* Precipitation probability histogram */}
        {pts.map(({ x, point }) => {
          if (point.precipProb <= 0) return null;
          const barH = Math.max(3, (point.precipProb / 100) * 32);
          return (
            <rect
              className="bz-trend-rainbar"
              height={barH}
              key={point.timeIso}
              rx="4"
              width="14"
              x={x - 7}
              y={height - 6 - barH}
            />
          );
        })}
        <path className="bz-trend-area" d={areaPath} />
        <path className="bz-trend-line" d={linePath} />
        {pts.map(({ x, y, point }) => (
          <g key={point.timeIso}>
            <circle className="bz-trend-dot" cx={x} cy={y} r="3.8" />
            <text className="bz-trend-val" textAnchor="middle" x={x} y={y - 10}>
              {point.temperature}°
            </text>
          </g>
        ))}
      </svg>
      <div className="bz-trend-rain-labels" style={{ gridTemplateColumns: `repeat(${slice.length}, minmax(0, 1fr))` }}>
        {slice.map((p) => (
          <span key={p.timeIso}>{p.precipProb > 0 ? `${p.precipProb}%` : ""}</span>
        ))}
      </div>
    </div>
  );
}

export function DailyTrendChart({
  daily,
  settings
}: {
  daily: DailyPoint[];
  settings: WeatherSettings;
}) {
  const slice = daily.slice(0, settings.forecastDays);
  if (slice.length === 0) return null;

  const width = 420;
  const height = 112;
  const padX = 24;
  const topY = 24;
  const botY = 82;

  const allTemps = slice.flatMap((d) => [d.tempMax, d.tempMin]);
  const minT = Math.min(...allTemps);
  const maxT = Math.max(...allTemps);
  const range = Math.max(3, maxT - minT);

  const stepX = slice.length > 1 ? (width - padX * 2) / (slice.length - 1) : 0;
  const highPts = slice.map((d, i) => ({
    x: padX + i * stepX,
    y: botY - ((d.tempMax - minT) / range) * (botY - topY),
    d
  }));
  const lowPts = slice.map((d, i) => ({
    x: padX + i * stepX,
    y: botY - ((d.tempMin - minT) / range) * (botY - topY),
    d
  }));

  return (
    <div className="bz-trend-wrap">
      <div className="bz-trend-labels-top" style={{ gridTemplateColumns: `repeat(${slice.length}, minmax(0, 1fr))` }}>
        {slice.map((d, i) => (
          <div className="bz-trend-col-top" key={d.dateIso}>
            <span className="bz-trend-time">{formatWeekdayShort(d.dateIso, i)}</span>
            <BreezyIcon animated={settings.useAnimatedIcons} code={d.code} isDay={true} />
          </div>
        ))}
      </div>
      <svg className="bz-trend-svg" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
        {highPts.map(({ x, d }) => {
          if (d.precipProb <= 0) return null;
          const barH = Math.max(3, (d.precipProb / 100) * 26);
          return (
            <rect
              className="bz-trend-rainbar"
              height={barH}
              key={d.dateIso}
              rx="4"
              width="14"
              x={x - 7}
              y={height - 4 - barH}
            />
          );
        })}
        <path className="bz-trend-line high" d={buildSmoothPath(highPts)} />
        <path className="bz-trend-line low" d={buildSmoothPath(lowPts)} />
        {highPts.map(({ x, y, d }) => (
          <g key={`h-${d.dateIso}`}>
            <circle className="bz-trend-dot high" cx={x} cy={y} r="3.6" />
            <text className="bz-trend-val" textAnchor="middle" x={x} y={y - 9}>
              {d.tempMax}°
            </text>
          </g>
        ))}
        {lowPts.map(({ x, y, d }) => (
          <g key={`l-${d.dateIso}`}>
            <circle className="bz-trend-dot low" cx={x} cy={y} r="3.2" />
            <text className="bz-trend-val low" textAnchor="middle" x={x} y={y + 15}>
              {d.tempMin}°
            </text>
          </g>
        ))}
      </svg>
      <div className="bz-trend-rain-labels" style={{ gridTemplateColumns: `repeat(${slice.length}, minmax(0, 1fr))` }}>
        {slice.map((d) => (
          <span key={d.dateIso}>{d.precipProb > 0 ? `${d.precipProb}%` : ""}</span>
        ))}
      </div>
    </div>
  );
}
