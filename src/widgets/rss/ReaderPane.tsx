import { useState } from "react";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  LoaderCircle,
  MailCheck,
  MailOpen
} from "lucide-react";
import type { SnapTabFeedItem } from "../../sdk/snaptab-widget-sdk";
import {
  formatFullDate,
  formatRelativeTime,
  getSafeHttpUrl,
  type InlineRun,
  type RichArticle,
  type RssFontFamily,
  type RssReaderFontSize,
  type SanitizedBlock
} from "./types";

function renderInlineRuns(runs: InlineRun[]) {
  return runs.map((run, idx) => {
    switch (run.type) {
      case "strong":
        return <strong key={idx}>{run.text}</strong>;
      case "em":
        return <em key={idx}>{run.text}</em>;
      case "code":
        return <code key={idx}>{run.text}</code>;
      case "link":
        return (
          <a key={idx} href={run.href} target="_blank" rel="noreferrer">
            {run.text}
          </a>
        );
      default:
        return <span key={idx}>{run.text}</span>;
    }
  });
}

function ArticleBlocks({ blocks, showImages }: { blocks: SanitizedBlock[]; showImages: boolean }) {
  return (
    <div className="rss-reader-body">
      {blocks.map((block, idx) => {
        switch (block.type) {
          case "heading":
            if (block.level === 2) return <h2 key={idx}>{block.text}</h2>;
            if (block.level === 3) return <h3 key={idx}>{block.text}</h3>;
            return <h4 key={idx}>{block.text}</h4>;
          case "paragraph":
            return <p key={idx}>{renderInlineRuns(block.runs)}</p>;
          case "quote":
            return <blockquote key={idx}>{renderInlineRuns(block.runs)}</blockquote>;
          case "code":
            return (
              <pre key={idx}>
                <code>{block.text}</code>
              </pre>
            );
          case "list":
            return block.ordered ? (
              <ol key={idx}>
                {block.items.map((item, i) => (
                  <li key={i}>{renderInlineRuns(item)}</li>
                ))}
              </ol>
            ) : (
              <ul key={idx}>
                {block.items.map((item, i) => (
                  <li key={i}>{renderInlineRuns(item)}</li>
                ))}
              </ul>
            );
          case "image":
            return showImages ? <ReaderImage key={idx} src={block.src} alt={block.alt} /> : null;
        }
      })}
    </div>
  );
}

function ReaderImage({ src, alt, hero = false }: { src: string; alt: string; hero?: boolean }) {
  const [broken, setBroken] = useState(false);
  if (broken) return null;
  return (
    <img
      className={hero ? "rss-reader-hero" : "rss-reader-inline-img"}
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setBroken(true)}
    />
  );
}

const FONT_SIZE_ORDER: RssReaderFontSize[] = ["sm", "md", "lg", "xl"];
const FONT_CYCLE: RssFontFamily[] = ["sans", "serif", "mono"];

export function ReaderPane({
  item,
  richArticle,
  isLoadingFull,
  fullError,
  isSaved,
  isRead,
  showImages,
  showReadTime,
  readingFont,
  readerFontSize,
  onChangeFont,
  onChangeFontSize,
  onLoadFullArticle,
  onToggleSave,
  onToggleRead,
  onBack,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
  embedded = false
}: {
  item: SnapTabFeedItem;
  richArticle?: RichArticle;
  isLoadingFull: boolean;
  fullError: string | null;
  isSaved: boolean;
  isRead: boolean;
  showImages: boolean;
  showReadTime: boolean;
  readingFont: RssFontFamily;
  readerFontSize: RssReaderFontSize;
  onChangeFont: (font: RssFontFamily) => void;
  onChangeFontSize: (size: RssReaderFontSize) => void;
  onLoadFullArticle: () => void;
  onToggleSave: () => void;
  onToggleRead: () => void;
  onBack?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  hasPrev?: boolean;
  hasNext?: boolean;
  embedded?: boolean;
}) {
  const safeHref = getSafeHttpUrl(item.link);
  const heroSrc = richArticle?.heroImage || item.imageUrl;
  const author = richArticle?.author || item.author;
  const relDate = formatRelativeTime(item.publishedAt);
  const fullDate = formatFullDate(item.publishedAt);
  const sizeIdx = FONT_SIZE_ORDER.indexOf(readerFontSize);
  const hasRichBlocks = Boolean(richArticle && richArticle.blocks.length > 0);
  const isFromPage = richArticle?.source === "page";
  const bodyHasHero = Boolean(
    heroSrc && richArticle?.blocks.some((b) => b.type === "image" && b.src === heroSrc)
  );

  return (
    <article
      className={`rss-reader ${embedded ? "is-embedded" : "is-overlay"} font-${readingFont} size-${readerFontSize}`}
      aria-label={item.title}
    >
      <div className="rss-reader-toolbar">
        <div className="rss-reader-toolbar-group">
          {onBack ? (
            <button type="button" className="rss-icon-btn" aria-label="Back to headlines" title="Back (Esc)" onClick={onBack}>
              <ArrowLeft size={15} />
            </button>
          ) : null}
          {onPrev ? (
            <button type="button" className="rss-icon-btn" disabled={!hasPrev} aria-label="Previous article" title="Previous (k)" onClick={onPrev}>
              <ChevronLeft size={15} />
            </button>
          ) : null}
          {onNext ? (
            <button type="button" className="rss-icon-btn" disabled={!hasNext} aria-label="Next article" title="Next (j)" onClick={onNext}>
              <ChevronRight size={15} />
            </button>
          ) : null}
        </div>

        <div className="rss-reader-toolbar-group">
          <button
            type="button"
            className="rss-text-btn"
            disabled={sizeIdx <= 0}
            aria-label="Smaller text"
            title="Smaller text"
            onClick={() => onChangeFontSize(FONT_SIZE_ORDER[Math.max(0, sizeIdx - 1)])}
          >
            A−
          </button>
          <button
            type="button"
            className="rss-text-btn"
            disabled={sizeIdx >= FONT_SIZE_ORDER.length - 1}
            aria-label="Larger text"
            title="Larger text"
            onClick={() => onChangeFontSize(FONT_SIZE_ORDER[Math.min(FONT_SIZE_ORDER.length - 1, sizeIdx + 1)])}
          >
            A+
          </button>
          <button
            type="button"
            className="rss-text-btn"
            aria-label={`Font: ${readingFont}`}
            title="Switch font (Sans / Serif / Mono)"
            onClick={() => {
              const next = FONT_CYCLE[(FONT_CYCLE.indexOf(readingFont) + 1) % FONT_CYCLE.length];
              onChangeFont(next);
            }}
          >
            {readingFont === "serif" ? "Serif" : readingFont === "mono" ? "Mono" : "Sans"}
          </button>
          <button
            type="button"
            className={`rss-icon-btn ${isRead ? "" : "is-active"}`}
            aria-label={isRead ? "Mark as unread" : "Mark as read"}
            title={isRead ? "Mark as unread" : "Mark as read"}
            onClick={onToggleRead}
          >
            {isRead ? <MailOpen size={14} /> : <MailCheck size={14} />}
          </button>
          <button
            type="button"
            className={`rss-icon-btn ${isSaved ? "is-active" : ""}`}
            aria-label={isSaved ? "Remove bookmark" : "Save article"}
            title={isSaved ? "Remove bookmark" : "Save for later"}
            onClick={onToggleSave}
          >
            {isSaved ? <BookmarkCheck size={14} /> : <Bookmark size={14} />}
          </button>
          {safeHref ? (
            <a className="rss-icon-btn" href={safeHref} target="_blank" rel="noreferrer" aria-label="Open original article" title="Open original">
              <ExternalLink size={14} />
            </a>
          ) : null}
        </div>
      </div>

      <div className="rss-reader-scroll">
        <div className="rss-reader-inner">
          <div className="rss-reader-meta">
            <span className="rss-source-pill">{item.feedTitle}</span>
            {author ? <span>{author}</span> : null}
            {relDate ? <time dateTime={item.publishedAt} title={fullDate ?? undefined}>{fullDate ?? relDate}</time> : null}
            {showReadTime && richArticle ? <span>{richArticle.readMinutes} min read</span> : null}
          </div>

          <h1 className="rss-reader-title">{item.title}</h1>

          {showImages && heroSrc && !bodyHasHero ? <ReaderImage src={heroSrc} alt="" hero /> : null}

          {hasRichBlocks ? (
            <ArticleBlocks blocks={richArticle!.blocks} showImages={showImages} />
          ) : item.snippet ? (
            <div className="rss-reader-body">
              <p>{item.snippet}</p>
            </div>
          ) : (
            <p className="rss-reader-muted">No summary was included in this feed item.</p>
          )}

          <div className="rss-reader-footer">
            {!isFromPage && safeHref ? (
              <button
                type="button"
                className="rss-load-full-btn"
                disabled={isLoadingFull}
                onClick={onLoadFullArticle}
              >
                {isLoadingFull ? (
                  <>
                    <LoaderCircle size={14} className="rss-spin" />
                    Loading full article…
                  </>
                ) : (
                  <>
                    <FileText size={14} />
                    {richArticle && richArticle.wordCount > 120 ? "Fetch full web page" : "Load full article"}
                  </>
                )}
              </button>
            ) : isFromPage ? (
              <span className="rss-reader-badge">Full article loaded</span>
            ) : null}

            {safeHref ? (
              <a className="rss-open-original-link" href={safeHref} target="_blank" rel="noreferrer">
                Open original <ExternalLink size={13} />
              </a>
            ) : null}
          </div>

          {fullError ? <p className="rss-reader-error">{fullError}</p> : null}
        </div>
      </div>
    </article>
  );
}
