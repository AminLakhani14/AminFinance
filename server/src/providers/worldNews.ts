/**
 * World and Pakistani headlines from outlets' public RSS feeds.
 *
 * No API key, no scraping of article bodies: each outlet publishes a feed with
 * a title, link, date and usually an image, and we only reshape that. Two
 * outlets need help:
 *
 *  - CNN stopped updating its RSS feeds in 2023, so its headlines come from
 *    lite.cnn.com (a plain-HTML list) and each story's image and timestamp from
 *    the article's own <meta> tags, reading only the <head> of the page.
 *  - Hum News sits behind a bot wall that answers 403 to any server, so it is
 *    not listed rather than listed-and-always-failing.
 */
import type { WorldNewsArticle, WorldNewsCategory } from '@aminfinance/shared';
import { httpGet, httpGetText } from '../lib/http.js';
import { cached } from '../lib/cache.js';

/** Several outlets serve a stripped or empty feed to unfamiliar agents. */
const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

export interface FeedSource {
  id: string;
  name: string;
  /** One or more feeds; a mixed feed maps each item by its own <category>. */
  feeds: Array<{ url: string; category: WorldNewsCategory }>;
  kind?: 'rss' | 'cnn-lite';
}

export const SOURCES: FeedSource[] = [
  { id: 'bbc', name: 'BBC News', feeds: [
    { url: 'https://feeds.bbci.co.uk/news/world/rss.xml', category: 'world' },
    { url: 'https://feeds.bbci.co.uk/news/business/rss.xml', category: 'business' },
  ] },
  { id: 'cnn', name: 'CNN', kind: 'cnn-lite', feeds: [{ url: 'https://lite.cnn.com/', category: 'world' }] },
  { id: 'guardian', name: 'The Guardian', feeds: [{ url: 'https://www.theguardian.com/world/rss', category: 'world' }] },
  { id: 'sky', name: 'Sky News', feeds: [{ url: 'https://feeds.skynews.com/feeds/rss/world.xml', category: 'world' }] },
  { id: 'nyt', name: 'New York Times', feeds: [{ url: 'https://rss.nytimes.com/services/xml/rss/nyt/World.xml', category: 'world' }] },
  { id: 'ary', name: 'ARY News', feeds: [{ url: 'https://arynews.tv/feed/', category: 'pakistan' }] },
  { id: 'geo', name: 'Geo News', feeds: [
    { url: 'https://www.geo.tv/rss/1/1', category: 'pakistan' },
    { url: 'https://www.geo.tv/rss/1/2', category: 'world' },
    { url: 'https://www.geo.tv/rss/1/3', category: 'business' },
    { url: 'https://www.geo.tv/rss/1/4', category: 'sports' },
  ] },
  { id: 'dawn', name: 'Dawn', feeds: [{ url: 'https://www.dawn.com/feeds/home', category: 'pakistan' }] },
  { id: 'tribune', name: 'Express Tribune', feeds: [{ url: 'https://tribune.com.pk/feed/home', category: 'pakistan' }] },
  { id: 'brecorder', name: 'Business Recorder', feeds: [{ url: 'https://www.brecorder.com/feeds/latest-news', category: 'business' }] },
];

const PER_SOURCE = 30;
const CNN_STORIES = 14;
export const WORLD_NEWS_TTL = 10 * 60_000;

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', shy: '',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : match;
    }
    return NAMED_ENTITIES[code.toLowerCase()] ?? match;
  });
}

function unwrapCdata(text: string): string {
  return text.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
}

/** Feeds variously send markup raw, in CDATA, or entity-escaped (`&lt;p&gt;`). */
function stripHtml(html: string): string {
  const once = html.replace(/<[^>]+>/g, ' ');
  return decodeEntities(decodeEntities(once).replace(/<\/?[a-z][^>]*>/gi, ' ')).replace(/\s+/g, ' ').trim();
}

function tag(xml: string, name: string): string | null {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(xml);
  return m ? unwrapCdata(m[1]!).trim() : null;
}

function allTags(xml: string, name: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'gi');
  for (let m = re.exec(xml); m; m = re.exec(xml)) out.push(stripHtml(unwrapCdata(m[1]!)));
  return out;
}

function attr(fragment: string, name: string): string | null {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(fragment);
  return m ? decodeEntities(m[2] ?? m[3] ?? '') : null;
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20))}…`;
}

/** Largest image the item offers, upgraded where the CDN lets us ask for more. */
function pickImage(item: string): string | null {
  let best: { url: string; width: number } | null = null;
  const consider = (url: string | null, width: number) => {
    if (!url || !/^https?:\/\//i.test(url)) return;
    if (!best || width > best.width) best = { url, width };
  };

  for (const m of item.matchAll(/<media:(?:content|thumbnail)\b[^>]*>/gi)) {
    const medium = attr(m[0], 'medium');
    const type = attr(m[0], 'type');
    if ((medium && medium !== 'image') || (type && !type.startsWith('image'))) continue;
    consider(attr(m[0], 'url'), Number(attr(m[0], 'width') ?? 0) || 1);
  }
  for (const m of item.matchAll(/<enclosure\b[^>]*>/gi)) {
    if ((attr(m[0], 'type') ?? 'image').startsWith('image')) consider(attr(m[0], 'url'), 1);
  }
  if (!best) {
    const body = decodeEntities(unwrapCdata(item));
    const img = /<img\b[^>]*>/i.exec(body);
    if (img) consider(attr(img[0], 'src'), 1);
  }

  const chosen = (best as { url: string } | null)?.url ?? null;
  if (!chosen) return null;
  // BBC's feed links a 240px thumbnail; the same path serves larger widths.
  return chosen.replace(/(ichef\.bbci\.co\.uk\/(?:ace\/standard|news))\/\d+\//, '$1/800/');
}

function categoryOf(itemCategories: string[], fallback: WorldNewsCategory): WorldNewsCategory {
  const joined = itemCategories.join(' ').toLowerCase();
  if (!joined) return fallback;
  if (/\b(sports?|cricket|football)\b/.test(joined)) return 'sports';
  if (/\b(business|econom|market|finance|stocks?|budget|energy|tech)/.test(joined)) return 'business';
  if (/\b(world|international|global|middle east|asia|europe|americas?|africa|us|uk)\b/.test(joined)) return 'world';
  if (/\b(pakistan|national|karachi|lahore|islamabad|punjab|sindh|kp|balochistan)\b/.test(joined)) return 'pakistan';
  return fallback;
}

function idFor(sourceId: string, url: string): string {
  let hash = 0;
  for (let i = 0; i < url.length; i++) hash = (Math.imul(31, hash) + url.charCodeAt(i)) | 0;
  return `${sourceId}-${(hash >>> 0).toString(36)}`;
}

// ---------------------------------------------------------------------------
// RSS
// ---------------------------------------------------------------------------

export function parseRss(xml: string, source: FeedSource, fallback: WorldNewsCategory): WorldNewsArticle[] {
  const articles: WorldNewsArticle[] = [];
  const items = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];

  for (const item of items) {
    const title = stripHtml(tag(item, 'title') ?? '');
    const link = stripHtml(tag(item, 'link') ?? '') || attr(/<link\b[^>]*>/i.exec(item)?.[0] ?? '', 'href') || '';
    if (!title || !/^https?:\/\//i.test(link)) continue;

    const rawDate = tag(item, 'pubDate') ?? tag(item, 'dc:date') ?? '';
    const parsed = Date.parse(stripHtml(rawDate));
    const publishedAt = Number.isFinite(parsed) ? Math.min(parsed, Date.now()) : Date.now();

    let summary = stripHtml(tag(item, 'description') ?? '');
    // Several Pakistani feeds repeat the headline as the description.
    if (summary === title || summary.length < 20) summary = '';

    articles.push({
      id: idFor(source.id, link),
      headline: title,
      summary: summary ? truncate(summary, 260) : null,
      url: link,
      sourceId: source.id,
      source: source.name,
      imageUrl: pickImage(item),
      publishedAt,
      category: categoryOf(allTags(item, 'category'), fallback),
    });
  }
  return articles;
}

// ---------------------------------------------------------------------------
// CNN
// ---------------------------------------------------------------------------

interface PageMeta {
  image: string | null;
  description: string | null;
  publishedAt: number | null;
}

/**
 * Read a page only until its <head> closes. CNN article pages run to ~5 MB;
 * the meta tags we want are in the first few dozen KB.
 */
async function readHeadMeta(url: string): Promise<PageMeta> {
  const res = await httpGet(url, { provider: 'CNN', timeoutMs: 8_000, retries: 0, headers: { 'user-agent': BROWSER_UA } });
  let html = '';
  const reader = res.body?.getReader();
  if (reader) {
    const decoder = new TextDecoder();
    try {
      while (html.length < 400_000) {
        const { done, value } = await reader.read();
        if (done) break;
        html += decoder.decode(value, { stream: true });
        if (html.includes('</head>')) break;
      }
    } finally {
      reader.cancel().catch(() => undefined);
    }
  }

  const meta = (key: string): string | null => {
    const re = new RegExp(`<meta\\b[^>]*(?:property|name)=["']${key}["'][^>]*>`, 'i');
    const m = re.exec(html);
    return m ? attr(m[0], 'content') : null;
  };
  const published = Date.parse(meta('article:published_time') ?? '');
  return {
    image: meta('og:image'),
    description: meta('og:description') ?? meta('description'),
    publishedAt: Number.isFinite(published) ? published : null,
  };
}

async function loadCnn(source: FeedSource): Promise<WorldNewsArticle[]> {
  const html = await httpGetText('https://lite.cnn.com/', {
    provider: 'CNN', timeoutMs: 10_000, retries: 1, headers: { 'user-agent': BROWSER_UA },
  });

  const seen = new Set<string>();
  const stories: Array<{ path: string; title: string }> = [];
  for (const m of html.matchAll(/<a\s+href="(\/\d{4}\/\d{2}\/\d{2}\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const path = m[1]!;
    const title = stripHtml(m[2]!);
    if (!title || seen.has(path)) continue;
    seen.add(path);
    stories.push({ path, title });
    if (stories.length >= CNN_STORIES) break;
  }

  const results = await Promise.allSettled(
    stories.map(async ({ path, title }): Promise<WorldNewsArticle> => {
      const url = `https://www.cnn.com${path}`;
      // Each story's meta is stable once published; cache it for a day.
      const { value: meta } = await cached(`worldnews:cnnmeta:${path}`, 24 * 60 * 60_000, () => readHeadMeta(url));
      const [, y, mo, d] = /^\/(\d{4})\/(\d{2})\/(\d{2})\//.exec(path) ?? [];
      const fromPath = y ? Date.UTC(Number(y), Number(mo) - 1, Number(d), 12) : Date.now();
      const section = path.split('/')[4] ?? '';
      return {
        id: idFor(source.id, url),
        headline: title,
        summary: meta.description ? truncate(meta.description, 260) : null,
        url,
        sourceId: source.id,
        source: source.name,
        imageUrl: meta.image,
        publishedAt: Math.min(meta.publishedAt ?? fromPath, Date.now()),
        category: categoryOf([section === 'business' ? 'business' : 'world'], 'world'),
      };
    }),
  );

  return results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
}

// ---------------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------------

export async function loadSource(source: FeedSource): Promise<WorldNewsArticle[]> {
  if (source.kind === 'cnn-lite') return loadCnn(source);

  const results = await Promise.allSettled(
    source.feeds.map(async (feed) => {
      const xml = await httpGetText(feed.url, {
        provider: source.name,
        timeoutMs: 10_000,
        retries: 1,
        headers: { 'user-agent': BROWSER_UA, accept: 'application/rss+xml, application/xml, text/xml, */*' },
      });
      return parseRss(xml, source, feed.category);
    }),
  );

  const ok = results.filter((r): r is PromiseFulfilledResult<WorldNewsArticle[]> => r.status === 'fulfilled');
  if (ok.length === 0) {
    const first = results[0];
    throw first && first.status === 'rejected' ? first.reason : new Error(`${source.name} feed failed`);
  }

  // A story can sit in more than one of an outlet's feeds; keep the first.
  const byUrl = new Map<string, WorldNewsArticle>();
  for (const r of ok) for (const a of r.value) if (!byUrl.has(a.url)) byUrl.set(a.url, a);
  return [...byUrl.values()].sort((a, b) => b.publishedAt - a.publishedAt).slice(0, PER_SOURCE);
}
