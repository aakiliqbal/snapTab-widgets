# SnapTab Widgets

Official widget repository for [SnapTab](https://github.com/aakiliqbal/snapTab) — a modular, local-first new tab extension for Chrome and Firefox.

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

| Widget | ID | Runtime | Permissions | Description |
|---|---|---|---|---|
| **Date & Time** | `dateTime` | `iframe` | None | 9 animated clock styles (Digital, stacked vertical, day progress, retro 3D flip, Braun analog, LCD 7-segment, sliding roller, rotating dial, vinyl turntable) with responsive scaling, timezone support, and 60-swatch + hex color picker. |
| **Weather (Breezy Styles)** | `weather` | `iframe` | `storage`, `api.open-meteo.com`, `geocoding-api.open-meteo.com` | 10 Breezy Weather-inspired layouts (Material You Current & Forecast, Day, Day+Week, Clock+Weather, Hourly/Daily Trend curves, Minimal Text) with animated SVG icons, weather-reactive palettes, card/text/font/unit customization, and instant cached startup. |
| **Snap Feed (RSS)** | `rss` | `iframe` | `storage`, `userDefinedOrigins` | RSS/Atom reader with favicons, thumbnails, instant cached startup (`storageSnapshot`), stale-while-revalidate refresh, `All`/`Selected` feed filter, status checks, and OPML import/replace/export. |
| **Pomodoro Focus** | `pomodoro` | `iframe` | `storage` | Animated radial Pomodoro timer with customizable intervals, auto-start & chime options, wall-clock persistence, 4 real Freesound ambient loops (rain, thunder, waves, fire) with mixer, and built-in lofi radio. |
| **Dev Pulse (GitHub & LeetCode)** | `devPulse` | `iframe` | `storage`, `api.github.com`, `github-contributions-api.jogruber.de`, `leetcode-stats.tashif.codes`, `leetcode-api-faisalshohag.vercel.app` | Track GitHub contributions, LeetCode Easy/Medium/Hard solved stats, streaks, and an animated BFS contribution snake (Both / GitHub only / LeetCode only) with instant cached startup. |

---

## Repository Structure

```text
snapTab-widgets/
├── index.json                      # Catalog read by SnapTab Widget Store
├── package.json                    # Vite + React 19 + TypeScript build
├── vite.config.ts                  # Multi-page widget build (base: "/snapTab-widgets/")
├── sdk/
│   └── snaptab-widget-sdk.ts       # Drop-in zero-dependency SDK for third-party widgets
├── scripts/
│   └── serve-local.mjs             # Local CORS dev server rewriting URLs to localhost
├── widgets/
│   ├── date-time/
│   │   ├── index.html
│   │   └── manifest.json
│   ├── weather/
│   │   ├── index.html
│   │   └── manifest.json
│   └── rss/
│       ├── index.html
│       └── manifest.json
├── src/
│   ├── sdk/snaptab-widget-sdk.ts
│   ├── shared/
│   │   ├── WidgetShell.tsx         # Handles INIT, settings sync, & auto height reporting
│   │   └── base.css                # Shared widget & settings panel styling
│   └── widgets/
│       ├── date-time/main.tsx
│       ├── weather/main.tsx
│       └── rss/main.tsx
├── examples/
│   └── iframe-hello/               # Minimal standalone vanilla HTML/JS example
└── .github/workflows/
    ├── validate.yml                # Validates index.json & manifests on push/PR
    └── pages.yml                   # Builds dist/ & deploys to GitHub Pages
```

---

## Running & Testing Locally

### 1. Install dependencies & build widgets

```bash
npm install
npm run build
```

### 2. Start the local Widget Store server

```bash
npm run serve:local
```

This starts a local server with CORS enabled (`Access-Control-Allow-Origin: *`) and serves:
- **Catalog URL:** `http://localhost:4173/snapTab-widgets/index.json`
- Automatically rewrites `https://aakiliqbal.github.io/snapTab-widgets/...` inside `index.json` and `manifest.json` to `http://localhost:4173/snapTab-widgets/...` in memory (production manifests are never modified).
- Sets the catalog ID to `snaptab-local` (**SnapTab Local Widgets**) so it is easy to distinguish from the official GitHub repo.

> **Custom port:** `PORT=5000 npm run serve:local`

### 3. Connect SnapTab to your local store

1. Open SnapTab in Chrome or Firefox (either `npm run dev` or your unpacked `dist/` build).
2. Click the **Store icon** (left of the Settings gear icon).
3. Go to **Repos**:
   - Toggle **off** **SnapTab Official Widgets** (if testing overrides for `dateTime`, `weather`, or `rss`).
   - Paste `http://localhost:4173/snapTab-widgets/index.json` and click **Add Repo**.
4. Go to **Discover**:
   - Click **Install** (or **Switch to SnapTab Local Widgets** if already installed from the official repo).
5. After editing widget source code:
   - Run `npm run build` in this repo.
   - Refresh the SnapTab new tab page (HTML, `index.json`, and `manifest.json` use `Cache-Control: no-store` to pick up rebuilds immediately, while content-hashed `/assets/*` bundles use immutable caching so new tabs open fast).

---

## How to Add a New Widget to This Repo

1. **Choose a unique ID** matching `^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}$`.
   - Reserved core IDs that **cannot** be used: `search`, `shortcutGrid`.
2. **Create the widget files:**
   - `widgets/<id>/index.html` — loads `/src/widgets/<id>/main.tsx`.
   - `widgets/<id>/manifest.json` — defines metadata, size constraints, permissions, defaults, and entry URLs.
   - `src/widgets/<id>/main.tsx` — renders both the widget view (`mode === "widget"`) and optional custom settings UI (`mode === "settings"` when `?mode=settings` is loaded).
3. **Register the Vite entry** in `vite.config.ts`:
   ```ts
   rollupOptions: {
     input: {
       // ...existing entries
       myWidget: resolve(__dirname, "widgets/my-widget/index.html")
     }
   }
   ```
4. **Register the widget** in `index.json`:
   ```json
   {
     "id": "myWidget",
     "name": "My Widget",
     "version": "1.0.0",
     "author": "Your Name",
     "category": "utilities",
     "description": "What your widget does.",
     "manifestUrl": "./widgets/my-widget/manifest.json",
     "runtime": "iframe",
     "tags": ["utility"]
   }
   ```
5. **Copy the manifest on deploy** in `.github/workflows/pages.yml` (`cp widgets/<id>/manifest.json dist/widgets/<id>/manifest.json`).
6. **Build & test locally:** `npm run build && npm run serve:local`.

---

## Creating Your Own Third-Party Widget Repository

Anyone can publish a separate GitHub repo that SnapTab users can add via **Widget Store → Repos**.

### Two Supported Runtimes

| Runtime | Best for | Store compliance |
|---|---|---|
| **`iframe`** | Full custom React, Vue, Svelte, vanilla JS, or Canvas widgets with custom settings panels (`entry.settingsUrl`). | Runs inside a strictly sandboxed opaque-origin `<iframe>` (`allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox`). |
| **`declarative`** | Lightweight JSON-only widgets using SnapTab core primitives (`clock`, `httpJson`, `feed`, `static`) and auto-generated `settingsSchema`. | Zero remote JS; renders natively inside SnapTab with instant offline startup. |

### Minimal `manifest.json` Example (`iframe`)

```json
{
  "schemaVersion": 1,
  "id": "myWidget",
  "name": "My Widget",
  "description": "A short description shown in the Widget Store.",
  "version": "1.0.0",
  "author": "Your Name",
  "category": "utilities",
  "runtime": "iframe",
  "placement": {
    "defaultSize": { "width": 6, "height": 3 },
    "minSize": { "width": 3, "height": 2 },
    "resizeAxis": "both",
    "defaultAnchor": "bottom-right",
    "defaultZIndex": 8
  },
  "visualDefaults": {
    "showBackground": true,
    "backgroundColor": "#0f172a",
    "backgroundOpacity": 26,
    "showBorder": false,
    "borderColor": "#ffffff",
    "borderOpacity": 18,
    "radius": 22,
    "shadow": 18,
    "padding": 12
  },
  "permissions": {
    "storage": true,
    "networkOrigins": ["https://api.example.com"]
  },
  "settingsSchema": [],
  "defaultSettings": {
    "greeting": "Hello!"
  },
  "entry": {
    "url": "https://<you>.github.io/<repo>/widgets/my-widget/index.html",
    "settingsUrl": "https://<you>.github.io/<repo>/widgets/my-widget/index.html?mode=settings"
  }
}
```

### Valid `category` Values
`time` · `weather` · `news` · `productivity` · `utilities` · `other`

### Valid `defaultAnchor` Values
`top-left` · `top-center` · `top-right` · `bottom-left` · `bottom-center` · `bottom-right` · `center`

### Permissions Explained

- `storage: true` — grants isolated per-widget KV storage (`snapTabWidgetData:<id>`), automatically included in SnapTab JSON backup export/import.
- `networkOrigins: ["https://api.example.com"]` — allowlist for `client.http.fetchText` / `fetchJson` via SnapTab's host proxy. Requests to undeclared origins are blocked.
- `userDefinedOrigins: true` — allows fetching URLs entered explicitly by the user (e.g., RSS feed URLs) after checking/requesting Chrome/Firefox optional host permissions.

---

## SnapTab Widget SDK (`snaptab-widget-sdk.ts`)

Copy [sdk/snaptab-widget-sdk.ts](./sdk/snaptab-widget-sdk.ts) into any widget project (zero dependencies):

```ts
import { createSnapTabWidgetClient } from "./snaptab-widget-sdk";

const client = createSnapTabWidgetClient();

const ctx = await client.ready;
// ctx.widgetId, ctx.mode ("widget" | "settings"), ctx.enabled,
// ctx.settings, ctx.theme ({ id, tokens }), ctx.locale, ctx.timezone, ctx.storageSnapshot

// Storage (scoped to your widget ID; persisted across reloads & backups)
await client.storage.set("count", 1);
const count = await client.storage.get<number>("count");
await client.storage.delete("count");

// Network (strictly enforced against manifest.permissions.networkOrigins)
const data = await client.http.fetchJson("https://api.example.com/status");
const text = await client.http.fetchText("https://api.example.com/data.txt");

// RSS / Atom feeds & optional host permissions
const feedResult = await client.feeds.fetch(feeds, {
  maxItems: 8,
  maxItemsPerFeed: 3,
  refreshMinutes: 30,
  forceRefresh: false
});
const check = await client.feeds.check({ id: "hn", title: "HN", url: "https://news.ycombinator.com/rss" });
await client.permissions.request(["https://news.ycombinator.com/rss"]);
await client.permissions.check(["https://news.ycombinator.com/rss"]);

// Host actions
client.updateSettings({ greeting: "Hi!" });       // Persist partial settings patch
client.notifyHeight(320);                         // Resize settings iframe height
client.openUrl("https://example.com");            // Safe http/https external link
client.downloadFile("feeds.opml", xml, "text/x-opml+xml"); // .opml/.xml/.json/.txt/.csv

// Live updates
const unsubSettings = client.onSettingsChange((settings, enabled) => {});
const unsubTheme = client.onThemeChange((theme) => {});
```

### Theming

SnapTab automatically applies the active theme's CSS custom properties (`dark`, `light`, `neon`, `cyberpunk`) onto `document.documentElement` inside your iframe:
- `--theme-text`, `--theme-muted-text`, `--theme-accent`
- `--theme-surface-elevated`, `--theme-surface-hover`, `--theme-border`
- `--theme-settings-card-bg`, `--theme-input-bg`, `--theme-input-border`, `--theme-input-text`
- `--theme-primary-bg`, `--theme-primary-text`, `--theme-danger-bg`, `--theme-danger-text`

For crisp responsive layouts, use `container-type: size` with `cqw`/`cqh` sizing (see `src/widgets/weather/weather-widget.css` and `src/widgets/date-time/date-time-widget.css`).

---

## Sound Attribution (Pomodoro Focus)

Ambient field recordings in `public/audio/pomodoro/` are trimmed, warm-EQ sculpted, gently compressed, and crossfaded into seamless loops from [Freesound.org](https://freesound.org/):

- **Rain** — *Ambiance - Heavy Rain Loop* by [DWOBoyle](https://freesound.org/people/DWOBoyle/sounds/136971/) (CC BY 4.0)
- **Thunder** — *230405 Thunder DRY rolling distant low rumbles* by [TRP](https://freesound.org/people/TRP/sounds/717845/) (CC0 1.0)
- **Waves** — *Calm ocean waves* by [SamsterBirdies](https://freesound.org/people/SamsterBirdies/sounds/578524/) (CC0 1.0)
- **Fire** — *Fireplace.wav* by [inchadney](https://freesound.org/people/inchadney/sounds/132534/) (CC0 1.0)

---

## Deploying to GitHub Pages

1. Push your repository to GitHub (`main` branch).
2. Open **Settings → Pages** in your GitHub repository.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. Run (or push to trigger) the **Build and Deploy Widgets to GitHub Pages** workflow (`.github/workflows/pages.yml`).
5. Your widgets will be served at `https://<username>.github.io/<repo>/widgets/<id>/index.html`.

---

## Troubleshooting

- **Widget shows blank / *"did not respond"*:**
  - Confirm `entry.url` returns `200 OK` and sends `Access-Control-Allow-Origin: *` for module scripts/assets.
  - Ensure your widget posts `{ protocol: "snaptab:widget:v1", type: "READY" }` to `window.parent` on startup (handled automatically by `createSnapTabWidgetClient()`).
  - If you switched from the official repo to a local repo, click **Switch to SnapTab Local Widgets** in **Widget Store → Discover** so the cached manifest URL updates.
- **Form button clicks don't work inside settings iframe:**
  - SnapTab enables `allow-forms` on widget sandboxes; using explicit `onClick` handlers or `<form onSubmit>` both work.
- **Network request says *"Blocked request to undeclared origin"*:**
  - Add the exact origin (e.g. `"https://geocoding-api.open-meteo.com"`) to `permissions.networkOrigins` in `manifest.json` and reinstall/update the widget in SnapTab.
- **Local repo URL rejected:**
  - Only `https://` and loopback (`http://localhost` / `http://127.0.0.1`) URLs are allowed.
- **RSS feeds fail with *"permission"* error:**
  - Click **Check feeds** or **Grant feed access** so Chrome/Firefox prompts for the feed domain's optional host permission.
- **Backing up widgets:**
  - SnapTab's **Settings → Backup → Export** includes all widget settings, placements, visual styles, installed manifests, repository URLs, and scoped `snapTabWidgetData:*` storage. **Import** restores all of them automatically.
- **Avoid loading flashes on new tabs:**
  - `WidgetShell.tsx` exposes `storageSnapshot` from `INIT` and deduplicates `onSettingsChange` payloads by JSON. Read initial cached data synchronously from `storageSnapshot` and keep existing content visible during background refreshes (stale-while-revalidate), like `weather` and `rss`.
