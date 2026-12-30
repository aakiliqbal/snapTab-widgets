import { StrictMode, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { AlertTriangle, LoaderCircle, RefreshCw, Rss, Search, X } from "lucide-react";
import "../../shared/base.css";
import "./rss-widget.css";
import { WidgetShell, type SnapTabClient } from "../../shared/WidgetShell";
import type { SnapTabFeedItem } from "../../sdk/snaptab-widget-sdk";
import {
  cachePageArticle,
  extractArticleFromHtml,
  extractRichContentFromFeedXml,
  getCachedPageArticle,
  getCachedRssRichArticle
} from "./articleReader";
import {
  BriefsLayout,
  CardsLayout,
  EditorialLayout,
  MagazineLayout,
  SplitReaderLayout,
  TickerLayout
} from "./FeedLayouts";
import { ReaderPane } from "./ReaderPane";
import { createRssFeedId, normalizeFeedUrl, parseOpmlFeeds, serializeOpmlFeeds, type RssFeed } from "./rssUtils";
import {
  defaultSettings,
  getArticleKey,
  getItemTime,
  LAYOUT_STYLE_META,
  savedToFeedItem,
  type ActiveFilter,
  type FeedCheckStatus,
  type FeedFailure,
  type RichArticle,
  type RssCardStyle,
  type RssFeedMode,
  type RssFontFamily,
  type RssLayoutStyle,
  type RssReaderFontSize,
  type RssSettings,
  type SavedArticle
} from "./types";

const STORAGE_READ_KEYS = "rss:readKeys";
const STORAGE_SAVED_KEY = "rss:savedArticles";
const MAX_READ_KEYS = 400;
const MAX_SAVED_ARTICLES = 60;

function getActiveFeeds(settings: RssSettings): RssFeed[] {
  if (settings.feedMode !== "selected") {
    return settings.feeds;
  }
  return settings.feeds.filter((feed) => feed.id === settings.selectedFeedId);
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
    const key = getArticleKey(item);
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
  updateSettings,
  ready,
  storageSnapshot
}: {
  client: SnapTabClient;
  settings: RssSettings;
  updateSettings: (patch: Partial<RssSettings>) => void;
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
  const [richVersion, setRichVersion] = useState(0);
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [readKeys, setReadKeys] = useState<Set<string>>(() => new Set());
  const [savedArticles, setSavedArticles] = useState<SavedArticle[]>([]);
  const [overlayKey, setOverlayKey] = useState<string | null>(null);
  const [splitKey, setSplitKey] = useState<string | null>(null);
  const [mobileShowReader, setMobileShowReader] = useState(false);
  const [loadingFullKey, setLoadingFullKey] = useState<string | null>(null);
  const [fullErrorByKey, setFullErrorByKey] = useState<Record<string, string>>({});

  const hydratedMetaRef = useRef(false);
  const forceRefreshRef = useRef(false);
  const cacheMapRef = useRef<Record<string, { fetchedAt: number; items: SnapTabFeedItem[]; maxPerFeed: number }>>({});
  const lastFeedsKeyRef = useRef<string | null>(null);
  const fetchedRawFeedUrlsRef = useRef<Set<string>>(new Set());
  const searchInputRef = useRef<HTMLInputElement>(null);

  const activeFeeds = getActiveFeeds(settings);
  const activeFeedsKey = JSON.stringify(activeFeeds.map((f) => [f.id, f.title, f.url]));
  const feedUrlById = useMemo(() => new Map(settings.feeds.map((f) => [f.id, f.url])), [settings.feeds]);
  const savedKeys = useMemo(() => new Set(savedArticles.map((s) => getArticleKey(s))), [savedArticles]);

  // Pause CSS ticker progress animation when tab is hidden.
  useEffect(() => {
    const onVisibility = () => {
      document.body.classList.toggle("is-tab-hidden", document.hidden);
    };
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // Hydrate read/saved metadata once from INIT storageSnapshot.
  useEffect(() => {
    if (!ready || hydratedMetaRef.current) return;
    hydratedMetaRef.current = true;
    const rawRead = storageSnapshot[STORAGE_READ_KEYS];
    if (Array.isArray(rawRead)) {
      setReadKeys(new Set(rawRead.filter((v): v is string => typeof v === "string")));
    }
    const rawSaved = storageSnapshot[STORAGE_SAVED_KEY];
    if (Array.isArray(rawSaved)) {
      setSavedArticles(rawSaved as SavedArticle[]);
    }
  }, [ready, storageSnapshot]);

  const persistReadKeys = useCallback(
    (next: Set<string>) => {
      const trimmed = Array.from(next).slice(-MAX_READ_KEYS);
      void client.storage.set(STORAGE_READ_KEYS, trimmed).catch(() => {});
    },
    [client]
  );

  const markRead = useCallback(
    (key: string) => {
      setReadKeys((prev) => {
        if (prev.has(key)) return prev;
        const next = new Set(prev);
        next.add(key);
        persistReadKeys(next);
        return next;
      });
    },
    [persistReadKeys]
  );

  const toggleRead = useCallback(
    (item: SnapTabFeedItem) => {
      const key = getArticleKey(item);
      setReadKeys((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        persistReadKeys(next);
        return next;
      });
    },
    [persistReadKeys]
  );

  const toggleSave = useCallback(
    (item: SnapTabFeedItem) => {
      const key = getArticleKey(item);
      setSavedArticles((prev) => {
        const exists = prev.some((s) => getArticleKey(s) === key);
        const next = exists
          ? prev.filter((s) => getArticleKey(s) !== key)
          : [
              {
                id: item.id,
                feedId: item.feedId,
                feedTitle: item.feedTitle,
                title: item.title,
                link: item.link,
                snippet: item.snippet,
                publishedAt: item.publishedAt,
                author: item.author,
                imageUrl: item.imageUrl,
                savedAt: Date.now()
              },
              ...prev
            ].slice(0, MAX_SAVED_ARTICLES);
        void client.storage.set(STORAGE_SAVED_KEY, next).catch(() => {});
        return next;
      });
    },
    [client]
  );

  const refreshFeeds = useCallback(() => {
    forceRefreshRef.current = true;
    fetchedRawFeedUrlsRef.current.clear();
    setIsRefreshing(true);
    setNonce((n) => n + 1);
  }, []);

  // Fetch feeds with instant cache seed & stale-while-revalidate.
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
          setStatus((curr) =>
            curr.type === "ready" && curr.items.length > 0
              ? { ...curr, failures: result.failures }
              : { type: "error", failures: result.failures }
          );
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
  }, [
    client,
    ready,
    storageSnapshot,
    settings.feeds.length,
    activeFeedsKey,
    settings.feedMode,
    settings.selectedFeedId,
    settings.maxItems,
    settings.maxItemsPerFeed,
    settings.refreshMinutes,
    nonce
  ]);

  // Background raw XML enrichment so full RSS content:encoded / <content> is readable inside the widget.
  useEffect(() => {
    if (!ready || !settings.autoLoadRssContent || activeFeeds.length === 0 || status.type !== "ready") return;
    let cancelled = false;

    const enrich = async () => {
      const toFetch = activeFeeds.filter((f) => !fetchedRawFeedUrlsRef.current.has(f.url));
      if (toFetch.length === 0) return;

      let updatedAny = false;
      for (const feed of toFetch) {
        if (cancelled) break;
        fetchedRawFeedUrlsRef.current.add(feed.url);
        try {
          const check = await client.permissions.check([feed.url]);
          if (check.granted === 0) continue;
          const xml = await client.http.fetchText(feed.url);
          if (typeof xml === "string" && xml.length > 0) {
            const count = extractRichContentFromFeedXml(xml, feed.url);
            if (count > 0) updatedAny = true;
          }
        } catch {
          // Non-fatal: falls back to host snippet.
        }
      }
      if (!cancelled && updatedAny) {
        setRichVersion((v) => v + 1);
      }
    };

    void enrich();
    return () => {
      cancelled = true;
    };
  }, [activeFeeds, activeFeedsKey, client, ready, settings.autoLoadRssContent, status.type]);

  const allItems = status.type === "ready" ? status.items : [];

  const filteredItems = useMemo(() => {
    let base: SnapTabFeedItem[];
    if (activeFilter === "saved") {
      base = savedArticles.map(savedToFeedItem);
    } else if (activeFilter === "unread") {
      base = allItems.filter((item) => !readKeys.has(getArticleKey(item)));
    } else if (activeFilter === "all") {
      base = allItems;
    } else {
      base = allItems.filter((item) => item.feedId === activeFilter);
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter((item) => {
      const hay = `${item.title} ${item.feedTitle} ${item.snippet ?? ""} ${item.author ?? ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [activeFilter, allItems, readKeys, savedArticles, searchQuery]);

  // Build map of richest cached article per item key (page extraction overrides RSS content).
  const richByKey = useMemo(() => {
    const map = new Map<string, RichArticle>();
    for (const item of filteredItems) {
      const key = getArticleKey(item);
      const rich = getCachedPageArticle(key) ?? getCachedRssRichArticle(key);
      if (rich) map.set(key, rich);
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredItems, richVersion]);

  // Ensure splitReader always has an active selection.
  useEffect(() => {
    if (settings.layoutStyle !== "splitReader") return;
    if (filteredItems.length === 0) {
      setSplitKey(null);
      return;
    }
    if (!splitKey || !filteredItems.some((i) => getArticleKey(i) === splitKey)) {
      setSplitKey(getArticleKey(filteredItems[0]));
    }
  }, [filteredItems, settings.layoutStyle, splitKey]);

  const loadFullArticle = useCallback(
    async (item: SnapTabFeedItem) => {
      const key = getArticleKey(item);
      const existing = getCachedPageArticle(key);
      if (existing) {
        setRichVersion((v) => v + 1);
        return;
      }

      setLoadingFullKey(key);
      setFullErrorByKey((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });

      try {
        const permCheck = await client.permissions.check([item.link]);
        if (permCheck.granted === 0) {
          const requested = await client.permissions.request([item.link]);
          if (requested.granted === 0) {
            throw new Error("Permission denied to fetch this site. Use Open original below.");
          }
        }
        const html = await client.http.fetchText(item.link);
        if (typeof html !== "string" || html.length < 40) {
          throw new Error("Site returned empty content. Use Open original below.");
        }
        const extracted = extractArticleFromHtml(html, item.link);
        if (extracted.wordCount < 20) {
          throw new Error("Could not extract readable text (may require JavaScript or sign-in). Use Open original below.");
        }
        cachePageArticle(key, extracted);
        setRichVersion((v) => v + 1);
      } catch (err) {
        setFullErrorByKey((prev) => ({
          ...prev,
          [key]: err instanceof Error ? err.message : "Could not load full article."
        }));
      } finally {
        setLoadingFullKey((curr) => (curr === key ? null : curr));
      }
    },
    [client]
  );

  const openArticle = useCallback(
    (item: SnapTabFeedItem) => {
      const key = getArticleKey(item);
      markRead(key);
      if (settings.layoutStyle === "splitReader") {
        setSplitKey(key);
        setMobileShowReader(true);
      } else {
        setOverlayKey(key);
      }
    },
    [markRead, settings.layoutStyle]
  );

  const selectSplitArticle = useCallback(
    (item: SnapTabFeedItem) => {
      const key = getArticleKey(item);
      setSplitKey(key);
      markRead(key);
      setMobileShowReader(true);
    },
    [markRead]
  );

  // Keyboard shortcuts: j/k navigate, Escape closes overlay/search.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);

      if (e.key === "Escape") {
        if (overlayKey) {
          setOverlayKey(null);
          return;
        }
        if (mobileShowReader) {
          setMobileShowReader(false);
          return;
        }
        if (searchOpen) {
          setSearchOpen(false);
          setSearchQuery("");
        }
        return;
      }

      if (isTyping || filteredItems.length === 0) return;

      const currentKey = overlayKey ?? (settings.layoutStyle === "splitReader" ? splitKey : null);
      if (!currentKey) return;
      const idx = filteredItems.findIndex((i) => getArticleKey(i) === currentKey);
      if (idx === -1) return;

      if (e.key === "j" && idx < filteredItems.length - 1) {
        e.preventDefault();
        const next = filteredItems[idx + 1];
        openArticle(next);
      } else if (e.key === "k" && idx > 0) {
        e.preventDefault();
        const prev = filteredItems[idx - 1];
        openArticle(prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filteredItems, mobileShowReader, openArticle, overlayKey, searchOpen, settings.layoutStyle, splitKey]);

  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 30);
    }
  }, [searchOpen]);

  const cardAlpha = Math.max(0, Math.min(1, (settings.cardOpacity ?? 94) / 100));
  const rootClass = [
    "rss-widget",
    "widget-surface",
    `card-${settings.cardStyle || "auto"}`,
    `font-${settings.readingFont || "sans"}`,
    settings.enableGlassBlur !== false ? "has-blur" : "",
    settings.cardStyle === "dark" || settings.cardStyle === "light" || settings.cardStyle === "translucent"
      ? "has-card-padding"
      : ""
  ]
    .filter(Boolean)
    .join(" ");
  const rootStyle = { "--rss-card-alpha": String(cardAlpha) } as CSSProperties;

  if (!ready) {
    return <section className={rootClass} style={rootStyle} aria-hidden="true" />;
  }

  if (status.type === "empty") {
    return (
      <section className={`${rootClass} rss-widget-empty`} style={rootStyle} aria-label="Snap Feed empty">
        <Rss aria-hidden="true" />
        <div>
          <strong>No Snap Feed sources</strong>
          <span>Add RSS feeds or import OPML from widget Options.</span>
        </div>
      </section>
    );
  }

  if (status.type === "loading") {
    return (
      <section className={`${rootClass} rss-widget-loading`} style={rootStyle} aria-label="Snap Feed loading">
        <LoaderCircle aria-hidden="true" className="rss-spin" />
        <span>Loading news feeds…</span>
      </section>
    );
  }

  if (status.type === "error" && savedArticles.length === 0) {
    const needsPermission = status.failures.some((f) => f.message.toLowerCase().includes("permission"));
    return (
      <section className={`${rootClass} rss-widget-error`} style={rootStyle} aria-label="Snap Feed error">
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

  const unreadCount = allItems.filter((item) => !readKeys.has(getArticleKey(item))).length;
  const activeOverlayItem = overlayKey
    ? filteredItems.find((i) => getArticleKey(i) === overlayKey) ??
      allItems.find((i) => getArticleKey(i) === overlayKey) ??
      savedArticles.map(savedToFeedItem).find((i) => getArticleKey(i) === overlayKey) ??
      null
    : null;
  const overlayIdx = activeOverlayItem
    ? filteredItems.findIndex((i) => getArticleKey(i) === getArticleKey(activeOverlayItem))
    : -1;

  const activeSplitItem = splitKey
    ? filteredItems.find((i) => getArticleKey(i) === splitKey) ?? filteredItems[0] ?? null
    : filteredItems[0] ?? null;

  const layoutProps = {
    items: filteredItems,
    feedUrlById,
    settings,
    richByKey,
    readKeys,
    savedKeys,
    selectedKey: settings.layoutStyle === "splitReader" ? splitKey : overlayKey,
    onOpenArticle: openArticle,
    onSelectArticle: selectSplitArticle,
    onToggleSave: toggleSave,
    onToggleRead: toggleRead
  };

  const failures = status.type === "ready" ? status.failures : [];
  const showHeader = settings.layoutStyle !== "ticker";

  return (
    <section className={rootClass} style={rootStyle} aria-label="Snap Feed">
      {showHeader ? (
        <header className="rss-header">
          <div className="rss-brand">
            <span className="rss-brand-icon" aria-hidden="true">
              <Rss size={15} />
            </span>
            <div className="rss-brand-text">
              <strong>Snap Feed</strong>
              <span className="rss-brand-sub">
                {unreadCount > 0 ? `${unreadCount} unread` : `${allItems.length} stories`}
              </span>
            </div>
          </div>

          <div className="rss-header-actions">
            {searchOpen ? (
              <div className="rss-search-inline">
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder="Filter stories…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <button
                  type="button"
                  aria-label="Close search"
                  onClick={() => {
                    setSearchQuery("");
                    setSearchOpen(false);
                  }}
                >
                  <X size={13} />
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="rss-icon-btn"
                aria-label="Search headlines"
                title="Search headlines"
                onClick={() => setSearchOpen(true)}
              >
                <Search size={14} />
              </button>
            )}

            <button
              type="button"
              className="rss-icon-btn"
              disabled={isRefreshing}
              aria-label={isRefreshing ? "Refreshing feeds" : "Refresh feeds"}
              title={failures.length > 0 ? `Retry (${failures.length} failed)` : "Refresh feeds"}
              onClick={refreshFeeds}
            >
              <RefreshCw size={14} className={isRefreshing ? "rss-spin" : undefined} />
            </button>
          </div>
        </header>
      ) : null}

      {showHeader && settings.showFilterBar !== false ? (
        <div className="rss-filter-bar" role="tablist" aria-label="Filter stories">
          <button
            type="button"
            role="tab"
            aria-selected={activeFilter === "all"}
            className={`rss-pill ${activeFilter === "all" ? "is-active" : ""}`}
            onClick={() => setActiveFilter("all")}
          >
            All <span className="rss-pill-count">{allItems.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeFilter === "unread"}
            className={`rss-pill ${activeFilter === "unread" ? "is-active" : ""}`}
            onClick={() => setActiveFilter("unread")}
          >
            Unread <span className="rss-pill-count">{unreadCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeFilter === "saved"}
            className={`rss-pill ${activeFilter === "saved" ? "is-active" : ""}`}
            onClick={() => setActiveFilter("saved")}
          >
            Saved <span className="rss-pill-count">{savedArticles.length}</span>
          </button>
          {settings.feedMode === "all" &&
            settings.feeds.map((feed) => (
              <button
                key={feed.id}
                type="button"
                role="tab"
                aria-selected={activeFilter === feed.id}
                className={`rss-pill ${activeFilter === feed.id ? "is-active" : ""}`}
                onClick={() => setActiveFilter(feed.id)}
              >
                {feed.title}
              </button>
            ))}
        </div>
      ) : null}

      {filteredItems.length === 0 ? (
        <div className="rss-no-matches">
          {activeFilter === "saved"
            ? "No saved articles yet. Bookmark any story to read it later."
            : activeFilter === "unread"
              ? "All caught up — no unread stories."
              : searchQuery.trim()
                ? `No stories match "${searchQuery.trim()}".`
                : "No stories loaded yet."}
        </div>
      ) : settings.layoutStyle === "splitReader" ? (
        <SplitReaderLayout
          {...layoutProps}
          activeItem={activeSplitItem}
          activeRich={activeSplitItem ? richByKey.get(getArticleKey(activeSplitItem)) : undefined}
          isLoadingFull={Boolean(activeSplitItem && loadingFullKey === getArticleKey(activeSplitItem))}
          fullError={activeSplitItem ? fullErrorByKey[getArticleKey(activeSplitItem)] ?? null : null}
          onLoadFullArticle={() => {
            if (activeSplitItem) void loadFullArticle(activeSplitItem);
          }}
          onChangeFont={(readingFont) => updateSettings({ readingFont })}
          onChangeFontSize={(readerFontSize) => updateSettings({ readerFontSize })}
          mobileShowReader={mobileShowReader}
          onCloseMobileReader={() => setMobileShowReader(false)}
        />
      ) : settings.layoutStyle === "editorial" ? (
        <EditorialLayout {...layoutProps} />
      ) : settings.layoutStyle === "cards" ? (
        <CardsLayout {...layoutProps} />
      ) : settings.layoutStyle === "briefs" ? (
        <BriefsLayout {...layoutProps} />
      ) : settings.layoutStyle === "ticker" ? (
        <TickerLayout {...layoutProps} />
      ) : (
        <MagazineLayout {...layoutProps} />
      )}

      {failures.length > 0 && settings.layoutStyle !== "ticker" ? (
        <p className="rss-failures">
          {failures.length} feed{failures.length === 1 ? "" : "s"} failed — click refresh to retry.
        </p>
      ) : null}

      {activeOverlayItem ? (
        <ReaderPane
          item={activeOverlayItem}
          richArticle={richByKey.get(getArticleKey(activeOverlayItem))}
          isLoadingFull={loadingFullKey === getArticleKey(activeOverlayItem)}
          fullError={fullErrorByKey[getArticleKey(activeOverlayItem)] ?? null}
          isSaved={savedKeys.has(getArticleKey(activeOverlayItem))}
          isRead={readKeys.has(getArticleKey(activeOverlayItem))}
          showImages={settings.showImages}
          showReadTime={settings.showReadTime}
          readingFont={settings.readingFont}
          readerFontSize={settings.readerFontSize}
          onChangeFont={(readingFont) => updateSettings({ readingFont })}
          onChangeFontSize={(readerFontSize) => updateSettings({ readerFontSize })}
          onLoadFullArticle={() => void loadFullArticle(activeOverlayItem)}
          onToggleSave={() => toggleSave(activeOverlayItem)}
          onToggleRead={() => toggleRead(activeOverlayItem)}
          onBack={() => setOverlayKey(null)}
          hasPrev={overlayIdx > 0}
          hasNext={overlayIdx >= 0 && overlayIdx < filteredItems.length - 1}
          onPrev={overlayIdx > 0 ? () => openArticle(filteredItems[overlayIdx - 1]) : undefined}
          onNext={overlayIdx >= 0 && overlayIdx < filteredItems.length - 1 ? () => openArticle(filteredItems[overlayIdx + 1]) : undefined}
        />
      ) : null}
    </section>
  );
}

/* ---------- Segmented Settings Panel (Layout | Feeds | Reading) ---------- */

type SettingsTab = "layout" | "feeds" | "reading";

function RssSettingsPanel({
  client,
  settings,
  updateSettings
}: {
  client: SnapTabClient;
  settings: RssSettings;
  updateSettings: (patch: Partial<RssSettings>) => void;
}) {
  const [tab, setTab] = useState<SettingsTab>("layout");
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

    setMessage(`Checking ${feeds.length} feed${feeds.length === 1 ? "" : "s"}…`);
    setFeedStatuses((curr) => ({
      ...curr,
      ...Object.fromEntries(feeds.map((f) => [f.id, { state: "checking" as const, message: "Checking…" }]))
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
    setMessage("Feed added. Checking feed…");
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
          : [
              ...settings.feeds,
              ...importedFeeds.filter((f) => {
                const u = normalizeFeedUrl(f.url);
                if (!u || seen.has(u)) return false;
                seen.add(u);
                return true;
              })
            ];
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
      <div className="rss-tabs" role="tablist" aria-label="Snap Feed settings sections">
        {(["layout", "feeds", "reading"] as SettingsTab[]).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`rss-tab ${tab === id ? "is-active" : ""}`}
            onClick={() => setTab(id)}
          >
            {id === "layout" ? "Layout" : id === "feeds" ? "Feeds" : "Reading"}
          </button>
        ))}
      </div>

      {tab === "layout" ? (
        <>
          <div className="rss-layout-grid">
            {LAYOUT_STYLE_META.map((style) => (
              <button
                key={style.id}
                type="button"
                className={`rss-layout-choice ${(settings.layoutStyle || "magazine") === style.id ? "is-active" : ""}`}
                onClick={() => updateSettings({ layoutStyle: style.id as RssLayoutStyle })}
              >
                <strong>{style.label}</strong>
                <small>{style.description}</small>
              </button>
            ))}
          </div>

          <label>
            <span>Card surface</span>
            <select value={settings.cardStyle} onChange={(e) => updateSettings({ cardStyle: e.target.value as RssCardStyle })}>
              <option value="auto">Auto (follow widget background)</option>
              <option value="dark">Dark card</option>
              <option value="light">Light paper</option>
              <option value="translucent">Translucent glass</option>
              <option value="transparent">Transparent</option>
            </select>
          </label>

          {settings.cardStyle !== "transparent" && settings.cardStyle !== "auto" ? (
            <label className="context-range-row">
              <span>Card opacity</span>
              <output>{settings.cardOpacity}%</output>
              <input
                type="range"
                min={20}
                max={100}
                value={settings.cardOpacity}
                onChange={(e) => updateSettings({ cardOpacity: Number(e.target.value) })}
              />
            </label>
          ) : null}

          <label className="context-toggle-row">
            <span>Glass blur</span>
            <input
              type="checkbox"
              checked={settings.enableGlassBlur !== false}
              onChange={(e) => updateSettings({ enableGlassBlur: e.target.checked })}
            />
          </label>
          <label className="context-toggle-row">
            <span>Show images</span>
            <input
              type="checkbox"
              checked={settings.showImages !== false}
              onChange={(e) => updateSettings({ showImages: e.target.checked })}
            />
          </label>
          <label className="context-toggle-row">
            <span>Show filter bar</span>
            <input
              type="checkbox"
              checked={settings.showFilterBar !== false}
              onChange={(e) => updateSettings({ showFilterBar: e.target.checked })}
            />
          </label>
          <label className="context-toggle-row">
            <span>Show source name</span>
            <input
              type="checkbox"
              checked={settings.showSource}
              onChange={(e) => updateSettings({ showSource: e.target.checked })}
            />
          </label>
          <label className="context-toggle-row">
            <span>Show snippets</span>
            <input
              type="checkbox"
              checked={settings.showSnippet}
              onChange={(e) => updateSettings({ showSnippet: e.target.checked })}
            />
          </label>

          {settings.layoutStyle === "ticker" ? (
            <>
              <label className="context-range-row">
                <span>Ticker speed</span>
                <output>{settings.tickerIntervalSec}s</output>
                <input
                  type="range"
                  min={3}
                  max={20}
                  value={settings.tickerIntervalSec}
                  onChange={(e) => updateSettings({ tickerIntervalSec: Number(e.target.value) })}
                />
              </label>
              <label className="context-toggle-row">
                <span>Pause ticker on hover</span>
                <input
                  type="checkbox"
                  checked={settings.tickerPauseOnHover !== false}
                  onChange={(e) => updateSettings({ tickerPauseOnHover: e.target.checked })}
                />
              </label>
            </>
          ) : null}
        </>
      ) : null}

      {tab === "feeds" ? (
        <>
          <form className="rss-context-card" onSubmit={addFeed}>
            <label>
              <span>Feed URL</span>
              <input onChange={(e) => setFeedUrl(e.target.value)} placeholder="https://example.com/feed.xml" type="url" value={feedUrl} />
            </label>
            <label>
              <span>Title</span>
              <input onChange={(e) => setFeedTitle(e.target.value)} placeholder="Optional (auto-detected)" type="text" value={feedTitle} />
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

          <label className="context-range-row">
            <span>Max items</span>
            <output>{settings.maxItems}</output>
            <input max={40} min={1} type="range" value={settings.maxItems} onChange={(e) => updateSettings({ maxItems: Number(e.target.value) })} />
          </label>
          <label className="context-range-row">
            <span>Per feed</span>
            <output>{settings.maxItemsPerFeed}</output>
            <input max={15} min={1} type="range" value={settings.maxItemsPerFeed} onChange={(e) => updateSettings({ maxItemsPerFeed: Number(e.target.value) })} />
          </label>
          <label className="context-range-row">
            <span>Refresh</span>
            <output>{settings.refreshMinutes} min</output>
            <input max={240} min={5} type="range" value={settings.refreshMinutes} onChange={(e) => updateSettings({ refreshMinutes: Number(e.target.value) })} />
          </label>
        </>
      ) : null}

      {tab === "reading" ? (
        <>
          <label>
            <span>Reading font</span>
            <select value={settings.readingFont} onChange={(e) => updateSettings({ readingFont: e.target.value as RssFontFamily })}>
              <option value="sans">Sans-serif (Inter / System)</option>
              <option value="serif">Editorial serif (Georgia / Palatino)</option>
              <option value="mono">Monospace</option>
            </select>
          </label>
          <label>
            <span>Reader text size</span>
            <select value={settings.readerFontSize} onChange={(e) => updateSettings({ readerFontSize: e.target.value as RssReaderFontSize })}>
              <option value="sm">Small</option>
              <option value="md">Medium</option>
              <option value="lg">Large</option>
              <option value="xl">Extra large</option>
            </select>
          </label>
          <label className="context-toggle-row">
            <span>Show read time</span>
            <input
              type="checkbox"
              checked={settings.showReadTime !== false}
              onChange={(e) => updateSettings({ showReadTime: e.target.checked })}
            />
          </label>
          <label className="context-toggle-row">
            <span>Enrich full RSS content</span>
            <input
              type="checkbox"
              checked={settings.autoLoadRssContent !== false}
              onChange={(e) => updateSettings({ autoLoadRssContent: e.target.checked })}
            />
          </label>
        </>
      ) : null}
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
          <RssWidget client={client} ready={ready} settings={settings} storageSnapshot={storageSnapshot} updateSettings={updateSettings} />
        )
      }
    </WidgetShell>
  </StrictMode>
);
