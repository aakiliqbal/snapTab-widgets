# SnapTab Widgets

Official widget repository for [SnapTab](https://github.com/aakiliqbal/snapTab) — a modular, local-first new tab extension for Chrome and Firefox (MV3).

SnapTab uses a **Komikku-style repository model**: users paste a repository URL (GitHub or HTTPS `index.json`) inside **Widget Store → Repos**, browse the merged catalog, and install, update, switch, or uninstall widgets directly.

## Official Repository URL

Paste this into **SnapTab → Widget Store → Repos → Add Repository URL**:

```text
https://github.com/aakiliqbal/snapTab-widgets
```

SnapTab automatically resolves GitHub repo URLs to:

```text
https://raw.githubusercontent.com/aakiliqbal/snapTab-widgets/main/index.json
```

---

## Included Official Widgets

| Widget | ID | Version | Permissions | Highlights |
|---|---|---|---|---|
| **Date & Time** | `dateTime` | `2.1.0` | None | 9 animated clock styles (Digital, Vertical, Day Progress, Flip, Braun Analog, LCD 7-Segment, Roller, Rotating Dial, Vinyl), timezone support, 60-swatch + hex palette, hardware colors, and visibility resync. |
| **Weather (Breezy Styles)** | `weather` | `3.0.0` | `storage`, `api.open-meteo.com`, `geocoding-api.open-meteo.com` | 10 Breezy Weather-inspired layouts, animated SVG icons, hourly/daily trend curves, glass blur toggle, hidden-tab animation pause, and cached instant startup. |
| **Snap Feed (RSS)** | `rss` | `3.0.0` | `storage`, `userDefinedOrigins` | News-reader widget with 6 explicit layouts (Magazine, Split Reader, Editorial, Story Cards, Briefs, Ticker), in-widget reader with **Load full article**, bookmarks, unread tracking, search, OPML import/export, and stale-while-revalidate caching. |
| **Pomodoro Focus** | `pomodoro` | `1.0.0` | `storage` | Radial SVG timer with wall-clock persistence, 4 lazy-decoded Freesound ambient loops (rain, thunder, waves, fire), 6 curated lofi/focus radio stations + custom stream, cross-tab audio handoff, and hidden-tab animation pause. |
| **Dev Pulse (GitHub & LeetCode)** | `devPulse` | `1.0.0` | `storage`, `api.github.com`, `github-contributions-api.jogruber.de`, `leetcode-stats.tashif.codes`, `leetcode-api-faisalshohag.vercel.app` | GitHub contributions, LeetCode solved stats & difficulty bars, streaks, and animated high-DPI BFS contribution snake with configurable FPS cap (`auto`/`30`/`15`) and hidden-tab pause. |

---

## Documentation

| Document | Contents |
|---|---|
| [docs/architecture.md](./docs/architecture.md) | System architecture, host ↔ iframe RPC sequence diagram, sandbox/SSRF security model, caching, Battery Saver design, and CI/CD pipeline. |
| [docs/widget-sdk.md](./docs/widget-sdk.md) | Complete `snaptab:widget:v1` protocol messages, `index.json` & `manifest.json` schemas, `snaptab-widget-sdk.ts` API reference, `WidgetShell`, and theme tokens. |
| [docs/widgets.md](./docs/widgets.md) | Technical reference for all 5 official widgets, cache keys, endpoints, settings, performance controls, and sound attributions. |
| [docs/development.md](./docs/development.md) | Local dev server workflow, adding new widgets, SDK sync rule, publishing third-party repos, and troubleshooting. |

---

## Repository Structure

```text
snapTab-widgets/
├── index.json                      # Catalog read by SnapTab Widget Store
├── package.json                    # Vite 7 + React 19 + TypeScript 5.9 + lucide-react
├── vite.config.ts                  # Multi-page widget build (base: "/snapTab-widgets/")
├── tsconfig.json                   # Strict TypeScript configuration
├── sdk/
│   └── snaptab-widget-sdk.ts       # Drop-in zero-dependency SDK for third-party widgets
├── scripts/
│   └── serve-local.mjs             # Local CORS dev server rewriting URLs to localhost:4173
├── public/
│   └── audio/pomodoro/             # Seamless Freesound ambient loops (fire, rain, thunder, waves)
├── widgets/
│   ├── date-time/                  # index.html + manifest.json
│   ├── weather/                    # index.html + manifest.json
│   ├── rss/                        # index.html + manifest.json
│   ├── pomodoro/                   # index.html + manifest.json
│   └── dev-pulse/                  # index.html + manifest.json
├── src/
│   ├── sdk/snaptab-widget-sdk.ts   # Kept in sync with sdk/snaptab-widget-sdk.ts
│   ├── shared/
│   │   ├── WidgetShell.tsx         # Handles INIT, storageSnapshot, settings dedupe, & height reporting
│   │   └── base.css                # Shared widget & settings panel styling
│   └── widgets/
│       ├── date-time/              # main.tsx, ClockStyles.tsx, clock-styles.css, date-time-widget.css
│       ├── weather/                # main.tsx, WidgetViews.tsx, TrendCharts.tsx, WeatherIcons.tsx, api.ts, types.ts
│       ├── rss/                    # main.tsx, FeedLayouts.tsx, ReaderPane.tsx, articleReader.ts, rssUtils.ts, types.ts, rss-widget.css
│       ├── pomodoro/               # main.tsx, audioEngine.ts, pomodoro-widget.css
│       └── dev-pulse/              # main.tsx, SnakeCanvas.tsx, api.ts, types.ts, dev-pulse-widget.css
├── examples/
│   └── iframe-hello/               # Minimal standalone vanilla HTML/JS SDK example
├── docs/                           # Architecture, SDK contract, widget reference, dev guide
└── .github/workflows/
    ├── validate.yml                # Validates index.json & manifests + runs tsc/vite build
    └── pages.yml                   # Builds dist/, copies catalog/manifests/examples, deploys Pages
```

---

## Quick Start (Local Development)

```bash
npm install
npm run build
npm run serve:local
```

Then add `http://localhost:4173/snapTab-widgets/index.json` under **SnapTab → Widget Store → Repos**. See [docs/development.md](./docs/development.md) for full instructions and troubleshooting.

---

## SDK Quick Example

Copy [sdk/snaptab-widget-sdk.ts](./sdk/snaptab-widget-sdk.ts) into any external widget repo (zero dependencies):

```ts
import { createSnapTabWidgetClient } from "./snaptab-widget-sdk";

const client = createSnapTabWidgetClient();
const ctx = await client.ready; // settings, theme, locale, timezone, storageSnapshot

await client.storage.set("count", 1);
const data = await client.http.fetchJson("https://api.example.com/status");
client.updateSettings({ greeting: "Hi!" });
client.claimAudio(); // pause same widgetId in other open new tabs
const unsubPause = client.onAudioPause(() => {});
```

See [docs/widget-sdk.md](./docs/widget-sdk.md) for the full RPC list, manifest rules, permissions, and theme tokens.

---

## Sound Attribution (Pomodoro Focus)

Ambient field recordings in `public/audio/pomodoro/` are trimmed, warm-EQ sculpted, gently compressed, and crossfaded into seamless loops from [Freesound.org](https://freesound.org/):

- **Rain** — *Ambiance - Heavy Rain Loop* by [DWOBoyle](https://freesound.org/people/DWOBoyle/sounds/136971/) (CC BY 4.0)
- **Thunder** — *230405 Thunder DRY rolling distant low rumbles* by [TRP](https://freesound.org/people/TRP/sounds/717845/) (CC0 1.0)
- **Waves** — *Calm ocean waves* by [SamsterBirdies](https://freesound.org/people/SamsterBirdies/sounds/578524/) (CC0 1.0)
- **Fire** — *Fireplace.wav* by [inchadney](https://freesound.org/people/inchadney/sounds/132534/) (CC0 1.0)
