import {
  estimateReadMinutes,
  getArticleKey,
  type InlineRun,
  type RichArticle,
  type SanitizedBlock
} from "./types";

const MAX_RSS_CACHE = 220;
const MAX_PAGE_CACHE = 40;
const rssRichCache = new Map<string, RichArticle>();
const pageArticleCache = new Map<string, RichArticle>();

function setBounded<K, V>(map: Map<K, V>, key: K, value: V, limit: number) {
  if (map.has(key)) map.delete(key);
  map.set(key, value);
  if (map.size > limit) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
}

export function getCachedRssRichArticle(key: string): RichArticle | undefined {
  return rssRichCache.get(key);
}

export function getCachedPageArticle(key: string): RichArticle | undefined {
  return pageArticleCache.get(key);
}

export function cachePageArticle(key: string, article: RichArticle): void {
  setBounded(pageArticleCache, key, article, MAX_PAGE_CACHE);
}

function resolveSafeUrl(raw: string | null | undefined, baseUrl: string): string | undefined {
  if (!raw) return undefined;
  try {
    const u = new URL(raw.trim(), baseUrl);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

function collapseWs(text: string): string {
  return text.replace(/\s+/g, " ");
}

function extractInlineRuns(node: Node, baseUrl: string): InlineRun[] {
  const runs: InlineRun[] = [];

  const walk = (curr: Node, style: "text" | "strong" | "em" | "code", href?: string) => {
    if (curr.nodeType === Node.TEXT_NODE) {
      const value = curr.textContent ?? "";
      if (!value) return;
      if (href) {
        runs.push({ type: "link", text: value, href });
      } else {
        runs.push({ type: style, text: value });
      }
      return;
    }

    if (curr.nodeType !== Node.ELEMENT_NODE) return;
    const el = curr as Element;
    const tag = el.tagName.toLowerCase();
    if (["script", "style", "noscript", "svg", "iframe", "button", "form", "input"].includes(tag)) return;
    if (tag === "br") {
      runs.push({ type: "text", text: " " });
      return;
    }
    if (tag === "a") {
      const safeHref = resolveSafeUrl(el.getAttribute("href"), baseUrl);
      for (const child of Array.from(el.childNodes)) {
        walk(child, style, safeHref ?? href);
      }
      return;
    }
    if (tag === "strong" || tag === "b") {
      for (const child of Array.from(el.childNodes)) walk(child, "strong", href);
      return;
    }
    if (tag === "em" || tag === "i") {
      for (const child of Array.from(el.childNodes)) walk(child, "em", href);
      return;
    }
    if (tag === "code") {
      for (const child of Array.from(el.childNodes)) walk(child, "code", href);
      return;
    }
    for (const child of Array.from(el.childNodes)) walk(child, style, href);
  };

  walk(node, "text");

  // Merge adjacent runs of identical style and normalize outer whitespace.
  const merged: InlineRun[] = [];
  for (const run of runs) {
    const text = collapseWs(run.text);
    if (!text) continue;
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.type === run.type &&
      (run.type !== "link" || (prev.type === "link" && prev.href === run.href))
    ) {
      prev.text = `${prev.text}${text}`;
    } else {
      merged.push({ ...run, text } as InlineRun);
    }
  }
  if (merged.length > 0) {
    merged[0].text = merged[0].text.trimStart();
    merged[merged.length - 1].text = merged[merged.length - 1].text.trimEnd();
  }
  return merged.filter((r) => r.text.length > 0);
}

const NOISE_SELECTOR = [
  "script",
  "style",
  "noscript",
  "svg",
  "iframe",
  "form",
  "input",
  "button",
  "select",
  "textarea",
  "nav",
  "header",
  "footer",
  "aside",
  "[role='navigation']",
  "[role='banner']",
  "[role='contentinfo']",
  "[role='complementary']",
  "[aria-hidden='true']",
  ".ad",
  ".ads",
  ".advert",
  ".advertisement",
  ".newsletter",
  ".cookie",
  ".cookies",
  ".popup",
  ".modal",
  ".share",
  ".social",
  ".related",
  ".recommended",
  ".comments",
  ".comment-list",
  ".sidebar",
  ".breadcrumb",
  ".breadcrumbs",
  ".author-bio",
  ".paywall",
  ".subscribe"
].join(",");

function extractBlocksFromRoot(root: Element, baseUrl: string): SanitizedBlock[] {
  const blocks: SanitizedBlock[] = [];
  const seenText = new Set<string>();
  const seenImg = new Set<string>();

  const pushParagraph = (runs: InlineRun[], isQuote = false) => {
    const combined = collapseWs(runs.map((r) => r.text).join("")).trim();
    if (combined.length < 2) return;
    if (seenText.has(combined)) return;
    seenText.add(combined);
    blocks.push(isQuote ? { type: "quote", runs } : { type: "paragraph", runs });
  };

  const visit = (el: Element) => {
    const tag = el.tagName.toLowerCase();
    if (["script", "style", "noscript", "svg", "iframe", "form", "nav", "footer", "aside"].includes(tag)) {
      return;
    }

    if (/^h[1-6]$/.test(tag)) {
      const text = collapseWs(el.textContent ?? "").trim();
      if (text.length >= 2 && !seenText.has(text)) {
        seenText.add(text);
        const levelNum = Number(tag[1]);
        const level: 2 | 3 | 4 = levelNum <= 2 ? 2 : levelNum === 3 ? 3 : 4;
        blocks.push({ type: "heading", level, text });
      }
      return;
    }

    if (tag === "p") {
      // Capture inline images inside paragraphs if present.
      for (const img of Array.from(el.querySelectorAll("img"))) {
        const src = resolveSafeUrl(img.getAttribute("src") ?? img.getAttribute("data-src"), baseUrl);
        if (src && !seenImg.has(src)) {
          seenImg.add(src);
          blocks.push({ type: "image", src, alt: (img.getAttribute("alt") ?? "").trim() });
        }
      }
      pushParagraph(extractInlineRuns(el, baseUrl));
      return;
    }

    if (tag === "blockquote") {
      pushParagraph(extractInlineRuns(el, baseUrl), true);
      return;
    }

    if (tag === "pre") {
      const text = (el.textContent ?? "").trim();
      if (text.length > 0) {
        blocks.push({ type: "code", text: text.slice(0, 4000) });
      }
      return;
    }

    if (tag === "ul" || tag === "ol") {
      const items = Array.from(el.children)
        .filter((c) => c.tagName.toLowerCase() === "li")
        .map((li) => extractInlineRuns(li, baseUrl))
        .filter((runs) => runs.length > 0);
      if (items.length > 0) {
        blocks.push({ type: "list", ordered: tag === "ol", items });
      }
      return;
    }

    if (tag === "img") {
      const src = resolveSafeUrl(el.getAttribute("src") ?? el.getAttribute("data-src"), baseUrl);
      const w = Number(el.getAttribute("width") || 0);
      const h = Number(el.getAttribute("height") || 0);
      const looksLikeTracker = (w > 0 && w <= 24) || (h > 0 && h <= 24);
      if (src && !looksLikeTracker && !seenImg.has(src)) {
        seenImg.add(src);
        blocks.push({ type: "image", src, alt: (el.getAttribute("alt") ?? "").trim() });
      }
      return;
    }

    if (tag === "figure") {
      const img = el.querySelector("img");
      if (img) visit(img);
      const caption = el.querySelector("figcaption");
      if (caption) {
        const capRuns = extractInlineRuns(caption, baseUrl);
        if (capRuns.length > 0) pushParagraph(capRuns, true);
      }
      return;
    }

    const childElements = Array.from(el.children);
    if (childElements.length === 0) {
      const text = collapseWs(el.textContent ?? "").trim();
      if (text.length >= 20) {
        pushParagraph([{ type: "text", text }]);
      }
      return;
    }

    // If a container mixes raw text nodes and inline elements without <p> wrappers, collect them.
    const hasBlockChild = childElements.some((c) =>
      /^(p|div|section|article|main|ul|ol|blockquote|pre|h[1-6]|figure|table)$/.test(c.tagName.toLowerCase())
    );
    if (!hasBlockChild) {
      pushParagraph(extractInlineRuns(el, baseUrl));
      return;
    }

    for (const child of childElements) {
      visit(child);
    }
  };

  visit(root);
  return blocks.slice(0, 140);
}

function buildRichArticle(
  blocks: SanitizedBlock[],
  source: "rss" | "page",
  meta: { heroImage?: string; author?: string } = {}
): RichArticle {
  const plainParts: string[] = [];
  let heroImage = meta.heroImage;

  for (const b of blocks) {
    if (b.type === "heading" || b.type === "code") {
      plainParts.push(b.text);
    } else if (b.type === "paragraph" || b.type === "quote") {
      plainParts.push(b.runs.map((r) => r.text).join(""));
    } else if (b.type === "list") {
      for (const item of b.items) {
        plainParts.push(item.map((r) => r.text).join(""));
      }
    } else if (b.type === "image" && !heroImage) {
      heroImage = b.src;
    }
  }

  const plainText = collapseWs(plainParts.join(" ")).trim();
  const wordCount = plainText ? plainText.split(/\s+/).length : 0;

  return {
    blocks,
    plainText,
    wordCount,
    readMinutes: estimateReadMinutes(plainText),
    heroImage,
    author: meta.author,
    source
  };
}

function parseHtmlToRichArticle(html: string, baseUrl: string, source: "rss" | "page"): RichArticle {
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const node of Array.from(doc.body.querySelectorAll("script,style,noscript,svg,iframe"))) {
    node.remove();
  }
  const blocks = extractBlocksFromRoot(doc.body, baseUrl);
  if (blocks.length === 0) {
    const plain = collapseWs(doc.body.textContent ?? "").trim();
    if (plain) {
      blocks.push({ type: "paragraph", runs: [{ type: "text", text: plain }] });
    }
  }
  return buildRichArticle(blocks, source);
}

function readTagText(el: Element, localNames: string[]): string | undefined {
  for (const name of localNames) {
    const exact = el.querySelector(name);
    if (exact?.textContent?.trim()) return exact.textContent.trim();
    const byLocal = Array.from(el.getElementsByTagName("*")).find(
      (child) => child.parentElement === el && child.localName.toLowerCase() === name.toLowerCase()
    );
    if (byLocal?.textContent?.trim()) return byLocal.textContent.trim();
  }
  return undefined;
}

export function extractRichContentFromFeedXml(xmlText: string, feedUrl: string): number {
  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(xmlText.trimStart(), "text/xml");
  } catch {
    return 0;
  }
  if (doc.querySelector("parsererror")) return 0;

  let stored = 0;
  const channel = doc.querySelector("channel");
  if (channel) {
    for (const item of Array.from(channel.querySelectorAll("item"))) {
      const link = readTagText(item, ["link"]) ?? feedUrl;
      const title = readTagText(item, ["title"]) ?? "";
      const key = getArticleKey({ link, id: "", title });
      const rawHtml =
        readTagText(item, ["encoded", "content:encoded"]) ??
        readTagText(item, ["description"]) ??
        "";
      if (!rawHtml || !key) continue;
      const author = readTagText(item, ["creator", "dc:creator", "author"]);
      const article = parseHtmlToRichArticle(rawHtml, link, "rss");
      if (article.wordCount === 0) continue;
      if (author) article.author = author;
      setBounded(rssRichCache, key, article, MAX_RSS_CACHE);
      stored += 1;
    }
    return stored;
  }

  const atomFeed = doc.querySelector("feed");
  if (atomFeed) {
    for (const entry of Array.from(atomFeed.querySelectorAll("entry"))) {
      const linkEl = Array.from(entry.querySelectorAll("link")).find((l) => {
        const rel = l.getAttribute("rel");
        return !rel || rel === "alternate";
      });
      const link = linkEl?.getAttribute("href")?.trim() || linkEl?.textContent?.trim() || feedUrl;
      const title = readTagText(entry, ["title"]) ?? "";
      const key = getArticleKey({ link, id: "", title });
      const rawHtml = readTagText(entry, ["content"]) ?? readTagText(entry, ["summary"]) ?? "";
      if (!rawHtml || !key) continue;
      const author = entry.querySelector("author > name")?.textContent?.trim();
      const article = parseHtmlToRichArticle(rawHtml, link, "rss");
      if (article.wordCount === 0) continue;
      if (author) article.author = author;
      setBounded(rssRichCache, key, article, MAX_RSS_CACHE);
      stored += 1;
    }
  }
  return stored;
}

function scoreCandidateElement(el: Element): number {
  const tag = el.tagName.toLowerCase();
  const paragraphs = Array.from(el.querySelectorAll("p"));
  const pTextLen = paragraphs.reduce((sum, p) => sum + (p.textContent?.trim().length ?? 0), 0);
  if (pTextLen < 120) return -1;

  const linkTextLen = Array.from(el.querySelectorAll("a")).reduce(
    (sum, a) => sum + (a.textContent?.trim().length ?? 0),
    0
  );
  const totalLen = Math.max(1, el.textContent?.trim().length ?? 1);
  const linkDensity = Math.min(1, linkTextLen / totalLen);

  let bonus = 0;
  if (tag === "article") bonus += 400;
  else if (tag === "main" || el.getAttribute("role") === "main") bonus += 260;

  const ident = `${el.className || ""} ${el.id || ""}`.toLowerCase();
  if (/article|post-content|entry-content|story-body|article-body|main-content|prose|markdown/.test(ident)) {
    bonus += 220;
  }
  if (/comment|sidebar|footer|nav|header|menu|related|recommend|newsletter|share/.test(ident)) {
    bonus -= 300;
  }

  return (pTextLen + bonus) * (1 - linkDensity * 0.65);
}

export function extractArticleFromHtml(html: string, pageUrl: string): RichArticle {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const heroImage =
    resolveSafeUrl(doc.querySelector("meta[property='og:image']")?.getAttribute("content"), pageUrl) ??
    resolveSafeUrl(doc.querySelector("meta[name='twitter:image']")?.getAttribute("content"), pageUrl);
  const author =
    doc.querySelector("meta[name='author']")?.getAttribute("content")?.trim() ||
    doc.querySelector("meta[property='article:author']")?.getAttribute("content")?.trim() ||
    undefined;
  const metaDesc =
    doc.querySelector("meta[property='og:description']")?.getAttribute("content")?.trim() ||
    doc.querySelector("meta[name='description']")?.getAttribute("content")?.trim() ||
    undefined;

  for (const noise of Array.from(doc.body.querySelectorAll(NOISE_SELECTOR))) {
    noise.remove();
  }

  const candidates = Array.from(doc.body.querySelectorAll("article, main, [role='main'], section, div"));
  let bestEl: Element = doc.body;
  let bestScore = -1;
  for (const el of candidates) {
    const score = scoreCandidateElement(el);
    if (score > bestScore) {
      bestScore = score;
      bestEl = el;
    }
  }

  const blocks = extractBlocksFromRoot(bestEl, pageUrl);
  let article = buildRichArticle(blocks, "page", { heroImage, author });

  // Fall back to meta description if page body was JS-only or gated.
  if (article.wordCount < 25 && metaDesc) {
    article = buildRichArticle([{ type: "paragraph", runs: [{ type: "text", text: metaDesc }] }], "page", {
      heroImage,
      author
    });
  }

  return article;
}
