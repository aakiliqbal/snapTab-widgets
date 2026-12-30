# Architecture Design

This document describes the architecture of **SnapTab Widgets** and how it integrates with the [SnapTab](https://github.com/aakiliqbal/snapTab) browser extension (Chrome & Firefox MV3, currently `v1.0.9`).

## System Overview

SnapTab separates its always-installed core shell (**Search** and **Shortcut Grid**) from optional widgets distributed via a **Komikku-style repository model**. `snapTab-widgets` is the default official repository, built as a multi-page Vite + React 19 + TypeScript application and deployed to GitHub Pages.

```mermaid
flowchart LR
  subgraph Host["SnapTab Extension (Chrome / Firefox MV3)"]
    Store["Widget Store Drawer"]
    Canvas["CanvasWidgetHost"]
    IFrameHost["IFrameWidgetHost"]
    Bridge["WidgetHostBridge"]
    DataStore["widgetDataStore (snapTabWidgetData:*)"]
    Bg["background.js (SNAPTAB_HOST_FETCH)"]
    BC["BroadcastChannel (snaptab:widget-audio)"]
  end

  subgraph Repo["snapTab-widgets (GitHub Pages / Local Server)"]
    Index["index.json"]
    Manifest["widgets/*/manifest.json"]
    Bundle["dist/widgets/*/index.html + /assets/*"]
    Audio["dist/audio/pomodoro/*.mp3"]
  end

  Store -- "fetch & validate" --> Index
  Store -- "install / update" --> Manifest
  Canvas --> IFrameHost
  IFrameHost -- "sandboxed iframe" --> Bundle
  Bundle -- "lazy fetch" --> Audio
  IFrameHost <-->|"postMessage (snaptab:widget:v1)"| Bridge
  Bridge --> DataStore
  Bridge --> Bg
  IFrameHost <-->|"AUDIO_CLAIM / AUDIO_PAUSE"| BC
```

## Runtime Model

SnapTab supports three widget runtimes (defined in `snapTab/src/domain/widgetContract.ts`):

| Runtime | Used By | Isolation | Remote JS |
|---|---|---|---|
| `builtin` | Core `search`, `shortcutGrid` | Native React inside extension page | None |
| `declarative` | Store-safe third-party JSON widgets | Rendered by SnapTab primitives (`clock`, `httpJson`, `feed`, `static`) | None |
| `iframe` | All 5 official widgets in this repo + custom third-party web apps | `<iframe sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox">` (opaque origin `"null"`) | Hosted on HTTPS (GitHub Pages) or loopback (`localhost` / `127.0.0.1`) |

Every official widget compiles to its own HTML entry point (`widgets/<id>/index.html`) that handles both runtime views:
- **Widget view:** `entry.url` (`mode === "widget"`)
- **Custom settings panel:** `entry.settingsUrl` with `?mode=settings` (`mode === "settings"`)

## Host ↔ Widget Communication (`snaptab:widget:v1`)

All communication crosses the opaque-origin iframe boundary through typed `postMessage` frames verified by `event.source === iframeRef.current?.contentWindow` and `event.origin === "null" || event.origin === expectedOrigin`.

```mermaid
sequenceDiagram
  participant W as Widget Iframe (WidgetShell)
  participant H as IFrameWidgetHost
  participant B as WidgetHostBridge
  participant D as widgetDataStore
  participant X as background.js

  W->>H: READY
  H->>D: storageSnapshot()
  D-->>H: cached KV map (snapTabWidgetData:<id>)
  H->>W: INIT (settings, theme, locale, timezone, storageSnapshot)
  Note over W: Render cached data synchronously (zero loading flash)
  W->>H: HTTP_FETCH / FEED_FETCH (requestId)
  H->>B: validate origin allowlist & optional permissions
  B->>X: SNAPTAB_HOST_FETCH
  X-->>B: response (max 1 MB, 10s timeout)
  B-->>H: result / error
  H-->>W: RPC_RESPONSE (requestId, ok, result/error)
  W->>H: STORAGE_SET (updated cache)
  W->>H: UPDATE_SETTINGS (partial patch)
  H->>W: SETTINGS_CHANGED / THEME_CHANGED (JSON-deduplicated)
```

### Key Design Properties

- **Single readiness lifecycle:** `IFrameWidgetHost` resets `isReady` only when the actual `entryUrl` changes — never during drag, resize, or placement re-renders.
- **Deduplicated updates:** Both `IFrameWidgetHost` and `WidgetShell` serialize payloads with `JSON.stringify` before dispatching/applying `SETTINGS_CHANGED` and `THEME_CHANGED`, preventing unnecessary iframe re-renders.
- **Auto-height settings panels:** In `mode === "settings"`, `WidgetShell` observes `document.body` with `ResizeObserver` and posts `NOTIFY_HEIGHT`. The host clamps the settings iframe between `120px` and `540px`.
- **Cross-tab audio handoff:** Widgets that play audio (`pomodoro`) call `client.claimAudio()` on playback start. `IFrameWidgetHost` broadcasts `{ type: "AUDIO_CLAIM", widgetId, instanceId }` over `BroadcastChannel("snaptab:widget-audio")`. All other tabs hosting the same `widgetId` receive `AUDIO_PAUSE` and stop playback immediately.

## Security & Permissions Model

### Extension & Sandbox Boundaries
- SnapTab MV3 manifest permissions (as of `v1.0.9`): `storage`, `unlimitedStorage`, `activeTab`, `scripting`, plus `optional_host_permissions: ["http://*/*", "https://*/*"]`. (Unused `tabs` permission was removed in `0fe53ed`.)
- Widget iframes omit `allow-same-origin` and set `referrerPolicy="no-referrer"`, isolating remote JS from extension storage, cookies, and APIs.
- External links go through `OPEN_URL`, which accepts only `http:` and `https:` and opens with `noopener,noreferrer`.
- Downloads (`DOWNLOAD_FILE`) sanitize filenames (max 100 chars) and allow only `.opml`, `.xml`, `.json`, `.txt`, and `.csv`.

### Per-Widget Permissions (`manifest.permissions`)
| Field | Enforcement |
|---|---|
| `storage: true` | Grants isolated KV namespace `snapTabWidgetData:<widgetId>` in `extension.storage.local` (fallback `localStorage`), capped at **512 KB** per widget. Automatically included in SnapTab JSON backup export/import. |
| `networkOrigins: string[]` | Strict origin allowlist enforced by `isOriginAllowedForWidget()` in `hostBridge.ts`. Undeclared origins are rejected before reaching `background.js`. |
| `userDefinedOrigins: true` | Allows requests to user-entered origins (used by **Snap Feed (RSS)**) after checking/requesting Chrome/Firefox optional host permissions via `REQUEST_PERMISSIONS` / `CHECK_PERMISSIONS`. |
| `clipboard?: boolean` | Declared in host contract schema for future widgets. |

### Background Proxy Guardrails (`public/background.js`)
`SNAPTAB_HOST_FETCH` (and `SNAPTAB_FETCH_RSS_FEED`) enforce:
- `http:` / `https:` protocols only.
- **SSRF / private-host blocking:** blocks `localhost`, `*.localhost`, `::1`, `10.0.0.0/8`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, and `192.168.0.0/16` (checked before fetch and after redirects).
- **10 s** abort timeout (`fetchTimeoutMs = 10_000`).
- **1 MB** response size limit (`maxResponseBytes = 1_000_000`).
- Rejects binary content types (`image/*`, `audio/*`, `video/*`, `application/octet-stream`).

## Caching & Instant Startup Strategy

1. **Synchronous snapshot boot:** `IFrameWidgetHost` sends `ctx.storageSnapshot` inside `INIT`. `weather`, `rss`, and `devPulse` render cached state immediately on new tabs, and `pomodoro` restores wall-clock timer (`endsAt`) and audio toggle state without waiting for extra RPC round trips.
2. **Stale-while-revalidate refresh:** When cached data exists, widgets keep it visible while refreshing in the background and fall back silently to cache if offline or rate-limited.
3. **HTTP caching tiers:**
   - `index.json`, `manifest.json`, and `widgets/*/index.html` use `Cache-Control: no-store` locally so rebuilds show up immediately.
   - Content-hashed Vite bundles (`/assets/*`) and static ambient loops (`/audio/*`) use `Cache-Control: public, max-age=31536000, immutable`.
4. **Repository merging:** SnapTab merges enabled repo catalogs with `isDefault` (official) repos processed first so official widget IDs win if duplicated by a third-party repo. Uninstalling a widget performs a soft uninstall (retaining settings, placement, and `snapTabWidgetData:<id>` until explicitly reset).

## Performance & Battery Saver Design

Every widget in this repo is tuned to keep New Tab CPU, GPU, and RAM low across both high-refresh displays and battery-constrained hardware:

- **Lazy iframe mounting:** `IFrameWidgetHost` renders widget iframes with `loading="lazy"`.
- **Hidden-tab pause (`document.visibilitychange`):**
  - `date-time`: resyncs clock immediately when tab becomes visible again.
  - `dev-pulse`: stops `SnakeCanvas` `requestAnimationFrame` loop while `document.hidden`.
  - `pomodoro`: toggles `body.is-tab-hidden` to pause breathing/equalizer CSS animations.
  - `rss`: toggles `body.is-tab-hidden` and pauses Ticker rotation interval & progress animation while hidden.
  - `weather`: toggles `body.is-tab-hidden` to pause animated SVG/CSS keyframes.
- **Configurable GPU/CPU knobs:**
  - `dev-pulse` exposes `snakeFps` (`"auto" | "30" | "15"`); `15` FPS mode also clamps canvas backing store to `1x` DPR.
  - `rss` and `weather` expose `enableGlassBlur` to disable `backdrop-filter` blur where needed.
- **Lazy audio decoding:** `AmbientAudioEngine` in `pomodoro` fetches and decodes MP3 buffers only when a user actually turns on a channel, caching decoded `AudioBuffer`s in memory for gapless looping.
- **Container-query responsive CSS:** Widgets use `container-type: size` with `cqw`/`cqh` units so resizing triggers lightweight CSS layout adaptation without JS resize loops.

## Build, Validation & Deployment

```text
snapTab-widgets/
├── index.json                      # Catalog read by SnapTab Widget Store
├── package.json                    # React 19, Vite 7, TypeScript 5.9, lucide-react
├── vite.config.ts                  # Multi-page build (base: "/snapTab-widgets/")
├── tsconfig.json                   # Strict ES2022 + bundler resolution
├── sdk/snaptab-widget-sdk.ts       # Drop-in zero-dependency SDK for external repos
├── scripts/serve-local.mjs         # Local CORS dev server with URL rewriting (port 4173)
├── public/audio/pomodoro/*.mp3     # Ambient loop assets (fire, rain, thunder, waves)
├── widgets/<name>/                 # index.html entry + manifest.json per widget
├── src/
│   ├── sdk/snaptab-widget-sdk.ts   # Kept identical to sdk/snaptab-widget-sdk.ts
│   ├── shared/
│   │   ├── WidgetShell.tsx         # INIT handshake, settings dedupe, ResizeObserver height
│   │   └── base.css                # Shared tokens, reset, settings form controls
│   └── widgets/
│       ├── date-time/              # main.tsx, ClockStyles.tsx, *.css
│       ├── weather/                # main.tsx, WidgetViews.tsx, TrendCharts.tsx, WeatherIcons.tsx, api.ts, types.ts, *.css
│       ├── rss/                    # main.tsx, FeedLayouts.tsx, ReaderPane.tsx, articleReader.ts, rssUtils.ts, types.ts, *.css
│       ├── pomodoro/               # main.tsx, audioEngine.ts, *.css
│       └── dev-pulse/              # main.tsx, SnakeCanvas.tsx, api.ts, types.ts, *.css
├── examples/iframe-hello/          # Standalone vanilla HTML/JS SDK reference
├── docs/                           # Architecture, SDK contract, widget specs, dev guide
└── .github/workflows/
    ├── validate.yml                # Validates index.json + manifests, runs npm ci && npm run build
    └── pages.yml                   # Validates, builds, dynamically copies index & manifests, deploys Pages
```

- **Cross-browser compatibility:** SnapTab ships both Chrome MV3 (`dist/`) and Firefox MV3 (`dist-firefox/` with `background.scripts` and `data_collection_permissions: { required: ["none"] }`) using a `globalThis.browser ?? globalThis.chrome` shim. Widgets require zero browser-specific code.
- **GitHub Pages deployment:** `.github/workflows/pages.yml` dynamically iterates `index.json` entries to copy every `manifest.json` into `dist/`, plus `index.json` and `examples/`.
