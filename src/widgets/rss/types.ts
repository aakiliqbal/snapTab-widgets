import type { SnapTabFeedItem } from "../../sdk/snaptab-widget-sdk";
import type { RssFeed } from "./rssUtils";

export type RssFeedMode = "all" | "selected";
export type RssDisplayMode = "compact" | "standard" | "expanded";
export type RssLayoutStyle =
  | "magazine"
  | "splitReader"
  | "editorial"
  | "cards"
  | "briefs"
  | "ticker";
export type RssCardStyle = "auto" | "light" | "dark" | "translucent" | "transparent";
export type RssFontFamily = "sans" | "serif" | "mono";
export type RssReaderFontSize = "sm" | "md" | "lg" | "xl";

export type RssSettings = {
  feeds: RssFeed[];
  feedMode: RssFeedMode;
  selectedFeedId: string | null;
  displayMode: RssDisplayMode;
  layoutStyle: RssLayoutStyle;
  cardStyle: RssCardStyle;
  cardOpacity: number;
  enableGlassBlur: boolean;
  readingFont: RssFontFamily;
  readerFontSize: RssReaderFontSize;
  showImages: boolean;
  showSource: boolean;
  showSnippet: boolean;
  showFilterBar: boolean;
  showReadTime: boolean;
  autoLoadRssContent: boolean;
  tickerIntervalSec: number;
  tickerPauseOnHover: boolean;
  maxItems: number;
  maxItemsPerFeed: number;
  refreshMinutes: number;
};

export const defaultSettings: RssSettings = {
  feeds: [],
  feedMode: "all",
  selectedFeedId: null,
  displayMode: "standard",
  layoutStyle: "magazine",
  cardStyle: "auto",
  cardOpacity: 94,
  enableGlassBlur: true,
  readingFont: "sans",
  readerFontSize: "md",
  showImages: true,
  showSource: true,
  showSnippet: true,
  showFilterBar: true,
  showReadTime: true,
  autoLoadRssContent: true,
  tickerIntervalSec: 7,
  tickerPauseOnHover: true,
  maxItems: 16,
  maxItemsPerFeed: 6,
  refreshMinutes: 30
};

export const LAYOUT_STYLE_META: Array<{
  id: RssLayoutStyle;
  label: string;
  description: string;
}> = [
  { id: "magazine", label: "Magazine", description: "Hero lead story with readable excerpt & card grid." },
  { id: "splitReader", label: "Split Reader", description: "Headline rail paired with live in-widget reading pane." },
  { id: "editorial", label: "Editorial", description: "Newspaper masthead, hairlines & multi-column digests." },
  { id: "cards", label: "Story Cards", description: "Horizontal scrolling magazine cards with summaries." },
  { id: "briefs", label: "Briefs", description: "Clean list with inline expandable article summaries." },
  { id: "ticker", label: "Ticker", description: "Compact rotating headline strip with progress bar." }
];

export type InlineRun =
  | { type: "text"; text: string }
  | { type: "strong"; text: string }
  | { type: "em"; text: string }
  | { type: "code"; text: string }
  | { type: "link"; text: string; href: string };

export type SanitizedBlock =
  | { type: "heading"; level: 2 | 3 | 4; text: string }
  | { type: "paragraph"; runs: InlineRun[] }
  | { type: "quote"; runs: InlineRun[] }
  | { type: "list"; ordered: boolean; items: InlineRun[][] }
  | { type: "code"; text: string }
  | { type: "image"; src: string; alt: string };

export type RichArticle = {
  blocks: SanitizedBlock[];
  plainText: string;
  wordCount: number;
  readMinutes: number;
  heroImage?: string;
  author?: string;
  source: "rss" | "page";
};

export type SavedArticle = {
  id: string;
  feedId: string;
  feedTitle: string;
  title: string;
  link: string;
  snippet?: string;
  publishedAt?: string;
  author?: string;
  imageUrl?: string;
  savedAt: number;
};

export type FeedFailure = { feedId: string; title: string; message: string };
export type FeedCheckStatus = { state: "checking" | "ok" | "error"; message: string };

export type ActiveFilter = "all" | "unread" | "saved" | string;

export function getArticleKey(item: Pick<SnapTabFeedItem, "link" | "id" | "title">): string {
  const raw = (item.link || item.id || item.title || "").trim();
  if (!raw) return "";
  try {
    const u = new URL(raw);
    u.hash = "";
    return u.toString().replace(/\/$/, "");
  } catch {
    return raw;
  }
}

export function getSafeHttpUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function getFeedFaviconUrl(feedUrl: string): string | undefined {
  try {
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(new URL(feedUrl).hostname)}&sz=64`;
  } catch {
    return undefined;
  }
}

export function getFeedInitials(title: string): string {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "R";
  return (words.length === 1 ? words[0].slice(0, 2) : `${words[0][0]}${words[1][0]}`).toUpperCase();
}

export function formatRelativeTime(value: string | undefined): string | null {
  if (!value) return null;
  const elapsedMs = Date.now() - Date.parse(value);
  if (!Number.isFinite(elapsedMs)) return null;
  const minutes = Math.max(0, Math.floor(elapsedMs / 60_000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d`;
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function formatFullDate(value: string | undefined): string | null {
  if (!value) return null;
  const ts = Date.parse(value);
  if (!Number.isFinite(ts)) return null;
  return new Date(ts).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric"
  });
}

export function estimateReadMinutes(text: string | undefined): number {
  if (!text) return 1;
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 210));
}

export function getItemTime(item: Pick<SnapTabFeedItem, "publishedAt">): number {
  const parsed = item.publishedAt ? Date.parse(item.publishedAt) : NaN;
  return Number.isFinite(parsed) ? parsed : 0;
}

export function savedToFeedItem(saved: SavedArticle): SnapTabFeedItem {
  return {
    id: saved.id,
    feedId: saved.feedId,
    feedTitle: saved.feedTitle,
    title: saved.title,
    link: saved.link,
    snippet: saved.snippet,
    publishedAt: saved.publishedAt,
    author: saved.author,
    imageUrl: saved.imageUrl
  };
}
