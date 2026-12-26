/**
 * Expressive Material You / Breezy Weather-inspired multi-layer SVG weather icons.
 * Self-contained with zero external assets and smooth optional CSS animations.
 */

export function BreezyIcon({
  code,
  isDay = true,
  animated = true,
  className = ""
}: {
  code: number;
  isDay?: boolean;
  animated?: boolean;
  className?: string;
}) {
  const animClass = animated ? "bz-icon-anim" : "";

  // Clear sky
  if (code === 0 || code === 1) {
    if (isDay) {
      return (
        <svg className={`bz-icon bz-sun ${animClass} ${className}`} viewBox="0 0 64 64" aria-hidden="true">
          <g className="bz-sun-rays">
            {Array.from({ length: 8 }, (_, i) => (
              <line
                key={i}
                stroke="#f59e0b"
                strokeLinecap="round"
                strokeWidth="4.5"
                transform={`rotate(${i * 45} 32 32)`}
                x1="32"
                x2="32"
                y1="7"
                y2="13"
              />
            ))}
          </g>
          <circle cx="32" cy="32" r="14.5" fill="#fbbf24" />
          <circle cx="28" cy="28" r="7" fill="#fef08a" opacity="0.55" />
        </svg>
      );
    }
    return (
      <svg className={`bz-icon bz-moon ${animClass} ${className}`} viewBox="0 0 64 64" aria-hidden="true">
        <path
          d="M41.5 39.5A16.5 16.5 0 0 1 24.5 15a16.5 16.5 0 1 0 21 21 16.3 16.3 0 0 1-4 3.5Z"
          fill="#e0e7ff"
        />
        <circle className="bz-star s1" cx="46" cy="18" r="2.2" fill="#fef08a" />
        <circle className="bz-star s2" cx="38" cy="13" r="1.4" fill="#fef08a" />
        <circle className="bz-star s3" cx="51" cy="27" r="1.5" fill="#c7d2fe" />
      </svg>
    );
  }

  // Partly cloudy
  if (code === 2) {
    return (
      <svg className={`bz-icon bz-partly ${animClass} ${className}`} viewBox="0 0 64 64" aria-hidden="true">
        {isDay ? (
          <g className="bz-sun-peek">
            <circle cx="40" cy="22" r="11" fill="#fbbf24" />
            <circle cx="37" cy="19" r="5" fill="#fef08a" opacity="0.6" />
          </g>
        ) : (
          <path
            d="M47 26a9 9 0 0 1-9-13.5A9.5 9.5 0 1 0 49 23.5c-.6 1-1.3 1.8-2 2.5Z"
            fill="#e0e7ff"
          />
        )}
        <g className="bz-cloud-drift">
          <path
            d="M17 47h29a9.5 9.5 0 0 0 1.4-18.9A13.5 13.5 0 0 0 22 25.5 10.8 10.8 0 0 0 17 47Z"
            fill="#f1f5f9"
          />
          <path
            d="M17 47h29a9.5 9.5 0 0 0 9.4-8.4H11.2A10.7 10.7 0 0 0 17 47Z"
            fill="#cbd5e1"
            opacity="0.45"
          />
        </g>
      </svg>
    );
  }

  // Fog
  if (code === 45 || code === 48) {
    return (
      <svg className={`bz-icon bz-fog ${animClass} ${className}`} viewBox="0 0 64 64" aria-hidden="true">
        <path
          d="M17 34h28a8 8 0 0 0 1.2-15.9 11.5 11.5 0 0 0-21.5-2.2A9 9 0 0 0 17 34Z"
          fill="#cbd5e1"
        />
        <rect className="bz-mist m1" x="12" y="39" width="38" height="4.5" rx="2.25" fill="#94a3b8" />
        <rect className="bz-mist m2" x="18" y="47" width="32" height="4.5" rx="2.25" fill="#cbd5e1" />
      </svg>
    );
  }

  // Thunderstorm
  if (code >= 95 && code <= 99) {
    return (
      <svg className={`bz-icon bz-storm ${animClass} ${className}`} viewBox="0 0 64 64" aria-hidden="true">
        <path
          d="M16 38h30a9 9 0 0 0 1.4-17.9 12.8 12.8 0 0 0-24.2-2.5A10 10 0 0 0 16 38Z"
          fill="#64748b"
        />
        <polygon className="bz-bolt" points="33,35 24,48 31,48 28,58 41,43 34,43 38,35" fill="#fbbf24" />
        <line className="bz-drop d1" x1="18" y1="42" x2="15" y2="51" stroke="#60a5fa" strokeWidth="3" strokeLinecap="round" />
        <line className="bz-drop d2" x1="46" y1="42" x2="43" y2="51" stroke="#60a5fa" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  }

  // Snow
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return (
      <svg className={`bz-icon bz-snow ${animClass} ${className}`} viewBox="0 0 64 64" aria-hidden="true">
        <path
          d="M16 39h30a9 9 0 0 0 1.4-17.9 12.8 12.8 0 0 0-24.2-2.5A10 10 0 0 0 16 39Z"
          fill="#e2e8f0"
        />
        <circle className="bz-flake f1" cx="21" cy="48" r="3" fill="#bae6fd" />
        <circle className="bz-flake f2" cx="32" cy="52" r="3.2" fill="#f0f9ff" />
        <circle className="bz-flake f3" cx="43" cy="47" r="2.8" fill="#bae6fd" />
      </svg>
    );
  }

  // Rain / Drizzle / Showers
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return (
      <svg className={`bz-icon bz-rain ${animClass} ${className}`} viewBox="0 0 64 64" aria-hidden="true">
        <path
          d="M16 38h30a9 9 0 0 0 1.4-17.9 12.8 12.8 0 0 0-24.2-2.5A10 10 0 0 0 16 38Z"
          fill="#94a3b8"
        />
        <line className="bz-drop d1" x1="21" y1="42" x2="18" y2="52" stroke="#38bdf8" strokeWidth="3.5" strokeLinecap="round" />
        <line className="bz-drop d2" x1="33" y1="44" x2="30" y2="54" stroke="#60a5fa" strokeWidth="3.5" strokeLinecap="round" />
        <line className="bz-drop d3" x1="44" y1="42" x2="41" y2="51" stroke="#38bdf8" strokeWidth="3.5" strokeLinecap="round" />
      </svg>
    );
  }

  // Overcast / Cloudy
  return (
    <svg className={`bz-icon bz-cloud ${animClass} ${className}`} viewBox="0 0 64 64" aria-hidden="true">
      <path
        d="M27 33h21a7.5 7.5 0 0 0 .9-14.9 10.5 10.5 0 0 0-19.6-2.4A8.5 8.5 0 0 0 27 33Z"
        fill="#cbd5e1"
        opacity="0.7"
      />
      <g className="bz-cloud-drift">
        <path
          d="M14 48h31a9.5 9.5 0 0 0 1.4-18.9 13.4 13.4 0 0 0-25.2-2.6A10.7 10.7 0 0 0 14 48Z"
          fill="#f1f5f9"
        />
      </g>
    </svg>
  );
}
