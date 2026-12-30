import { useEffect, useRef, useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  FileText,
  Pause,
  Play
} from "lucide-react";
import type { SnapTabFeedItem } from "../../sdk/snaptab-widget-sdk";
import {
  estimateReadMinutes,
  formatRelativeTime,
  getArticleKey,
  getFeedFaviconUrl,
  getFeedInitials,
  getSafeHttpUrl,
  type RichArticle,
  type RssFontFamily,
  type RssReaderFontSize,
  type RssSettings
} from "./types";
import { ReaderPane } from "./ReaderPane";

export type LayoutCommonProps = {
  items: SnapTabFeedItem[];
  feedUrlById: Map<string, string>;
  settings: RssSettings;
  richByKey: Map<string, RichArticle>;
  readKeys: Set<string>;
  savedKeys: Set<string>;
  selectedKey: string | null;
  onOpenArticle: (item: SnapTabFeedItem) => void;
  onSelectArticle: (item: SnapTabFeedItem) => void;
  onToggleSave: (item: SnapTabFeedItem) => void;
  onToggleRead: (item: SnapTabFeedItem) => void;
};

function getExcerpt(item: SnapTabFeedItem, rich: RichArticle | undefined, maxChars: number): string {
  const raw = rich?.plainText && rich.plainText.length > (item.snippet?.length ?? 0) ? rich.plainText : item.snippet ?? "";
  const cleaned = raw.trim();
  if (!cleaned) return "";
  if (cleaned.length <= maxChars) return cleaned;
  const sliced = cleaned.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > maxChars * 0.6 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

function getReadMins(item: SnapTabFeedItem, rich: RichArticle | undefined): number {
  return rich?.readMinutes ?? estimateReadMinutes(item.snippet);
}

function StoryThumb({
  item,
  feedUrl,
  className = "",
  preferLarge = false,
  showImages = true
}: {
  item: SnapTabFeedItem;
  feedUrl: string;
  className?: string;
  preferLarge?: boolean;
  showImages?: boolean;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const favicon = getFeedFaviconUrl(feedUrl);
  const primary = showImages ? item.imageUrl : undefined;
  const src = primary && primary !== failedSrc ? primary : favicon && favicon !== failedSrc ? favicon : undefined;
  const isFavicon = Boolean(src && src === favicon && src !== primary);

  return (
    <span className={`rss-thumb ${preferLarge ? "is-large" : ""} ${isFavicon ? "is-favicon" : ""} ${className}`} aria-hidden="true">
      {src ? (
        <img src={src} alt="" loading="lazy" onError={() => setFailedSrc(src)} />
      ) : (
        <span className="rss-thumb-initials">{getFeedInitials(item.feedTitle)}</span>
      )}
    </span>
  );
}

function StoryMeta({
  item,
  rich,
  settings,
  isRead
}: {
  item: SnapTabFeedItem;
  rich?: RichArticle;
  settings: RssSettings;
  isRead: boolean;
}) {
  const rel = formatRelativeTime(item.publishedAt);
  const mins = settings.showReadTime ? getReadMins(item, rich) : null;
  return (
    <div className="rss-meta">
      {!isRead ? <span className="rss-unread-dot" aria-label="Unread" /> : null}
      {settings.showSource ? <span className="rss-meta-source">{item.feedTitle}</span> : null}
      {rel ? <time dateTime={item.publishedAt}>{rel}</time> : null}
      {mins ? <span className="rss-meta-read">{mins}m</span> : null}
    </div>
  );
}

/* ---------- 1. Magazine Layout (Hero + Readable Cards Grid) ---------- */

export function MagazineLayout(props: LayoutCommonProps) {
  const { items, feedUrlById, settings, richByKey, readKeys, savedKeys, onOpenArticle, onToggleSave } = props;
  if (items.length === 0) return null;

  const [lead, ...rest] = items;
  const leadKey = getArticleKey(lead);
  const leadRich = richByKey.get(leadKey);
  const leadExcerpt = settings.showSnippet ? getExcerpt(lead, leadRich, 340) : "";

  return (
    <div className="rss-scroll-area rss-mag">
      <div
        className={`rss-mag-hero ${readKeys.has(leadKey) ? "is-read" : ""} ${!settings.showImages || !lead.imageUrl ? "no-hero-img" : ""}`}
        role="button"
        tabIndex={0}
        onClick={() => onOpenArticle(lead)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpenArticle(lead);
          }
        }}
      >
        {settings.showImages && lead.imageUrl ? (
          <div className="rss-mag-hero-media">
            <StoryThumb item={lead} feedUrl={feedUrlById.get(lead.feedId) ?? ""} preferLarge showImages />
          </div>
        ) : null}
        <div className="rss-mag-hero-scrim" aria-hidden="true" />
        <div className="rss-mag-hero-body">
          <div className="rss-mag-hero-top">
            <StoryMeta item={lead} rich={leadRich} settings={settings} isRead={readKeys.has(leadKey)} />
            <button
              type="button"
              className={`rss-icon-btn rss-hero-save ${savedKeys.has(leadKey) ? "is-active" : ""}`}
              aria-label={savedKeys.has(leadKey) ? "Remove bookmark" : "Save article"}
              onClick={(e) => {
                e.stopPropagation();
                onToggleSave(lead);
              }}
            >
              {savedKeys.has(leadKey) ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
            </button>
          </div>
          <h2 className="rss-mag-hero-title">{lead.title}</h2>
          {leadExcerpt ? <p className="rss-mag-hero-excerpt">{leadExcerpt}</p> : null}
          <div className="rss-mag-hero-footer">
            <span className="rss-read-cta">
              <FileText size={12} /> Read story
            </span>
          </div>
        </div>
      </div>

      {rest.length > 0 ? (
        <div className="rss-mag-grid">
          {rest.map((item) => {
            const key = getArticleKey(item);
            const rich = richByKey.get(key);
            const excerpt = settings.showSnippet ? getExcerpt(item, rich, 190) : "";
            return (
              <div
                key={item.id}
                className={`rss-mag-card ${readKeys.has(key) ? "is-read" : ""}`}
                role="button"
                tabIndex={0}
                onClick={() => onOpenArticle(item)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onOpenArticle(item);
                  }
                }}
              >
                <div className="rss-mag-card-top">
                  <StoryThumb item={item} feedUrl={feedUrlById.get(item.feedId) ?? ""} showImages={settings.showImages} />
                  <div className="rss-mag-card-head">
                    <StoryMeta item={item} rich={rich} settings={settings} isRead={readKeys.has(key)} />
                    <h3>{item.title}</h3>
                  </div>
                </div>
                {excerpt ? <p className="rss-mag-card-excerpt">{excerpt}</p> : null}
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/* ---------- 2. Split Reader Layout (Rail + Live Reading Pane) ---------- */

export function SplitReaderLayout(
  props: LayoutCommonProps & {
    activeItem: SnapTabFeedItem | null;
    activeRich?: RichArticle;
    isLoadingFull: boolean;
    fullError: string | null;
    onLoadFullArticle: () => void;
    onChangeFont: (font: RssFontFamily) => void;
    onChangeFontSize: (size: RssReaderFontSize) => void;
    mobileShowReader: boolean;
    onCloseMobileReader: () => void;
  }
) {
  const {
    items,
    feedUrlById,
    settings,
    richByKey,
    readKeys,
    savedKeys,
    selectedKey,
    activeItem,
    activeRich,
    isLoadingFull,
    fullError,
    onSelectArticle,
    onToggleSave,
    onToggleRead,
    onLoadFullArticle,
    onChangeFont,
    onChangeFontSize,
    mobileShowReader,
    onCloseMobileReader
  } = props;

  const activeIdx = activeItem ? items.findIndex((i) => getArticleKey(i) === getArticleKey(activeItem)) : -1;

  return (
    <div className={`rss-split ${mobileShowReader ? "show-reader" : ""}`}>
      <div className="rss-split-rail" role="list" aria-label="Headlines">
        {items.map((item) => {
          const key = getArticleKey(item);
          const rich = richByKey.get(key);
          const isSelected = key === selectedKey;
          const isRead = readKeys.has(key);
          const isSaved = savedKeys.has(key);
          return (
            <button
              key={item.id}
              type="button"
              role="listitem"
              className={`rss-split-item ${isSelected ? "is-selected" : ""} ${isRead ? "is-read" : ""}`}
              onClick={() => onSelectArticle(item)}
            >
              <StoryThumb item={item} feedUrl={feedUrlById.get(item.feedId) ?? ""} showImages={settings.showImages} />
              <div className="rss-split-item-text">
                <StoryMeta item={item} rich={rich} settings={settings} isRead={isRead} />
                <strong>{item.title}</strong>
                {settings.showSnippet ? (
                  <small>{getExcerpt(item, rich, 110)}</small>
                ) : null}
              </div>
              {isSaved ? <BookmarkCheck size={12} className="rss-saved-pin" /> : null}
            </button>
          );
        })}
      </div>

      <div className="rss-split-pane">
        {activeItem ? (
          <ReaderPane
            embedded
            item={activeItem}
            richArticle={activeRich}
            isLoadingFull={isLoadingFull}
            fullError={fullError}
            isSaved={savedKeys.has(getArticleKey(activeItem))}
            isRead={readKeys.has(getArticleKey(activeItem))}
            showImages={settings.showImages}
            showReadTime={settings.showReadTime}
            readingFont={settings.readingFont}
            readerFontSize={settings.readerFontSize}
            onChangeFont={onChangeFont}
            onChangeFontSize={onChangeFontSize}
            onLoadFullArticle={onLoadFullArticle}
            onToggleSave={() => onToggleSave(activeItem)}
            onToggleRead={() => onToggleRead(activeItem)}
            onBack={mobileShowReader ? onCloseMobileReader : undefined}
            hasPrev={activeIdx > 0}
            hasNext={activeIdx >= 0 && activeIdx < items.length - 1}
            onPrev={activeIdx > 0 ? () => onSelectArticle(items[activeIdx - 1]) : undefined}
            onNext={activeIdx >= 0 && activeIdx < items.length - 1 ? () => onSelectArticle(items[activeIdx + 1]) : undefined}
          />
        ) : null}
      </div>
    </div>
  );
}

/* ---------- 3. Editorial / Newspaper Layout ---------- */

export function EditorialLayout(props: LayoutCommonProps) {
  const { items, settings, richByKey, readKeys, savedKeys, onOpenArticle, onToggleSave } = props;
  if (items.length === 0) return null;
  const [lead, ...rest] = items;
  const leadKey = getArticleKey(lead);
  const leadRich = richByKey.get(leadKey);
  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric"
  });

  return (
    <div className="rss-scroll-area rss-editorial">
      <div className="rss-ed-masthead">
        <span className="rss-ed-date">{todayLabel}</span>
        <span className="rss-ed-edition">{items.length} stories</span>
      </div>

      <article
        className={`rss-ed-lead ${readKeys.has(leadKey) ? "is-read" : ""}`}
        role="button"
        tabIndex={0}
        onClick={() => onOpenArticle(lead)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpenArticle(lead);
          }
        }}
      >
        <StoryMeta item={lead} rich={leadRich} settings={settings} isRead={readKeys.has(leadKey)} />
        <h2>{lead.title}</h2>
        {settings.showSnippet ? (
          <p>{getExcerpt(lead, leadRich, 460)}</p>
        ) : null}
        <div className="rss-ed-lead-actions">
          <span className="rss-read-cta">
            <FileText size={12} /> Read full story
          </span>
          <button
            type="button"
            className={`rss-icon-btn ${savedKeys.has(leadKey) ? "is-active" : ""}`}
            aria-label="Save article"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSave(lead);
            }}
          >
            {savedKeys.has(leadKey) ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
          </button>
        </div>
      </article>

      {rest.length > 0 ? (
        <div className="rss-ed-columns">
          {rest.map((item) => {
            const key = getArticleKey(item);
            const rich = richByKey.get(key);
            const excerpt = settings.showSnippet ? getExcerpt(item, rich, 240) : "";
            return (
              <article
                key={item.id}
                className={`rss-ed-item ${readKeys.has(key) ? "is-read" : ""}`}
                role="button"
                tabIndex={0}
                onClick={() => onOpenArticle(item)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onOpenArticle(item);
                  }
                }}
              >
                <StoryMeta item={item} rich={rich} settings={settings} isRead={readKeys.has(key)} />
                <h3>{item.title}</h3>
                {excerpt ? <p>{excerpt}</p> : null}
              </article>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/* ---------- 4. Story Cards Layout (Horizontal Carousel) ---------- */

export function CardsLayout(props: LayoutCommonProps) {
  const { items, feedUrlById, settings, richByKey, readKeys, savedKeys, onOpenArticle, onToggleSave } = props;
  const trackRef = useRef<HTMLDivElement>(null);

  const scrollBy = (dir: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(220, el.clientWidth * 0.72), behavior: "smooth" });
  };

  return (
    <div className="rss-cards-wrap">
      <div className="rss-cards-track" ref={trackRef} role="list">
        {items.map((item) => {
          const key = getArticleKey(item);
          const rich = richByKey.get(key);
          const excerpt = settings.showSnippet ? getExcerpt(item, rich, 520) : "";
          return (
            <article
              key={item.id}
              role="listitem"
              className={`rss-story-card ${readKeys.has(key) ? "is-read" : ""}`}
              tabIndex={0}
              onClick={() => onOpenArticle(item)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onOpenArticle(item);
                }
              }}
            >
              {settings.showImages ? (
                <div className="rss-story-card-media">
                  <StoryThumb item={item} feedUrl={feedUrlById.get(item.feedId) ?? ""} preferLarge showImages />
                </div>
              ) : null}
              <div className="rss-story-card-body">
                <StoryMeta item={item} rich={rich} settings={settings} isRead={readKeys.has(key)} />
                <h3>{item.title}</h3>
                {excerpt ? <p>{excerpt}</p> : null}
                <div className="rss-card-actions">
                  <span className="rss-read-cta">
                    <FileText size={12} /> Read
                  </span>
                  <button
                    type="button"
                    className={`rss-icon-btn ${savedKeys.has(key) ? "is-active" : ""}`}
                    aria-label={savedKeys.has(key) ? "Remove bookmark" : "Save article"}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSave(item);
                    }}
                  >
                    {savedKeys.has(key) ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {items.length > 1 ? (
        <div className="rss-cards-nav">
          <button type="button" className="rss-icon-btn" aria-label="Scroll left" onClick={() => scrollBy(-1)}>
            <ChevronLeft size={16} />
          </button>
          <button type="button" className="rss-icon-btn" aria-label="Scroll right" onClick={() => scrollBy(1)}>
            <ChevronRight size={16} />
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* ---------- 5. Briefs Layout (Expandable Inline Accordion) ---------- */

export function BriefsLayout(props: LayoutCommonProps) {
  const { items, feedUrlById, settings, richByKey, readKeys, savedKeys, onOpenArticle, onToggleSave } = props;
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  return (
    <div className="rss-scroll-area rss-briefs" role="list">
      {items.map((item) => {
        const key = getArticleKey(item);
        const rich = richByKey.get(key);
        const isExpanded = expandedKey === key;
        const safeHref = getSafeHttpUrl(item.link);
        const excerpt = getExcerpt(item, rich, isExpanded ? 700 : 140);

        return (
          <div key={item.id} role="listitem" className={`rss-brief-row ${isExpanded ? "is-expanded" : ""} ${readKeys.has(key) ? "is-read" : ""}`}>
            <button
              type="button"
              className="rss-brief-trigger"
              aria-expanded={isExpanded}
              onClick={() => setExpandedKey(isExpanded ? null : key)}
            >
              <StoryThumb item={item} feedUrl={feedUrlById.get(item.feedId) ?? ""} showImages={settings.showImages} />
              <div className="rss-brief-head">
                <StoryMeta item={item} rich={rich} settings={settings} isRead={readKeys.has(key)} />
                <strong>{item.title}</strong>
                {!isExpanded && settings.showSnippet && excerpt ? <small>{excerpt}</small> : null}
              </div>
              <span className="rss-brief-chevron" aria-hidden="true">
                {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </span>
            </button>

            {isExpanded ? (
              <div className="rss-brief-drawer">
                {excerpt ? <p>{excerpt}</p> : <p className="rss-reader-muted">No summary included in this feed.</p>}
                <div className="rss-brief-actions">
                  <button type="button" className="rss-pill-action is-primary" onClick={() => onOpenArticle(item)}>
                    <FileText size={13} /> Open reader
                  </button>
                  <button
                    type="button"
                    className={`rss-pill-action ${savedKeys.has(key) ? "is-active" : ""}`}
                    onClick={() => onToggleSave(item)}
                  >
                    {savedKeys.has(key) ? <BookmarkCheck size={13} /> : <Bookmark size={13} />}
                    {savedKeys.has(key) ? "Saved" : "Save"}
                  </button>
                  {safeHref ? (
                    <a className="rss-pill-action" href={safeHref} target="_blank" rel="noreferrer">
                      <ExternalLink size={13} /> Original
                    </a>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/* ---------- 6. Ticker Layout (Compact Rotating Headline Bar) ---------- */

export function TickerLayout(props: LayoutCommonProps) {
  const { items, feedUrlById, settings, richByKey, readKeys, onOpenArticle } = props;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);

  const safeIndex = items.length > 0 ? index % items.length : 0;
  const intervalMs = Math.max(3, settings.tickerIntervalSec || 7) * 1000;
  const effectivePaused = paused || (settings.tickerPauseOnHover && hovered);

  useEffect(() => {
    if (items.length <= 1 || effectivePaused) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        setIndex((curr) => (curr + 1) % items.length);
      }
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [effectivePaused, intervalMs, items.length]);

  if (items.length === 0) return null;
  const item = items[safeIndex];
  const key = getArticleKey(item);
  const rich = richByKey.get(key);
  const excerpt = settings.showSnippet ? getExcerpt(item, rich, 160) : "";

  return (
    <div
      className="rss-ticker"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div
        className={`rss-ticker-main ${readKeys.has(key) ? "is-read" : ""}`}
        role="button"
        tabIndex={0}
        onClick={() => onOpenArticle(item)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpenArticle(item);
          }
        }}
      >
        <StoryThumb item={item} feedUrl={feedUrlById.get(item.feedId) ?? ""} showImages={settings.showImages} />
        <div className="rss-ticker-copy">
          <StoryMeta item={item} rich={rich} settings={settings} isRead={readKeys.has(key)} />
          <strong>{item.title}</strong>
          {excerpt ? <small>{excerpt}</small> : null}
        </div>
      </div>

      <div className="rss-ticker-controls">
        <span className="rss-ticker-count">
          {safeIndex + 1}/{items.length}
        </span>
        <button
          type="button"
          className="rss-icon-btn"
          aria-label="Previous headline"
          onClick={() => setIndex((curr) => (curr - 1 + items.length) % items.length)}
        >
          <ChevronLeft size={14} />
        </button>
        <button
          type="button"
          className="rss-icon-btn"
          aria-label={paused ? "Resume ticker" : "Pause ticker"}
          onClick={() => setPaused((p) => !p)}
        >
          {paused ? <Play size={13} /> : <Pause size={13} />}
        </button>
        <button
          type="button"
          className="rss-icon-btn"
          aria-label="Next headline"
          onClick={() => setIndex((curr) => (curr + 1) % items.length)}
        >
          <ChevronRight size={14} />
        </button>
      </div>

      {items.length > 1 ? (
        <div className="rss-ticker-progress" aria-hidden="true">
          <span
            key={`${safeIndex}-${effectivePaused}`}
            className={effectivePaused ? "is-paused" : ""}
            style={{ animationDuration: `${intervalMs}ms` }}
          />
        </div>
      ) : null}
    </div>
  );
}
