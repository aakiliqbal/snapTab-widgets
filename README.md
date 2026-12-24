# SnapTab Official Widgets Repository

This repository hosts official widgets for [SnapTab](https://github.com/aakiliqbal/snapTab), fetched directly through SnapTab's **Widget Store** (Komikku-style repository model).

Users can paste this repository URL into SnapTab's Widget Store (`Repos → Add Repository URL`):

```text
https://github.com/aakiliqbal/snapTab-widgets
```

SnapTab automatically resolves GitHub repo URLs to:

```text
https://raw.githubusercontent.com/aakiliqbal/snapTab-widgets/main/index.json
```

## Included Widgets

- **Date & Time** (`widgets/date-time/manifest.json`) — declarative `clock` widget
- **Weather** (`widgets/weather/manifest.json`) — declarative `httpJson` widget (Open-Meteo)
- **Snap Feed (RSS)** (`widgets/rss/manifest.json`) — declarative `feed` widget

## Creating a Third-Party Widget Repository

1. Create a public GitHub repository with an `index.json` at the root (`schemaVersion: 1`).
2. Add one folder per widget under `widgets/<id>/manifest.json`.
3. Choose a runtime:
   - **`declarative`** *(recommended, Chrome & Firefox Web Store safe)*: pure JSON manifest + `settingsSchema` + `inlineTemplate` using SnapTab core primitives (`clock`, `httpJson`, `feed`, `static`).
   - **`iframe`**: host any web app (React, Vue, Svelte, vanilla JS) on HTTPS (e.g., GitHub Pages) and communicate with SnapTab via `sdk/snaptab-widget-sdk.ts`. See `examples/iframe-hello/`.
4. Validate your JSON manifests and push to `main`. Any SnapTab user can paste your repo URL in the Widget Store to browse and install your widgets.

## Reserved Core IDs

External repositories cannot use SnapTab's reserved core widget IDs:
- `search`
- `shortcutGrid`
