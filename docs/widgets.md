# Official Widgets Reference

Detailed technical summary of every widget hosted in `snapTab-widgets`.

## 1. Date & Time (`dateTime` v2.1.0)

- **Source:** [src/widgets/date-time/](../src/widgets/date-time/) (`main.tsx`, `ClockStyles.tsx`, `clock-styles.css`, `date-time-widget.css`)
- **Manifest:** [widgets/date-time/manifest.json](../widgets/date-time/manifest.json)
- **Placement:** default `7×3`, min `3×2`, anchor `top-left`, `padding: 0`
- **Permissions:** none
- **9 Clock Styles:**
  - Classic / typography: `digital`, `verticalClock` (default, One UI-inspired stacked layout), `percentageComplete` (day progress)
  - Hardware / analog (`ClockStyles.tsx`): `flipClock`, `analogClock` (Braun-inspired), `lcdClock` (7-segment with spaced seconds gutter), `rollerClock`, `dialClock`, `vinylClock`
- **Customization:**
  - `timeFormat` (`twentyFourHour` / `twelveHour`), `showSeconds`, `padHour`, `timezone` (`auto` or IANA)
  - `dateMode` (`hidden` / `long` / `short`), `dateOrder` (`DMY` / `MDY` / `YMD`), `shortSeparator` (`dash` / `dots` / `gaps` / `slashes`), `showWeekday`, `showOrdinalDay`, `showWeekNumber`, `padDate`
  - 60-swatch + hex color picker for `hourColor` / `minuteColor` / `secondColor`
  - Hardware custom colors (`hwUseCustomColors`, `hwPrimaryColor`, `hwSecondaryColor`, `hwAccentColor`) with per-clock labels (`Shell/Flap/Digits`, `Bezel/Screen/Digits`, etc.)
- **Performance:** Uses `document.visibilitychange` to immediately resync time on tab wake.

## 2. Weather (`weather` v3.0.0)

- **Source:** [src/widgets/weather/](../src/widgets/weather/) (`main.tsx`, `WidgetViews.tsx`, `TrendCharts.tsx`, `WeatherIcons.tsx`, `api.ts`, `types.ts`, `weather-widget.css`)
- **Manifest:** [widgets/weather/manifest.json](../widgets/weather/manifest.json)
- **Placement:** default `8×5`, min `4×2`, anchor `bottom-left`, transparent outer frame (`padding: 0`)
- **Permissions:** `storage: true`, `networkOrigins`: `https://api.open-meteo.com`, `https://geocoding-api.open-meteo.com`
- **10 Breezy Weather-inspired Layouts (`widgetStyle`):**
  - `materialCurrent`, `materialForecast`, `day`, `dayWeek`, `clockDayHorizontal`, `clockDayVertical`, `clockDayDetails`, `trendHourly`, `trendDaily`, `text`
- **Customization:**
  - Location lookup via Open-Meteo geocoding API
  - `cardStyle` (`auto` / `light` / `dark` / `translucent` / `transparent`), `cardOpacity`, `colorTone` (`weather` / `theme`), `textColorMode`, `textSize`, `clockFont` (`sans` / `rounded` / `light`)
  - Units (`celsius` / `fahrenheit`, `kmh` / `mph` / `ms`, `hpa` / `inhg`, `24h` / `12h`), `forecastDays` (`5` / `7`), `subtitleData` (10 options)
  - Metric visibility toggles (`showLocation`, `showCondition`, `showHighLow`, `showFeelsLike`, `showHumidity`, `showWind`, `showPrecipitation`, `showUv`, `showPressure`, `showRefreshButton`)
  - `useAnimatedIcons`, `enableGlassBlur` (perf knob to disable backdrop blur), `refreshMinutes`
- **Caching & Perf:** Cache key `breezy:v3:<lat>:<lon>:<units>` loaded synchronously from `storageSnapshot`; `visibilitychange` toggles `body.is-tab-hidden` to pause CSS/SVG keyframes.

## 3. Snap Feed (`rss` v3.0.0)

- **Source:** [src/widgets/rss/](../src/widgets/rss/) (`main.tsx`, `FeedLayouts.tsx`, `ReaderPane.tsx`, `articleReader.ts`, `rssUtils.ts`, `types.ts`, `rss-widget.css`)
- **Manifest:** [widgets/rss/manifest.json](../widgets/rss/manifest.json)
- **Placement:** default `10×6`, min `4×2`, anchor `top-right`, `padding: 12`
- **Permissions:** `storage: true`, `userDefinedOrigins: true`
- **6 Explicit Layouts (`layoutStyle`, no auto-morphing):**
  - `magazine` (default): hero lead story with readable excerpt & responsive card grid
  - `splitReader`: headline rail paired with live in-widget `ReaderPane` (slides full-bleed on narrow widths with Back button)
  - `editorial`: newspaper masthead, hairline rules, and multi-column serif digests
  - `cards`: horizontal scrolling magazine cards with summaries & prev/next controls
  - `briefs`: scannable list with inline expandable summary accordion
  - `ticker`: compact breaking-news strip with prev/next, pause-on-hover, and `visibilitychange` pause
- **In-Widget Reading & Full Article Extraction:**
  - Enriches full RSS/Atom `content:encoded` / `<content>` / `<description>` in memory via `client.http.fetchText()` (strictly parsed into safe semantic blocks — no raw `dangerouslySetInnerHTML`)
  - **Load full article** button requests optional host permission if needed, fetches the article webpage, strips noise, extracts the main body (`articleReader.ts`), and shows a graceful fallback with **Open original ↗** for JS-only/paywalled pages
  - Reader toolbar: `A−/A+` font size, `Sans`/`Serif`/`Mono` font cycle, read/unread toggle, bookmark toggle, prev/next (`j`/`k`), `Esc` to close
- **App Controls & Settings:**
  - Header pills (`All`, `Unread`, `Saved`, + individual feed chips), collapsible keyword search, card surface/opacity/`enableGlassBlur`, ticker speed
  - Segmented settings panel (`Layout` | `Feeds` | `Reading`) preserving OPML import/merge/replace/export, `CHECK_FEED`, and auto-discovered feed titles
- **Caching:** Per-feed `feedCache:<url>` entries seeded from `storageSnapshot`, plus compact `rss:readKeys` (max 400) and `rss:savedArticles` (max 60). Rich parsed article bodies stay in bounded in-memory LRU caches to respect SnapTab's `512 KB` storage quota.

## 4. Pomodoro Focus (`pomodoro` v1.0.0)

- **Source:** [src/widgets/pomodoro/](../src/widgets/pomodoro/) (`main.tsx`, `audioEngine.ts`, `pomodoro-widget.css`)
- **Manifest:** [widgets/pomodoro/manifest.json](../widgets/pomodoro/manifest.json)
- **Audio Assets:** [public/audio/pomodoro/](../public/audio/pomodoro/) (`rain.mp3`, `thunder.mp3`, `waves.mp3`, `fire.mp3`)
- **Placement:** default `7×6`, min `5×5`, anchor `center`, `padding: 14`
- **Permissions:** `storage: true`
- **Timer & Persistence:**
  - Wall-clock timer persistence (`pomodoro:timer` including `endsAt`, `completedSessions`, `todayCount`)
  - Audio toggle persistence (`pomodoro:audio`)
  - Customizable `focusMinutes`, `shortBreakMinutes`, `longBreakMinutes`, `sessionsBeforeLongBreak`, `autoStartBreaks`, `autoStartFocus`, `playChime`, `syncAudioWithTimer`, `showPhaseTabs`, `showSoundBar`
- **Audio Engine (`AmbientAudioEngine`):**
  - Web Audio API with lazy `fetch` + `decodeAudioData` only when a sound channel is toggled on
  - Gapless looping `AudioBufferSourceNode`s with smooth `0.08s` gain fade constant
  - `rain.mp3` loaded with `?v=2` cache-busting query string
  - Soft synthesized completion chime
- **Curated Radio Stations:**
  - `codeRadio` (freeCodeCamp Code Radio), `lofiJapanese`, `lofiStudying`, `lofiBox`, `jazzBox`, `chillhop` (FluxFM ChillHop), plus `custom` (any HTTPS MP3/AAC/OGG stream URL)
- **Cross-Tab Sync & Perf:** Calls `client.claimAudio()` on playback and pauses ambient + radio on `client.onAudioPause()`. Toggles `body.is-tab-hidden` on `visibilitychange` to pause breathing/equalizer CSS animations.

### Sound Attributions (Freesound.org)
- **Rain** — *Ambiance - Heavy Rain Loop* by [DWOBoyle](https://freesound.org/people/DWOBoyle/sounds/136971/) (CC BY 4.0)
- **Thunder** — *230405 Thunder DRY rolling distant low rumbles* by [TRP](https://freesound.org/people/TRP/sounds/717845/) (CC0 1.0)
- **Waves** — *Calm ocean waves* by [SamsterBirdies](https://freesound.org/people/SamsterBirdies/sounds/578524/) (CC0 1.0)
- **Fire** — *Fireplace.wav* by [inchadney](https://freesound.org/people/inchadney/sounds/132534/) (CC0 1.0)

## 5. Dev Pulse (`devPulse` v1.0.0)

- **Source:** [src/widgets/dev-pulse/](../src/widgets/dev-pulse/) (`main.tsx`, `SnakeCanvas.tsx`, `api.ts`, `types.ts`, `dev-pulse-widget.css`)
- **Manifest:** [widgets/dev-pulse/manifest.json](../widgets/dev-pulse/manifest.json)
- **Placement:** default `10×6`, min `6×4`, anchor `bottom-right`, `padding: 14`
- **Permissions:** `storage: true`, `networkOrigins`:
  - `https://api.github.com`
  - `https://github-contributions-api.jogruber.de`
  - `https://leetcode-stats.tashif.codes`
  - `https://leetcode-api-faisalshohag.vercel.app`
- **Features:**
  - `platformMode`: `both` / `github` / `leetcode`
  - GitHub: rolling 365-day contribution heatmap, profile repos/followers, streaks, active days
  - LeetCode: Easy/Medium/Hard difficulty bars, acceptance rate, ranking, streaks, submission calendar (automatically falls back from `leetcode-stats.tashif.codes` to `leetcode-api-faisalshohag.vercel.app`)
  - Demo mode (`showDemoWhenEmpty`) when usernames are not configured
- **Contribution Snake (`SnakeCanvas.tsx`):**
  - High-DPI HTML5 `<canvas>` animated BFS snake that eats active contribution cells
  - `snakeSource` (`combined` / `github` / `leetcode`), `snakeSpeed` (`slow` 5.5, `normal` 9.5, `fast` 15 steps/s)
  - `snakeTheme` (`auto` / `emerald` / `amber` / `ocean` / `violet`)
  - `snakeFps` (`auto` / `30` / `15`; `15` FPS mode forces `1x` DPR)
  - Pauses animation loop immediately when `document.hidden`
- **Caching:** `gh:<username>` and `lc:<username>` entries seeded from `storageSnapshot`, TTL controlled by `refreshMinutes` (minimum 5m).

## Reference Example (`examples/iframe-hello/`)

Minimal zero-dependency vanilla HTML/JS widget demonstrating raw `snaptab:widget:v1` `postMessage` handling (`READY`, `INIT`, `SETTINGS_CHANGED`, `STORAGE_SET`) without React or the TypeScript SDK.
