export type RssFeed = { id: string; title: string; url: string };

export function parseOpmlFeeds(xmlText: string): RssFeed[] {
  const document = parseXml(escapeLooseXmlAttributeAmpersands(xmlText), "OPML file");
  const outlines = Array.from(document.querySelectorAll("outline"));
  const seenUrls = new Set<string>();
  const feeds: RssFeed[] = [];

  for (const outline of outlines) {
    const url = normalizeFeedUrl(outline.getAttribute("xmlUrl") ?? outline.getAttribute("xmlurl"));
    if (!url || seenUrls.has(url)) {
      continue;
    }

    seenUrls.add(url);
    const title = normalizeText(outline.getAttribute("title") ?? outline.getAttribute("text")) ?? getFeedTitleFromUrl(url);
    feeds.push({ id: createRssFeedId(url), title, url });
  }

  return feeds;
}

export function serializeOpmlFeeds(feeds: RssFeed[]): string {
  const outlines = feeds
    .map((feed) => {
      const title = escapeXml(feed.title);
      const url = escapeXml(feed.url);
      return `    <outline text="${title}" title="${title}" type="rss" xmlUrl="${url}" />`;
    })
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    "  <head>",
    "    <title>SnapTab RSS Feeds</title>",
    "  </head>",
    "  <body>",
    outlines,
    "  </body>",
    "</opml>"
  ].join("\n");
}

export function createRssFeedId(url: string) {
  return `rss-${hashString(url)}`;
}

export function normalizeFeedUrl(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return null;
    }

    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

function normalizeText(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

function getFeedTitleFromUrl(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "RSS Feed";
  }
}

function parseXml(xmlText: string, label: string) {
  const document = new DOMParser().parseFromString(xmlText.trimStart(), "text/xml");
  if (document.querySelector("parsererror")) {
    throw new Error(`${label} is not valid XML.`);
  }

  return document;
}

function escapeXml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeLooseXmlAttributeAmpersands(xmlText: string) {
  return xmlText.replace(/&(?!#\d+;|#x[\da-fA-F]+;|[a-zA-Z][\w.-]*;)/g, "&amp;");
}

function hashString(value: string) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }

  return hash.toString(36);
}
