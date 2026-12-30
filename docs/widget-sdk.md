# Widget SDK & Host Contract (`snaptab:widget:v1`)

Reference specification for SnapTab's widget catalog, manifest schema, `postMessage` protocol, and zero-dependency TypeScript SDK.

## Repository Catalog (`index.json`)

SnapTab resolves GitHub repository URLs automatically:
- `https://github.com/<owner>/<repo>` → `https://raw.githubusercontent.com/<owner>/<repo>/main/index.json`
- `https://github.com/<owner>/<repo>/blob/<branch>/<path>` → raw GitHub URL
- `https://github.com/<owner>/<repo>/tree/<branch>/<subdir>` → raw `<subdir>/index.json`
- Direct `https://.../index.json` (or loopback `http://localhost` / `http://127.0.0.1` for local dev)

```json
{
  "schemaVersion": 1,
  "id": "my-widget-repo",
  "name": "My Widgets",
  "description": "Short summary shown in Widget Store → Repos.",
  "homepage": "https://github.com/<owner>/<repo>",
  "updatedAt": "2026-12-30T00:00:00Z",
  "widgets": [
    {
      "id": "myWidget",
      "name": "My Widget",
      "version": "1.0.0",
      "author": "Author Name",
      "category": "utilities",
      "description": "Description shown in Discover.",
      "manifestUrl": "./widgets/my-widget/manifest.json",
      "runtime": "iframe",
      "tags": ["utility"],
      "permissions": {
        "storage": true,
        "networkOrigins": ["https://api.example.com"]
      }
    }
  ]
}
```

### Validation Rules (enforced by SnapTab & `.github/workflows/validate.yml`)
- `schemaVersion` must be `1`.
- `id` must match `^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}$`.
- Reserved core IDs cannot be used: `search`, `shortcutGrid`.
- Duplicate widget IDs within a catalog fail validation.
- `manifest.id === entry.id` and `manifest.version === entry.version`.
- Valid `category` values for external repos: `time`, `weather`, `news`, `productivity`, `utilities`, `other`. (`core` is reserved for built-in SnapTab widgets.)
- Valid `defaultAnchor` values: `top-left`, `top-center`, `top-right`, `bottom-left`, `bottom-center`, `bottom-right`, `center`.

## Widget Manifest (`manifest.json`)

```json
{
  "schemaVersion": 1,
  "id": "myWidget",
  "name": "My Widget",
  "description": "Shown in the Widget Store.",
  "version": "1.0.0",
  "author": "Your Name",
  "category": "utilities",
  "runtime": "iframe",
  "tags": ["utility"],
  "placement": {
    "defaultSize": { "width": 6, "height": 4 },
    "minSize": { "width": 3, "height": 2 },
    "maxSize": { "width": 16, "height": 12 },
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
    "radius": 24,
    "shadow": 18,
    "padding": 12
  },
  "permissions": {
    "storage": true,
    "networkOrigins": ["https://api.example.com"],
    "userDefinedOrigins": false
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

### `settingsSchema` Field Types (Auto-Generated Settings UI)
If you omit `entry.settingsUrl` (or use `runtime: "declarative"`), SnapTab builds controls automatically from `settingsSchema`:
- `toggle`, `select`, `range`, `number`, `text`, `url`, `color`, `timezone`, `list`, `action`
- Optional `when: { field, equals }` conditional visibility.

## Protocol Messages (`snaptab:widget:v1`)

Defined in `snapTab/src/ui/widgets/sdk/protocol.ts`.

### Host → Widget
| Message `type` | Payload | Purpose |
|---|---|---|
| `INIT` | `{ widgetId, mode, enabled, settings, theme, locale, timezone, storageSnapshot }` | Sent after `READY`. `settings` omits host-owned `visual` styling. |
| `SETTINGS_CHANGED` | `{ settings, enabled? }` | Sent when serialized settings/enabled state changes. |
| `THEME_CHANGED` | `{ theme: { id, tokens } }` | Sent when active SnapTab theme changes. |
| `AUDIO_PAUSE` | *(none)* | Sent when another New Tab hosting the same `widgetId` sends `AUDIO_CLAIM`. |
| `VISIBILITY_CHANGED` | `{ visible: boolean }` | Declared in protocol type; widgets currently also listen to `document.visibilitychange` directly. |
| `RPC_RESPONSE` | `{ requestId, ok, result?, error? }` | Reply to RPC requests. |

### Widget → Host
| Message `type` | RPC? | Payload | Limits / Notes |
|---|---|---|---|
| `READY` | No | *(none)* | Must be sent on load (within 10s or host shows fallback). |
| `STORAGE_GET` | Yes | `{ key }` | Requires `permissions.storage !== false`. |
| `STORAGE_SET` | Yes | `{ key, value }` | Per-widget quota: **512 KB** serialized JSON. |
| `STORAGE_DELETE` | Yes | `{ key }` | Deletes key from `snapTabWidgetData:<widgetId>`. |
| `HTTP_FETCH` | Yes | `{ url, responseType?: "text" \| "json" }` | Origin allowlist + SSRF block + **1 MB** / **10s** cap; text/JSON only. |
| `FEED_FETCH` | Yes | `{ feeds, options }` | Parses RSS/Atom XML in host with per-feed caching (`feedCache:<url>`). |
| `CHECK_FEED` | Yes | `{ feed }` | Validates feed reachability/XML and returns `{ ok: true, title? } \| { ok: false, message }`. |
| `REQUEST_PERMISSIONS` | Yes | `{ urls }` | Prompts Chrome/Firefox optional host permission for origin patterns. |
| `CHECK_PERMISSIONS` | Yes | `{ urls }` | Checks granted optional host permissions without prompting. |
| `DOWNLOAD_FILE` | No | `{ filename, content, mimeType? }` | Allowed extensions: `.opml`, `.xml`, `.json`, `.txt`, `.csv`; filename sanitized to 100 chars. |
| `UPDATE_SETTINGS` | No | `{ patch }` | Shallow-merges partial patch into widget settings in `TabState`. |
| `OPEN_URL` | No | `{ url }` | Opens `http:` / `https:` URL in new tab (`noopener,noreferrer`). |
| `AUDIO_CLAIM` | No | *(none)* | Broadcasts claim via `BroadcastChannel("snaptab:widget-audio")`; other tabs receive `AUDIO_PAUSE`. |
| `NOTIFY_HEIGHT` | No | `{ height }` | Resizes settings iframe (`20 < height < 2400`, host clamps visually to `120..540px`). |

## SDK API (`sdk/snaptab-widget-sdk.ts`)

Copy [sdk/snaptab-widget-sdk.ts](../sdk/snaptab-widget-sdk.ts) into any external widget project (zero runtime dependencies).

> **Maintenance note:** In this repo, `sdk/snaptab-widget-sdk.ts` (public copy-paste SDK) and `src/sdk/snaptab-widget-sdk.ts` (internal import path) must be kept identical.

```ts
import { createSnapTabWidgetClient } from "./snaptab-widget-sdk";

const client = createSnapTabWidgetClient();
const ctx = await client.ready;

// Isolated KV storage (512 KB per widget, backed up in SnapTab JSON export)
await client.storage.set("key", { value: 1 });
const cached = await client.storage.get("key");
await client.storage.delete("key");

// Allowlisted network requests via extension background worker
const json = await client.http.fetchJson("https://api.example.com/data");
const text = await client.http.fetchText("https://api.example.com/data.txt");

// RSS / Atom feeds & optional host permissions
const feeds = await client.feeds.fetch(feedList, {
  maxItems: 8,
  maxItemsPerFeed: 3,
  refreshMinutes: 30,
  forceRefresh: false
});
const check = await client.feeds.check({ id: "hn", title: "HN", url: "https://news.ycombinator.com/rss" });
await client.permissions.check(["https://news.ycombinator.com/rss"]);
await client.permissions.request(["https://news.ycombinator.com/rss"]);

// Host actions
client.updateSettings({ option: true });
client.notifyHeight(360);
client.openUrl("https://example.com");
client.downloadFile("feeds.opml", xml, "text/x-opml+xml");
client.claimAudio();

// Event subscriptions (return unsubscribe function)
const unsubSettings = client.onSettingsChange((settings, enabled) => {});
const unsubTheme = client.onThemeChange((theme) => {});
const unsubAudioPause = client.onAudioPause(() => {});
```

## `WidgetShell` (`src/shared/WidgetShell.tsx`)

All official widgets mount inside `<WidgetShell defaults={defaultSettings}>`:
- Detects mode via `?mode=settings` query parameter.
- Adds `mode-widget` or `mode-settings` class to `document.body`.
- Hydrates `storageSnapshot` from `INIT` and merges `defaults` with `ctx.settings`.
- Deduplicates `SETTINGS_CHANGED` updates by JSON string.
- Automatically observes `document.body` height via `ResizeObserver` in settings mode and sends `NOTIFY_HEIGHT`.

## Theme Tokens

SnapTab ships four global themes: `dark`, `light`, `neon`, `cyberpunk`. On `INIT` and `THEME_CHANGED`, the SDK writes `data-theme="<id>"` and all theme CSS variables onto `document.documentElement`. Commonly used tokens in widgets:

| Token | Role |
|---|---|
| `--theme-text`, `--theme-muted-text` | Primary and secondary foreground text |
| `--theme-accent`, `--theme-accent-strong` | Highlight and interactive accent colors |
| `--theme-surface-elevated`, `--theme-surface-hover` | Elevated card/button surfaces |
| `--theme-border` | Subtle hairline borders |
| `--theme-settings-card-bg` | Settings panel control group background |
| `--theme-input-bg`, `--theme-input-border`, `--theme-input-text` | Text, select, and URL inputs |
| `--theme-primary-bg`, `--theme-primary-text` | Primary action buttons |
| `--theme-danger-bg`, `--theme-danger-text` | Destructive / error states |
| `--theme-success-bg`, `--theme-success-text` | Success / healthy feed badges |
