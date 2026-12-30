# Development & Contributing Guide

## Running & Testing Locally

### 1. Install dependencies & build
```bash
npm install
npm run build
```

### 2. Start the local Widget Store server
```bash
npm run serve:local
```
`scripts/serve-local.mjs` starts a CORS-enabled server on `http://localhost:4173/snapTab-widgets/index.json` (override with `PORT=5000 npm run serve:local`):
- Rewrites `https://aakiliqbal.github.io/snapTab-widgets` inside `index.json` and `manifest.json` to `http://localhost:<port>/snapTab-widgets` in memory without modifying tracked files.
- Sets catalog ID to `snaptab-local` (**SnapTab Local Widgets**) so it is easy to distinguish from the official repo.
- Serves HTML, `index.json`, and `manifest.json` with `Cache-Control: no-store` for instant reload after `npm run build`.
- Serves hashed `/assets/*` and `/audio/*` with `Cache-Control: public, max-age=31536000, immutable`.

### 3. Connect SnapTab to the local store
1. Open SnapTab → **Widget Store** (store icon left of the gear icon) → **Repos**.
2. Toggle off **SnapTab Official Widgets** if testing overrides of official widget IDs.
3. Paste `http://localhost:4173/snapTab-widgets/index.json` and click **Add Repo**.
4. In **Discover**, click **Install** (or **Switch to SnapTab Local Widgets**).
5. After editing any widget, run `npm run build` and refresh the SnapTab new tab.

> **Known quirk:** If `npm run serve:local` is **not** running when adding `http://localhost:4173/...`, SnapTab's `widgetRepoClient.ts` falls back from the failed direct `fetch()` to `background.js` `hostFetch`, which intentionally blocks loopback hosts and displays `"URL points to a private or local host."`. Make sure the local server is running first.

## Adding a New Widget

1. **Pick a unique ID** matching `^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}$` (not `search` or `shortcutGrid`).
2. **Create widget entry & manifest:**
   - `widgets/<folder>/index.html` loading `/src/widgets/<folder>/main.tsx`.
   - `widgets/<folder>/manifest.json` (`schemaVersion: 1`, matching `id` & `version`, valid `category` & `defaultAnchor`).
3. **Create source files** under `src/widgets/<folder>/` using `WidgetShell` to render both `mode === "widget"` and `mode === "settings"`.
4. **Register Vite input** in `vite.config.ts` under `build.rollupOptions.input`.
5. **Register in `index.json`** with matching `id`, `version`, `category`, `runtime`, `manifestUrl`, and `permissions`.
6. **Verify locally:** `npm run build && npm run serve:local`.
   - No workflow edits are needed: `.github/workflows/pages.yml` automatically copies every `manifest.json` listed in `index.json` into `dist/`.

## SDK Maintenance Rule

`sdk/snaptab-widget-sdk.ts` (standalone copy for third-party authors) and `src/sdk/snaptab-widget-sdk.ts` (imported by `WidgetShell.tsx`) must stay identical. When syncing updates from `snapTab`, copy to both paths and verify with:

```bash
diff -u sdk/snaptab-widget-sdk.ts src/sdk/snaptab-widget-sdk.ts
```

## Publishing a Third-Party Widget Repository

1. Fork or scaffold a repo with `index.json`, `widgets/<id>/manifest.json`, and built HTML/JS/CSS assets.
2. Push to GitHub (`main` branch).
3. Enable **Settings → Pages → Source: GitHub Actions**.
4. Users add `https://github.com/<you>/<repo>` inside **SnapTab → Widget Store → Repos**.

## Troubleshooting

- **Widget stays blank / *"did not respond"*:**
  - Verify `entry.url` returns `200 OK` with `Access-Control-Allow-Origin: *` for module scripts/assets.
  - Confirm the widget posts `{ protocol: "snaptab:widget:v1", type: "READY" }` within 10s (`createSnapTabWidgetClient()` does this automatically).
  - If switching between official and local catalogs, click **Switch to SnapTab Local Widgets** in **Discover**.
- ***"Blocked request to undeclared origin"*:**
  - Add the exact origin (`https://api.example.com`) to `permissions.networkOrigins` in `manifest.json`, rebuild, and update/reinstall the widget in SnapTab.
- ***"URL points to a private or local host."*:**
  - For local testing, ensure `npm run serve:local` is running on the expected port.
  - For remote APIs, `SNAPTAB_HOST_FETCH` blocks private/loopback IPs by design (SSRF protection).
- **RSS feeds fail with permission error:**
  - Run **Check feeds** or **Grant feed access** in Snap Feed settings so Chrome/Firefox prompts for the domain's optional host permission.
- **Loading flashes on new tab:**
  - Seed initial React state synchronously from `storageSnapshot` returned in `INIT`, keep existing data rendered during background refresh, and rely on `WidgetShell`'s JSON settings deduplication.
- **Backups:**
  - SnapTab's **Settings → Backup → Export** automatically includes widget placements, settings, installed manifests, repo URLs, and all `snapTabWidgetData:*` stores.
