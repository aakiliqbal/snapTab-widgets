import { useEffect, useRef, useState, type CSSProperties } from "react";

export type ClockVisualProps = {
  hour: string;
  minute: string;
  second: string;
  period: string;
  isTwelveHour: boolean;
  showSeconds: boolean;
  hourColor: string;
  minuteColor: string;
  secondColor: string;
  rawHour24: number;
  rawMinute: number;
  rawSecond: number;
  accessibleLabel: string;
  customColors?: {
    primary: string;
    secondary: string;
    accent: string;
  } | null;
};

/* ================================================================
   1. Retro Split-Flap Flip Clock
   ================================================================ */
function FlipUnit({ value, label }: { value: string; label: string }) {
  const [state, setState] = useState({ current: value, previous: value, seq: 0 });

  useEffect(() => {
    setState((prev) => {
      if (prev.current === value) return prev;
      return { current: value, previous: prev.current, seq: prev.seq + 1 };
    });
  }, [value]);

  const isFlipping = state.seq > 0 && state.previous !== state.current;

  return (
    <div className="clk-flip-card" aria-label={`${label} ${state.current}`}>
      <div className="clk-flip-half clk-flip-top">
        <span>{state.current}</span>
      </div>
      <div className="clk-flip-half clk-flip-bottom">
        <span>{isFlipping ? state.previous : state.current}</span>
      </div>

      {isFlipping ? (
        <div className="clk-flip-half clk-flip-flap-top" key={`t-${state.seq}`}>
          <span>{state.previous}</span>
        </div>
      ) : null}
      {isFlipping ? (
        <div className="clk-flip-half clk-flip-flap-bottom" key={`b-${state.seq}`}>
          <span>{state.current}</span>
        </div>
      ) : null}

      <div className="clk-flip-hinge" aria-hidden="true" />
      <i className="clk-flip-pin left" aria-hidden="true" />
      <i className="clk-flip-pin right" aria-hidden="true" />
    </div>
  );
}

export function FlipClock({
  hour,
  minute,
  second,
  period,
  isTwelveHour,
  showSeconds,
  accessibleLabel,
  customColors
}: ClockVisualProps) {
  const isPm = period.toUpperCase() === "PM";
  const style = customColors
    ? ({
        "--clk-primary": customColors.primary,
        "--clk-secondary": customColors.secondary,
        "--clk-accent": customColors.accent
      } as CSSProperties)
    : undefined;

  return (
    <div className="clk-shell clk-flip-shell" style={style} aria-label={accessibleLabel} role="img">
      <div className="clk-flip-screen">
        <FlipUnit label="Hour" value={hour} />
        <FlipUnit label="Minute" value={minute} />
      </div>
      <div className="clk-flip-footer">
        <div className="clk-speaker-grid" aria-hidden="true">
          {Array.from({ length: 24 }, (_, i) => (
            <i key={i} />
          ))}
        </div>
        <div className="clk-flip-meta">
          {showSeconds ? <span className="clk-flip-sec">{second}</span> : null}
          {isTwelveHour ? (
            <div className="clk-flip-ampm">
              <span className={!isPm ? "active" : ""}>
                <i aria-hidden="true" />
                AM
              </span>
              <span className={isPm ? "active" : ""}>
                <i aria-hidden="true" />
                PM
              </span>
            </div>
          ) : (
            <span className="clk-flip-24h">24H</span>
          )}
        </div>
      </div>
    </div>
  );
}

/* ================================================================
   2. Braun Classic Analog Clock
   ================================================================ */
export function AnalogClock({
  rawHour24,
  rawMinute,
  rawSecond,
  showSeconds,
  accessibleLabel,
  customColors
}: ClockVisualProps) {
  const hourVal = (rawHour24 % 12) + rawMinute / 60 + rawSecond / 3600;
  const minVal = rawMinute + rawSecond / 60;
  const turnsRef = useRef({ lastSec: rawSecond, secWraps: 0, lastMin: minVal, minWraps: 0, lastHour: hourVal, hourWraps: 0 });
  if (rawSecond < turnsRef.current.lastSec) turnsRef.current.secWraps += 1;
  if (minVal + 5 < turnsRef.current.lastMin) turnsRef.current.minWraps += 1;
  if (hourVal + 1 < turnsRef.current.lastHour) turnsRef.current.hourWraps += 1;
  turnsRef.current.lastSec = rawSecond;
  turnsRef.current.lastMin = minVal;
  turnsRef.current.lastHour = hourVal;

  const totalSecDeg = (turnsRef.current.secWraps * 60 + rawSecond) * 6;
  const minDeg = (turnsRef.current.minWraps * 60 + minVal) * 6;
  const hourDeg = (turnsRef.current.hourWraps * 12 + hourVal) * 30;

  const accent = customColors?.accent ?? "#fbbf24";
  const face = customColors?.secondary ?? "#18181b";
  const style = customColors ? ({ "--clk-primary": customColors.primary } as CSSProperties) : undefined;

  return (
    <div className="clk-shell clk-analog-shell" style={style} aria-label={accessibleLabel} role="img">
      <span className="clk-analog-button" aria-hidden="true" />
      <svg className="clk-analog-svg" viewBox="0 0 220 220" aria-hidden="true">
        <circle className="clk-analog-bezel" cx="110" cy="110" r="102" />
        <circle cx="110" cy="110" r="97" fill={face} />

        {Array.from({ length: 60 }, (_, i) => {
          const angle = (i * 6 - 90) * (Math.PI / 180);
          const isHour = i % 5 === 0;
          const r1 = isHour ? 82 : 88;
          const r2 = 93;
          return (
            <line
              className={isHour ? "clk-analog-tick major" : "clk-analog-tick"}
              key={i}
              x1={110 + Math.cos(angle) * r1}
              y1={110 + Math.sin(angle) * r1}
              x2={110 + Math.cos(angle) * r2}
              y2={110 + Math.sin(angle) * r2}
            />
          );
        })}

        {Array.from({ length: 12 }, (_, idx) => {
          const num = idx + 1;
          const angle = (num * 30 - 90) * (Math.PI / 180);
          return (
            <text
              className="clk-analog-num"
              key={num}
              x={110 + Math.cos(angle) * 69}
              y={110 + Math.sin(angle) * 69}
            >
              {num}
            </text>
          );
        })}

        <g className="clk-analog-hand" style={{ transform: `rotate(${hourDeg}deg)`, transformOrigin: "110px 110px" }}>
          <rect x="105" y="60" width="10" height="56" rx="5" fill="#f8fafc" />
          <rect x="107.2" y="63" width="5.6" height="10" rx="2.8" fill="#2563eb" />
        </g>

        <g className="clk-analog-hand" style={{ transform: `rotate(${minDeg}deg)`, transformOrigin: "110px 110px" }}>
          <rect x="106.5" y="34" width="7" height="82" rx="3.5" fill="#f8fafc" />
          <rect x="108" y="37" width="4" height="12" rx="2" fill="#22c55e" />
        </g>

        {showSeconds ? (
          <g className="clk-analog-sec-hand" style={{ transform: `rotate(${totalSecDeg}deg)`, transformOrigin: "110px 110px" }}>
            <line x1="110" y1="126" x2="110" y2="28" stroke={accent} strokeWidth="2.8" strokeLinecap="round" />
          </g>
        ) : null}

        <circle cx="110" cy="110" r="8" fill={accent} />
        <circle cx="110" cy="110" r="3" fill="#111827" />
      </svg>

      <div className="clk-analog-speaker" aria-hidden="true">
        {Array.from({ length: 16 }, (_, i) => (
          <i key={i} />
        ))}
      </div>
    </div>
  );
}

/* ================================================================
   3. Stacked 7-Segment LCD Clock
   ================================================================ */
const SEGMENTS: Record<string, [number, number, number, number, number, number, number]> = {
  "0": [1, 1, 1, 1, 1, 1, 0],
  "1": [0, 1, 1, 0, 0, 0, 0],
  "2": [1, 1, 0, 1, 1, 0, 1],
  "3": [1, 1, 1, 1, 0, 0, 1],
  "4": [0, 1, 1, 0, 0, 1, 1],
  "5": [1, 0, 1, 1, 0, 1, 1],
  "6": [1, 0, 1, 1, 1, 1, 1],
  "7": [1, 1, 1, 0, 0, 0, 0],
  "8": [1, 1, 1, 1, 1, 1, 1],
  "9": [1, 1, 1, 1, 0, 1, 1]
};

function SevenSegDigit({ char }: { char: string }) {
  const mask = SEGMENTS[char] ?? [0, 0, 0, 0, 0, 0, 0];
  const paths = [
    "M 11 4 L 39 4 L 44 9 L 38 14 L 12 14 L 6 9 Z",
    "M 45 10 L 50 15 L 50 40 L 45 45 L 40 40 L 40 15 Z",
    "M 45 49 L 50 54 L 50 79 L 45 84 L 40 79 L 40 54 Z",
    "M 11 80 L 39 80 L 44 85 L 38 90 L 12 90 L 6 85 Z",
    "M 5 49 L 10 54 L 10 79 L 5 84 L 0 79 L 0 54 Z",
    "M 5 10 L 10 15 L 10 40 L 5 45 L 0 40 L 0 15 Z",
    "M 11 42 L 39 42 L 44 47 L 39 52 L 11 52 L 6 47 Z"
  ];
  return (
    <svg className="clk-lcd-digit" viewBox="0 0 50 94" aria-hidden="true">
      {paths.map((d, i) => (
        <path className={mask[i] ? "on" : "off"} d={d} key={i} />
      ))}
    </svg>
  );
}

export function LcdClock({
  hour,
  minute,
  second,
  period,
  isTwelveHour,
  showSeconds,
  accessibleLabel,
  customColors
}: ClockVisualProps) {
  const isPm = period.toUpperCase() === "PM";
  const hDigits = hour.padStart(2, " ").slice(-2);
  const mDigits = minute.padStart(2, "0").slice(-2);
  const style = customColors
    ? ({
        "--clk-primary": customColors.primary,
        "--clk-secondary": customColors.secondary,
        "--clk-accent": customColors.accent
      } as CSSProperties)
    : undefined;

  return (
    <div className="clk-shell clk-lcd-shell" style={style} aria-label={accessibleLabel} role="img">
      <div className="clk-lcd-side">
        {isTwelveHour ? (
          <>
            <span className={!isPm ? "active" : ""}>am</span>
            <span className={isPm ? "active" : ""}>pm</span>
          </>
        ) : (
          <span className="active">24h</span>
        )}
      </div>
      <div className="clk-lcd-windows">
        <div className="clk-lcd-pane">
          <div className="clk-lcd-gutter" aria-hidden="true">
            {isTwelveHour ? <span className={`clk-lcd-pointer${isPm ? " pm" : ""}`} /> : null}
          </div>
          <div className="clk-lcd-pair">
            <SevenSegDigit char={hDigits[0]} />
            <SevenSegDigit char={hDigits[1]} />
          </div>
        </div>
        <div className="clk-lcd-pane">
          <div className="clk-lcd-gutter">
            {showSeconds ? <span className="clk-lcd-sec">{second}</span> : null}
          </div>
          <div className="clk-lcd-pair">
            <SevenSegDigit char={mDigits[0]} />
            <SevenSegDigit char={mDigits[1]} />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ================================================================
   4. Sliding Roller / Tape Clock
   ================================================================ */
function RollerStrip({
  values,
  position,
  cellWidthPercent,
  skipTransition
}: {
  values: number[];
  position: number;
  cellWidthPercent: number;
  skipTransition: boolean;
}) {
  const translatePct = 50 - (position + 0.5) * cellWidthPercent;

  return (
    <div className="clk-roller-window">
      <div
        className="clk-roller-track"
        style={{
          transform: `translate3d(${translatePct}%, 0, 0)`,
          transition: skipTransition ? "none" : undefined
        }}
      >
        {values.map((val, idx) => (
          <span className="clk-roller-num" key={`${val}-${idx}`} style={{ width: `${cellWidthPercent}%` }}>
            {val}
          </span>
        ))}
      </div>
      <div className="clk-roller-needle" aria-hidden="true" />
    </div>
  );
}

export function RollerClock({ rawHour24, rawMinute, rawSecond, isTwelveHour, accessibleLabel, customColors }: ClockVisualProps) {
  const hourCount = isTwelveHour ? 12 : 24;
  const hourValues = Array.from({ length: hourCount * 3 }, (_, i) => {
    const base = i % hourCount;
    return isTwelveHour ? (base === 0 ? 12 : base) : base;
  });
  const displayHourIdx = isTwelveHour ? rawHour24 % 12 : rawHour24;
  const hourPos = hourCount + displayHourIdx + (rawMinute + rawSecond / 60) / 60;

  const minValues = Array.from({ length: 60 * 3 }, (_, i) => i % 60);
  const minPos = 60 + rawMinute + rawSecond / 60;

  const prevRef = useRef({ hourPos, minPos });
  const skipHour = hourPos < prevRef.current.hourPos - 1;
  const skipMin = minPos < prevRef.current.minPos - 5;
  prevRef.current = { hourPos, minPos };

  const style = customColors
    ? ({
        "--clk-primary": customColors.primary,
        "--clk-secondary": customColors.secondary,
        "--clk-accent": customColors.accent
      } as CSSProperties)
    : undefined;

  return (
    <div className="clk-shell clk-roller-shell" style={style} aria-label={accessibleLabel} role="img">
      <div className="clk-roller-group">
        <RollerStrip cellWidthPercent={25} position={hourPos} skipTransition={skipHour} values={hourValues} />
        <RollerStrip cellWidthPercent={22} position={minPos} skipTransition={skipMin} values={minValues} />
      </div>
      <div className="clk-roller-present" aria-hidden="true">
        <i />
        <span>PRESENT</span>
      </div>
    </div>
  );
}

/* ================================================================
   5. Concentric Rotating Dial Clock
   ================================================================ */
export function DialClock({ rawHour24, rawMinute, rawSecond, accessibleLabel, customColors }: ClockVisualProps) {
  const hourFraction = (rawHour24 % 12) + rawMinute / 60 + rawSecond / 3600;
  const minFraction = rawMinute + rawSecond / 60;

  const wrapsRef = useRef({ lastHour: hourFraction, hourWraps: 0, lastMin: minFraction, minWraps: 0 });
  if (hourFraction + 1 < wrapsRef.current.lastHour) wrapsRef.current.hourWraps += 1;
  if (minFraction + 5 < wrapsRef.current.lastMin) wrapsRef.current.minWraps += 1;
  wrapsRef.current.lastHour = hourFraction;
  wrapsRef.current.lastMin = minFraction;

  const hourRingDeg = -(wrapsRef.current.hourWraps * 12 + hourFraction) * 30;
  const minRingDeg = -(wrapsRef.current.minWraps * 60 + minFraction) * 6;

  const dialBg = customColors?.secondary ?? "#09090b";
  const accent = customColors?.accent ?? "#2563eb";
  const style = customColors ? ({ "--clk-primary": customColors.primary } as CSSProperties) : undefined;

  return (
    <div className="clk-shell clk-dial-shell" style={style} aria-label={accessibleLabel} role="img">
      <svg className="clk-dial-svg" viewBox="0 0 220 220" aria-hidden="true">
        <circle cx="110" cy="110" r="102" fill={dialBg} />

        <g className="clk-dial-ring" style={{ transform: `rotate(${hourRingDeg}deg)`, transformOrigin: "110px 110px" }}>
          {Array.from({ length: 12 }, (_, idx) => {
            const num = idx === 0 ? 12 : idx;
            const deg = idx * 30;
            const rad = (deg - 90) * (Math.PI / 180);
            const tx = 110 + Math.cos(rad) * 84;
            const ty = 110 + Math.sin(rad) * 84;
            return (
              <text className="clk-dial-hour-num" key={idx} transform={`rotate(${deg} ${tx} ${ty})`} x={tx} y={ty}>
                {num}
              </text>
            );
          })}
        </g>

        <circle cx="110" cy="110" r="65" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1" />

        <g className="clk-dial-ring" style={{ transform: `rotate(${minRingDeg}deg)`, transformOrigin: "110px 110px" }}>
          {Array.from({ length: 60 }, (_, i) => {
            const deg = i * 6;
            const rad = (deg - 90) * (Math.PI / 180);
            const isMajor = i % 5 === 0;
            const r1 = isMajor ? 58 : 61;
            const r2 = 64;
            const tx = 110 + Math.cos(rad) * 46;
            const ty = 110 + Math.sin(rad) * 46;
            return (
              <g key={i}>
                <line
                  stroke={isMajor ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.22)"}
                  strokeWidth={isMajor ? 1.6 : 1}
                  x1={110 + Math.cos(rad) * r1}
                  y1={110 + Math.sin(rad) * r1}
                  x2={110 + Math.cos(rad) * r2}
                  y2={110 + Math.sin(rad) * r2}
                />
                {isMajor ? (
                  <text className="clk-dial-min-num" transform={`rotate(${deg} ${tx} ${ty})`} x={tx} y={ty}>
                    {i === 0 ? "60" : String(i).padStart(2, "0")}
                  </text>
                ) : null}
              </g>
            );
          })}
        </g>

        <circle cx="110" cy="110" r="24" fill={dialBg} />
        <circle cx="110" cy="110" r="14" fill={accent} />
        <circle cx="110" cy="110" r="4.5" fill={dialBg} />
        <line x1="110" y1="8" x2="110" y2="110" stroke="#ef4444" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    </div>
  );
}

/* ================================================================
   6. Vinyl Turntable Clock
   ================================================================ */
export function VinylClock({ rawHour24, rawMinute, rawSecond, accessibleLabel, customColors }: ClockVisualProps) {
  const hourVal = (rawHour24 % 12) + rawMinute / 60;
  const minVal = rawMinute + rawSecond / 60;
  const turnsRef = useRef({ lastMin: minVal, minWraps: 0, lastHour: hourVal, hourWraps: 0 });
  if (minVal + 5 < turnsRef.current.lastMin) turnsRef.current.minWraps += 1;
  if (hourVal + 1 < turnsRef.current.lastHour) turnsRef.current.hourWraps += 1;
  turnsRef.current.lastMin = minVal;
  turnsRef.current.lastHour = hourVal;

  const hourDeg = (turnsRef.current.hourWraps * 12 + hourVal) * 30;
  const minDeg = (turnsRef.current.minWraps * 60 + minVal) * 6;

  const discColor = customColors?.secondary ?? "#18181b";
  const labelColor = customColors?.accent ?? "#b91c1c";
  const style = customColors ? ({ "--clk-primary": customColors.primary } as CSSProperties) : undefined;

  return (
    <div className="clk-shell clk-vinyl-shell" style={style} aria-label={accessibleLabel} role="img">
      <i className="clk-screw tl" aria-hidden="true" />
      <i className="clk-screw tr" aria-hidden="true" />
      <i className="clk-screw bl" aria-hidden="true" />
      <i className="clk-screw br" aria-hidden="true" />

      <svg className="clk-vinyl-svg" viewBox="0 0 220 220" aria-hidden="true">
        <defs>
          <linearGradient id="vinyl-sheen" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.16)" />
            <stop offset="30%" stopColor="rgba(255,255,255,0)" />
            <stop offset="50%" stopColor="rgba(255,255,255,0.12)" />
            <stop offset="72%" stopColor="rgba(255,255,255,0)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0.14)" />
          </linearGradient>
        </defs>

        <circle cx="110" cy="110" r="96" fill="#e2e8f0" />
        <circle cx="110" cy="110" r="90" fill={discColor} />

        <g className="clk-vinyl-spin">
          {Array.from({ length: 14 }, (_, i) => (
            <circle
              cx="110"
              cy="110"
              fill="none"
              key={i}
              r={36 + i * 3.8}
              stroke={i % 3 === 0 ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.04)"}
              strokeWidth="0.9"
            />
          ))}
          <circle cx="110" cy="110" r="89" fill="url(#vinyl-sheen)" />
        </g>

        <circle cx="110" cy="110" r="29" fill={labelColor} />
        <circle cx="110" cy="110" r="25" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.9" strokeDasharray="2 3" />
        <text className="clk-vinyl-label" x="110" y="106">SnapTab</text>
        <text className="clk-vinyl-sublabel" x="110" y="121">
          {`${String(rawHour24 % 12 || 12).padStart(2, "0")}:${String(rawMinute).padStart(2, "0")}`}
        </text>

        <g style={{ transform: `rotate(${hourDeg}deg)`, transformOrigin: "110px 110px", transition: "transform 450ms cubic-bezier(0.16, 1, 0.3, 1)" }}>
          <line x1="110" y1="81" x2="110" y2="62" stroke="#f8fafc" strokeWidth="2.8" strokeLinecap="round" />
        </g>

        <g style={{ transform: `rotate(${minDeg}deg)`, transformOrigin: "110px 110px", transition: "transform 450ms linear" }}>
          <line x1="110" y1="110" x2="110" y2="27" stroke="#f8fafc" strokeWidth="2.6" strokeLinecap="round" />
          <rect x="106.5" y="21" width="7" height="12" rx="1.6" fill="#e2e8f0" stroke="#475569" strokeWidth="0.8" />
        </g>

        <circle cx="110" cy="110" r="5" fill="#f8fafc" stroke="#475569" strokeWidth="1" />
      </svg>
    </div>
  );
}
