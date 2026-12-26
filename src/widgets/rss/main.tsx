import { StrictMode, useEffect, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { AlertTriangle, LoaderCircle, RefreshCw, Rss } from "lucide-react";
import "../../shared/base.css";
import "./rss-widget.css";
import { WidgetShell, type SnapTabClient } from "../../shared/WidgetShell";
import type { SnapTabFeedItem } from "../../sdk/snaptab-widget-sdk";
import { createRssFeedId, normalizeFeedUrl, parseOpmlFeeds, serializeOpmlFeeds, type RssFeed } from "./rssUtils";

type RssFeedMode = "all" | "selected";
type RssDisplayMode = "compact" | "standard" | "expanded";

type RssSettings = {
  feeds: RssFeed[];
  feedMode: RssFeedMode;
  selectedFeedId: string | null;
  displayMode: RssDisplayMode;
  maxItems: number;
  maxItemsPerFeed: number;
  refreshMinutes: number;
  showSource: boolean;
  showSnippet: boolean;
};

type FeedFailure = { feedId: string; title: string; message: string };
type FeedCheckStatus = { state: "checking" | "ok" | "error"; message: string };

const defaultSettings: RssSettings = {
  feeds: [],
  feedMode: "all",
  selectedFeedId: null,
  displayMode: "standard",
  maxItems: 8,
  maxItemsPerFeed: 3,
  refreshMinutes: 30,
  showSource: true,
  showSnippet: true
};

function getActiveFeeds(settings: RssSettings): RssFeed[] {
  if (settings.feedMode !== "selected") {
    return settings.feeds;
  }
  return settings.feeds.filter((feed) => feed.id === settings.selectedFeedId);
}

function getFeedFaviconUrl(feedUrl: string): string | undefined {
  try {
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(new URL(feedUrl).hostname)}&sz=64`;
  } catch {
    return undefined;
  }
}

function getFeedInitials(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "R";
  return (words.length === 1 ? words[0].slice(0, 2) : `${words[0][0]}${words[1][0]}`).toUpperCase();
}

function formatRelativeTime(value: string | undefined): string | null {
  if (!value) return null;
  const elapsedMs = Date.now() - Date.parse(value);
  if (!Number.isFinite(elapsedMs)) return null;
  const minutes = Math.max(0, Math.floor(elapsedMs / 60_000));
  if (minutes < 60) return `${minutes || 1}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

function RssItemVisual({ displayMode, feedUrl, item }: { displayMode: RssDisplayMode; feedUrl: string; item: SnapTabFeedItem }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const imageUrl = item.imageUrl && item.imageUrl !== failedUrl ? item.imageUrl : getFeedFaviconUrl(feedUrl);
  const showImage = Boolean(imageUrl && imageUrl !== failedUrl);

  return (
    <span className={`rss-item-visual rss-item-visual-${displayMode}`} aria-hidden="true">
      {showImage ? (
        <img alt="" src={imageUrl} onError={() => setFailedUrl(imageUrl ?? null)} />
      ) : (
        <span className="rss-item-initials">{getFeedInitials(item.feedTitle)}</span>
      )}
    </span>
  );
}

function getSafeHttpUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

function getItemTime(item: SnapTabFeedItem): number {
  const parsed = item.publishedAt ? Date.parse(item.publishedAt) : NaN;
  return Number.isFinite(parsed) ? parsed : 0;
}

function readCachedFeeds(
  storageSnapshot: Record<string, unknown>,
  activeFeeds: RssFeed[],
  settings: RssSettings
): { items: SnapTabFeedItem[]; allFresh: boolean } {
  const ttlMs = Math.max(1, settings.refreshMinutes) * 60_000;
  const maxPerFeed = settings.feedMode === "selected" ? settings.maxItems : settings.maxItemsPerFeed;
  let allFresh = activeFeeds.length > 0;
  const perFeedLimited: SnapTabFeedItem[] = [];

  for (const feed of activeFeeds) {
    const raw = storageSnapshot[`feedCache:${feed.url}`] as { fetchedAt?: number; items?: SnapTabFeedItem[] } | undefined;
    if (!raw || typeof raw.fetchedAt !== "number" || !Array.isArray(raw.items)) {
      allFresh = false;
      continue;
    }
    if (Date.now() - raw.fetchedAt >= ttlMs) {
      allFresh = false;
    }
    const items = raw.items
      .map((item) => ({ ...item, feedId: feed.id, feedTitle: feed.title }))
      .sort((a, b) => getItemTime(b) - getItemTime(a))
      .slice(0, maxPerFeed);
    perFeedLimited.push(...items);
  }

  const seen = new Set<string>();
  const deduped: SnapTabFeedItem[] = [];
  for (const item of perFeedLimited.sort((a, b) => getItemTime(b) - getItemTime(a))) {
    const key = item.link || item.id || item.title;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
    if (deduped.length >= settings.maxItems) break;
  }

  return { items: deduped, allFresh };
}

function RssWidget({
  client,
  settings,
  ready,
  storageSnapshot
}: {
  client: SnapTabClient;
  settings: RssSettings;
  ready: boolean;
  storageSnapshot: Record<string, unknown>;
}) {
  const [status, setStatus] = useState<
    | { type: "empty" }
    | { type: "loading" }
    | { type: "ready"; items: SnapTabFeedItem[]; failures: FeedFailure[] }
    | { type: "error"; failures: FeedFailure[] }
  >(() => (settings.feeds.length === 0 ? { type: "empty" } : { type: "loading" }));
  const [nonce, setNonce] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const forceRefreshRef = useRef(false);
  const cacheMapRef = useRef<Record<string, { fetchedAt: number; items: SnapTabFeedItem[]; maxPerFeed: number }>>({});
  const lastFeedsKeyRef = useRef<string | null>(null);
  const activeFeeds = getActiveFeeds(settings);
  // Depend on serialized feed list instead of array reference so unrelated updates never reset state.
  const activeFeedsKey = JSON.stringify(activeFeeds.map((f) => [f.id, f.title, f.url]));

  function refreshFeeds() {
    forceRefreshRef.current = true;
    setIsRefreshing(true);
    setNonce((n) => n + 1);
  }

  useEffect(() => {
    if (!ready) return;
    if (settings.feeds.length === 0) {
      setIsRefreshing(false);
      setStatus({ type: "empty" });
      return;
    }

    let active = true;
    const forceRefresh = forceRefreshRef.current;
    forceRefreshRef.current = false;
    const feedsChanged = lastFeedsKeyRef.current !== null && lastFeedsKeyRef.current !== activeFeedsKey;
    lastFeedsKeyRef.current = activeFeedsKey;

    if (activeFeeds.length === 0) {
      setIsRefreshing(false);
      setStatus({ type: "ready", items: [], failures: [] });
      return;
    }

    const maxPerFeed = settings.feedMode === "selected" ? settings.maxItems : settings.maxItemsPerFeed;
    const cacheSource: Record<string, unknown> = { ...storageSnapshot };
    for (const [feedUrl, entry] of Object.entries(cacheMapRef.current)) {
      if (entry.maxPerFeed >= maxPerFeed) {
        cacheSource[`feedCache:${feedUrl}`] = entry;
      }
    }
    const cached = readCachedFeeds(cacheSource, activeFeeds, settings);
    if (cached.items.length > 0 && !forceRefresh) {
      setStatus({ type: "ready", items: cached.items, failures: [] });
      if (cached.allFresh) {
        setIsRefreshing(false);
        return;
      }
      setIsRefreshing(true);
    } else if (feedsChanged && cached.items.length === 0) {
      setStatus({ type: "loading" });
    } else {
      setStatus((curr) => (curr.type === "ready" ? curr : { type: "loading" }));
    }

    client.feeds
      .fetch(activeFeeds, {
        maxItems: settings.maxItems,
        maxItemsPerFeed: maxPerFeed,
        refreshMinutes: settings.refreshMinutes,
        forceRefresh
      })
      .then((result) => {
        if (!active) return;
        setIsRefreshing(false);
        const now = Date.now();
        const failedFeedIds = new Set(result.failures.map((f) => f.feedId));
        for (const feed of activeFeeds) {
          if (failedFeedIds.has(feed.id)) continue;
          const items = result.items.filter((item) => item.feedId === feed.id);
          if (items.length > 0) {
            cacheMapRef.current[feed.url] = { fetchedAt: now, items, maxPerFeed };
          }
        }
        if (result.items.length === 0 && result.failures.length > 0) {
          setStatus((curr) => (curr.type === "ready" && curr.items.length > 0 ? { ...curr, failures: result.failures } : { type: "error", failures: result.failures }));
          return;
        }
        setStatus({ type: "ready", items: result.items, failures: result.failures });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setIsRefreshing(false);
        setStatus((curr) =>
          curr.type === "ready" && curr.items.length > 0
            ? curr
            : {
                type: "error",
                failures: [{ feedId: "rss", title: "Snap Feed", message: error instanceof Error ? error.message : "Snap Feed unavailable." }]
              }
        );
      });

    return () => {
      active = false;
    };
  }, [client, ready, storageSnapshot, settings.feeds.length, activeFeedsKey, settings.feedMode, settings.selectedFeedId, settings.maxItems, settings.maxItemsPerFeed, settings.refreshMinutes, nonce]);

  if (!ready) {
    return <section className="rss-widget widget-surface" aria-hidden="true" />;
  }

  if (status.type === "empty") {
    return (
      <section className="rss-widget widget-surface rss-widget-empty" aria-label="Snap Feed empty">
        <Rss aria-hidden="true" />
        <div>
          <strong>No Snap Feed sources</strong>
          <span>Add feeds from Edit Mode.</span>
        </div>
      </section>
    );
  }

  if (status.type === "loading") {
    return (
      <section className="rss-widget widget-surface rss-widget-loading" aria-label="Snap Feed loading">
        <LoaderCircle aria-hidden="true" className="rss-spin" />
        <span>Loading feeds</span>
      </section>
    );
  }

  if (status.type === "error") {
    const needsPermission = status.failures.some((f) => f.message.toLowerCase().includes("permission"));
    return (
      <section className="rss-widget widget-surface rss-widget-error" aria-label="Snap Feed error">
        <AlertTriangle aria-hidden="true" />
        <div>
          <strong>Snap Feed unavailable</strong>
          <span>{status.failures[0]?.message ?? "Feeds could not be loaded."}</span>
          {needsPermission ? (
            <button
              onClick={() => {
                const targetFeeds = activeFeeds.length > 0 ? activeFeeds : settings.feeds;
                void client.permissions.request(targetFeeds.map((f) => f.url)).then((perms) => {
                  if (perms.granted > 0) refreshFeeds();
                });
              }}
              type="button"
            >
              Grant feed access
            </button>
          ) : (
            <button onClick={refreshFeeds} type="button">
              Retry
            </button>
          )}
        </div>
      </section>
    );
  }

  const mode = settings.displayMode;
  const refreshLabel = isRefreshing
    ? "Refreshing"
    : status.failures.length > 0
      ? `Retry (${status.failures.length})`
      : "Refresh";

  return (
    <section className={`rss-widget widget-surface rss-widget-${mode}`} aria-label="Snap Feed">
      <header className="rss-widget-header">
        <span className="rss-widget-icon" aria-hidden="true">
          <Rss />
        </span>
        <div className="rss-widget-title">
          <strong>Snap Feed</strong>
          <span>
            {settings.feedMode === "selected"
              ? settings.feeds.find((f) => f.id === settings.selectedFeedId)?.title ?? "Selected feed"
              : `${settings.feeds.length} ${settings.feeds.length === 1 ? "feed" : "feeds"}`}
          </span>
        </div>
        <button aria-label={refreshLabel} className="rss-refresh-button" disabled={isRefreshing} onClick={refreshFeeds} type="button">
          <RefreshCw aria-hidden="true" className={isRefreshing ? "rss-spin" : undefined} />
          <span>{refreshLabel}</span>
        </button>
      </header>

      <div className="rss-items" role="list">
        {status.items.map((item) => {
          const safeHref = getSafeHttpUrl(item.link);
          const itemContent = (
            <div className="rss-item-row">
              <RssItemVisual
                displayMode={mode}
                feedUrl={settings.feeds.find((f) => f.id === item.feedId)?.url ?? ""}
                item={item}
              />
              <div className="rss-item-content">
                <strong>{item.title}</strong>
                <span className="rss-item-meta">
                  {settings.showSource ? <span>{item.feedTitle}</span> : null}
                  {formatRelativeTime(item.publishedAt) ? (
                    <time dateTime={item.publishedAt}>{formatRelativeTime(item.publishedAt)}</time>
                  ) : null}
                </span>
                {mode === "expanded" && settings.showSnippet && item.snippet ? <small>{item.snippet}</small> : null}
              </div>
            </div>
          );

          return safeHref ? (
            <a className="rss-item" href={safeHref} key={item.id} rel="noreferrer" role="listitem" target="_blank">
              {itemContent}
            </a>
          ) : (
            <div className="rss-item" key={item.id} role="listitem">
              {itemContent}
            </div>
          );
        })}
      </div>

      {status.failures.length > 0 ? (
        <p className="rss-failures">
          {status.failures.length} feed{status.failures.length === 1 ? "" : "s"} failed
        </p>
      ) : null}
    </section>
  );
}

function RssSettingsPanel({
  client,
  settings,
  updateSettings
}: {
  client: SnapTabClient;
  settings: RssSettings;
  updateSettings: (patch: Partial<RssSettings>) => void;
}) {
  const importInputRef = useRef<HTMLInputElement>(null);
  const importModeRef = useRef<"merge" | "replace">("merge");
  const [feedUrl, setFeedUrl] = useState("");
  const [feedTitle, setFeedTitle] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [feedStatuses, setFeedStatuses] = useState<Record<string, FeedCheckStatus>>({});
  const [pendingCheck, setPendingCheck] = useState<{
    feeds: RssFeed[];
    importedCount: number;
    selectedFeedId: string | null;
  } | null>(null);

  async function checkFeeds(
    feeds: RssFeed[],
    nextFeeds = settings.feeds,
    extraPatch: Partial<RssSettings> = {},
    autoTitleIds?: Set<string>
  ) {
    if (feeds.length === 0) {
      setMessage("No feeds to check.");
      return;
    }

    const perms = await client.permissions.request(feeds.map((f) => f.url));
    if (perms.denied > 0 && perms.granted === 0) {
      setMessage("Feed access was not granted.");
      setFeedStatuses((curr) => ({
        ...curr,
        ...Object.fromEntries(feeds.map((f) => [f.id, { state: "error" as const, message: "Permission denied" }]))
      }));
      return;
    }

    setMessage(`Checking ${feeds.length} feed${feeds.length === 1 ? "" : "s"}...`);
    setFeedStatuses((curr) => ({
      ...curr,
      ...Object.fromEntries(feeds.map((f) => [f.id, { state: "checking" as const, message: "Checking..." }]))
    }));

    const results = await Promise.all(feeds.map(async (feed) => ({ feed, result: await client.feeds.check(feed) })));
    const resolvedTitles = new Map<string, string>();
    for (const { feed, result } of results) {
      if (result.ok && result.title && autoTitleIds?.has(feed.id)) {
        resolvedTitles.set(feed.id, result.title);
      }
    }

    setFeedStatuses((curr) => ({
      ...curr,
      ...Object.fromEntries(
        results.map(({ feed, result }) => [
          feed.id,
          result.ok ? { state: "ok" as const, message: "Reachable" } : { state: "error" as const, message: result.message }
        ])
      )
    }));

    const updatedFeeds = nextFeeds.map((feed) => {
      const discovered = resolvedTitles.get(feed.id);
      return discovered ? { ...feed, title: discovered } : feed;
    });
    updateSettings({ ...extraPatch, feeds: updatedFeeds });
    setPendingCheck(null);
    setMessage(`${results.filter((r) => r.result.ok).length} of ${feeds.length} feed${feeds.length === 1 ? "" : "s"} reachable.`);
  }

  function addFeed(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    const url = normalizeFeedUrl(feedUrl);
    if (!url) {
      setMessage("Enter a valid RSS URL.");
      return;
    }
    if (settings.feeds.some((f) => normalizeFeedUrl(f.url) === url)) {
      setMessage("Feed already exists.");
      return;
    }
    const hadManualTitle = Boolean(feedTitle.trim());
    const nextFeed: RssFeed = {
      id: createRssFeedId(url),
      title: feedTitle.trim() || new URL(url).hostname.replace(/^www\./, ""),
      url
    };
    const nextFeeds = [...settings.feeds, nextFeed];
    updateSettings({ feeds: nextFeeds, selectedFeedId: settings.selectedFeedId ?? nextFeed.id });
    setFeedUrl("");
    setFeedTitle("");
    setMessage("Feed added. Checking feed...");
    void checkFeeds([nextFeed], nextFeeds, {}, hadManualTitle ? undefined : new Set([nextFeed.id]));
  }

  function removeFeed(feedId: string) {
    const feeds = settings.feeds.filter((f) => f.id !== feedId);
    updateSettings({
      feeds,
      selectedFeedId: settings.selectedFeedId === feedId ? feeds[0]?.id ?? null : settings.selectedFeedId
    });
  }

  async function importOpml(file: File | null, mode: "merge" | "replace") {
    if (!file) return;
    if (mode === "replace" && !window.confirm("Replace existing RSS feeds with this OPML file?")) {
      setMessage("OPML replace cancelled.");
      return;
    }
    try {
      const importedFeeds = parseOpmlFeeds(await file.text());
      const seen = new Set(settings.feeds.map((f) => normalizeFeedUrl(f.url)).filter(Boolean));
      const feeds =
        mode === "replace"
          ? importedFeeds
          : [...settings.feeds, ...importedFeeds.filter((f) => {
              const u = normalizeFeedUrl(f.url);
              if (!u || seen.has(u)) return false;
              seen.add(u);
              return true;
            })];
      if (mode === "replace") setFeedStatuses({});
      const selectedFeedId =
        settings.selectedFeedId && feeds.some((f) => f.id === settings.selectedFeedId)
          ? settings.selectedFeedId
          : feeds[0]?.id ?? null;
      updateSettings({ feeds, selectedFeedId });
      setPendingCheck({ feeds, importedCount: importedFeeds.length, selectedFeedId });
      setMessage(`${importedFeeds.length} feed${importedFeeds.length === 1 ? "" : "s"} saved. Click below to grant access and check.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not import OPML.");
    } finally {
      if (importInputRef.current) importInputRef.current.value = "";
    }
  }

  function exportOpml() {
    client.downloadFile(
      `snaptab-rss-feeds-${new Date().toISOString().slice(0, 10)}.opml`,
      serializeOpmlFeeds(settings.feeds),
      "text/x-opml+xml"
    );
    setMessage("OPML exported.");
  }

  return (
    <div className="settings-panel">
      <form className="rss-context-card" onSubmit={addFeed}>
        <label>
          <span>Feed URL</span>
          <input onChange={(e) => setFeedUrl(e.target.value)} placeholder="https://example.com/feed.xml" type="url" value={feedUrl} />
        </label>
        <label>
          <span>Title</span>
          <input onChange={(e) => setFeedTitle(e.target.value)} placeholder="Optional" type="text" value={feedTitle} />
        </label>
        <button onClick={() => addFeed()} type="button">Add feed</button>
        {message ? <p>{message}</p> : null}
      </form>

      {pendingCheck ? (
        <div className="rss-context-permission-prompt" role="status">
          <strong>Check imported feeds?</strong>
          <span>{pendingCheck.importedCount} feed{pendingCheck.importedCount === 1 ? "" : "s"} ready to verify and load.</span>
          <button
            onClick={() => void checkFeeds(pendingCheck.feeds, pendingCheck.feeds, { selectedFeedId: pendingCheck.selectedFeedId })}
            type="button"
          >
            Yes, check feeds
          </button>
        </div>
      ) : null}

      {settings.feeds.length > 0 ? (
        <div className="rss-context-feed-list" aria-label="RSS feeds">
          {settings.feeds.map((feed) => (
            <div className={`rss-context-feed rss-context-feed-${feedStatuses[feed.id]?.state ?? "unknown"}`} key={feed.id}>
              <span>{feed.title}</span>
              <small title={feedStatuses[feed.id]?.message}>{feedStatuses[feed.id]?.message ?? "Not checked"}</small>
              <button onClick={() => removeFeed(feed.id)} type="button">Remove</button>
            </div>
          ))}
        </div>
      ) : null}

      <div className="rss-context-actions">
        <button onClick={() => { importModeRef.current = "merge"; importInputRef.current?.click(); }} type="button">Import OPML</button>
        <button disabled={settings.feeds.length === 0} onClick={exportOpml} type="button">Export OPML</button>
        <button onClick={() => { importModeRef.current = "replace"; importInputRef.current?.click(); }} type="button">Replace OPML</button>
        <button disabled={settings.feeds.length === 0} onClick={() => void checkFeeds(settings.feeds)} type="button">Check feeds</button>
        <input
          accept=".opml,.xml,text/xml,application/xml"
          className="rss-context-file-input"
          onChange={(e) => void importOpml(e.target.files?.[0] ?? null, importModeRef.current)}
          ref={importInputRef}
          type="file"
        />
      </div>

      <label>
        <span>Feed mode</span>
        <select value={settings.feedMode} onChange={(e) => updateSettings({ feedMode: e.target.value as RssFeedMode })}>
          <option value="all">All feeds</option>
          <option value="selected">Selected feed</option>
        </select>
      </label>

      {settings.feedMode === "selected" && settings.feeds.length > 0 ? (
        <label>
          <span>Selected feed</span>
          <select value={settings.selectedFeedId ?? settings.feeds[0].id} onChange={(e) => updateSettings({ selectedFeedId: e.target.value })}>
            {settings.feeds.map((feed) => (
              <option key={feed.id} value={feed.id}>{feed.title}</option>
            ))}
          </select>
        </label>
      ) : null}

      <label>
        <span>Display</span>
        <select value={settings.displayMode} onChange={(e) => updateSettings({ displayMode: e.target.value as RssDisplayMode })}>
          <option value="compact">Compact</option>
          <option value="standard">Standard</option>
          <option value="expanded">Expanded</option>
        </select>
      </label>

      <label className="context-range-row">
        <span>Max items</span>
        <output>{settings.maxItems}</output>
        <input max={20} min={1} type="range" value={settings.maxItems} onChange={(e) => updateSettings({ maxItems: Number(e.target.value) })} />
      </label>
      <label className="context-range-row">
        <span>Per feed</span>
        <output>{settings.maxItemsPerFeed}</output>
        <input max={10} min={1} type="range" value={settings.maxItemsPerFeed} onChange={(e) => updateSettings({ maxItemsPerFeed: Number(e.target.value) })} />
      </label>
      <label className="context-range-row">
        <span>Refresh</span>
        <output>{settings.refreshMinutes} min</output>
        <input max={240} min={5} type="range" value={settings.refreshMinutes} onChange={(e) => updateSettings({ refreshMinutes: Number(e.target.value) })} />
      </label>

      <label className="context-toggle-row">
        <span>Show source</span>
        <input checked={settings.showSource} onChange={(e) => updateSettings({ showSource: e.target.checked })} type="checkbox" />
      </label>
      <label className="context-toggle-row">
        <span>Show snippets</span>
        <input checked={settings.showSnippet} onChange={(e) => updateSettings({ showSnippet: e.target.checked })} type="checkbox" />
      </label>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WidgetShell defaults={defaultSettings}>
      {({ settings, updateSettings, mode, client, ready, storageSnapshot }) =>
        mode === "settings" ? (
          <RssSettingsPanel client={client} settings={settings} updateSettings={updateSettings} />
        ) : (
          <RssWidget client={client} ready={ready} settings={settings} storageSnapshot={storageSnapshot} />
        )
      }
    </WidgetShell>
  </StrictMode>
);
