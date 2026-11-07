import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Briefcase,
  ExternalLink,
  FileText,
  Flame,
  Globe,
  Info,
  MapPin,
  Newspaper,
  RefreshCw,
  Search,
  Trophy,
  X,
} from 'lucide-react';
import type { WorldNewsArticle, WorldNewsCategory } from '@aminfinance/shared';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { usePortfolio } from '@/features/portfolio/usePortfolio';
import { useGetNewsQuery, useGetWorldNewsQuery } from '@/services/endpoints';
import { formatAge, formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

type Tab = 'world' | 'holdings';

export function News() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'holdings' ? 'holdings' : 'world';
  const setTab = (next: Tab) => {
    const p = new URLSearchParams(params);
    if (next === 'world') p.delete('tab');
    else p.set('tab', next);
    setParams(p, { replace: true });
  };

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-text">News</h1>
          <p className="mt-1 text-sm text-text-muted">
            {tab === 'world'
              ? 'Live headlines from BBC, CNN, Geo, ARY, Dawn and more.'
              : 'Corporate disclosures filed with PSX for the stocks you hold.'}
          </p>
        </div>
        <div className="inline-flex rounded-full border border-border bg-surface-sunken p-1" role="tablist">
          <TabButton active={tab === 'world'} onClick={() => setTab('world')} icon={Globe}>
            Top stories
          </TabButton>
          <TabButton active={tab === 'holdings'} onClick={() => setTab('holdings')} icon={FileText}>
            My holdings
          </TabButton>
        </div>
      </div>

      {tab === 'world' ? <WorldNews /> : <HoldingsFilings />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// World news
// ---------------------------------------------------------------------------

const CATEGORIES: Array<{ id: WorldNewsCategory | 'all'; label: string; icon: typeof Globe }> = [
  { id: 'all', label: 'All', icon: Newspaper },
  { id: 'world', label: 'World', icon: Globe },
  { id: 'pakistan', label: 'Pakistan', icon: MapPin },
  { id: 'business', label: 'Business', icon: Briefcase },
  { id: 'sports', label: 'Sports', icon: Trophy },
];

/** Running stories, matched on headline + summary. Only those with hits show. */
const TOPICS: Array<{ id: string; label: string; pattern: RegExp }> = [
  { id: 'trump', label: 'Trump', pattern: /\btrump/i },
  { id: 'iran', label: 'Iran–US', pattern: /\b(iran|tehran|khamenei|hormuz)/i },
  { id: 'russia', label: 'Russia–Ukraine', pattern: /\b(russia|ukrain|putin|zelensky|kremlin|kyiv|moscow)/i },
  { id: 'mideast', label: 'Israel & Gaza', pattern: /\b(israel|gaza|hamas|netanyahu|hezbollah|lebanon|west bank)/i },
  { id: 'china', label: 'China', pattern: /\b(china|chinese|beijing|xi jinping|taiwan)/i },
  { id: 'india', label: 'India', pattern: /\b(india|indian|modi|new delhi|kashmir)/i },
  { id: 'economy', label: 'IMF & economy', pattern: /\b(imf|inflation|budget|rupee|economy|interest rate|sbp|tax)/i },
  { id: 'oil', label: 'Oil & energy', pattern: /\b(oil|opec|crude|petrol|fuel|lng|gas price|energy)/i },
  { id: 'elections', label: 'Elections', pattern: /\b(election|midterm|vote|polls?\b|ballot)/i },
];

/** Outlet colours for the source badge — a recognition aid, not branding. */
const SOURCE_TONE: Record<string, string> = {
  bbc: '#bb1919',
  cnn: '#cc0000',
  guardian: '#052962',
  sky: '#c8102e',
  nyt: '#333333',
  ary: '#d71920',
  geo: '#e08a00',
  dawn: '#1d4f91',
  tribune: '#b3261e',
  brecorder: '#0b6aa8',
};

const PAGE = 24;

function WorldNews() {
  const { data, isLoading, isFetching, isError, refetch } = useGetWorldNewsQuery(undefined, {
    pollingInterval: 10 * 60_000,
    refetchOnMountOrArgChange: 300,
  });

  const [category, setCategory] = useState<WorldNewsCategory | 'all'>('all');
  const [topic, setTopic] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);

  // Any filter change starts the list from the top again.
  useEffect(() => setShown(PAGE), [category, topic, source, query]);

  const all = data?.articles ?? [];

  const topicCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of TOPICS) {
      counts.set(t.id, all.filter((a) => t.pattern.test(`${a.headline} ${a.summary ?? ''}`)).length);
    }
    return counts;
  }, [all]);

  const filtered = useMemo(() => {
    const topicPattern = topic ? TOPICS.find((t) => t.id === topic)?.pattern : null;
    const q = query.trim().toLowerCase();
    return all.filter((a) => {
      if (category !== 'all' && a.category !== category) return false;
      if (source && a.sourceId !== source) return false;
      const text = `${a.headline} ${a.summary ?? ''}`;
      if (topicPattern && !topicPattern.test(text)) return false;
      if (q && !text.toLowerCase().includes(q) && !a.source.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [all, category, topic, source, query]);

  // Lead with a hard-news story that has a picture; the hero slot needs one.
  const ordered = useMemo(() => spreadSources(filtered), [filtered]);
  const lead =
    ordered.find((a) => a.imageUrl && (category !== 'all' || a.category !== 'sports')) ??
    ordered.find((a) => a.imageUrl) ??
    ordered[0];
  const rest = ordered.filter((a) => a !== lead);
  const side = rest.slice(0, 4);
  const grid = rest.slice(4, 4 + shown);

  const failed = data?.sources.filter((s) => !s.ok) ?? [];

  return (
    <div className="min-w-0 space-y-5">
      {/* Category + search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <ChipRow>
          {CATEGORIES.map(({ id, label, icon: Icon }) => (
            <FilterChip key={id} active={category === id} onClick={() => setCategory(id)}>
              <Icon className="size-3.5" aria-hidden />
              {label}
            </FilterChip>
          ))}
        </ChipRow>
        <div className="flex items-center gap-2">
          <label className="relative flex-1 sm:w-64 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-text-subtle" aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search headlines…"
              className="h-8 w-full rounded-full border border-border bg-surface-sunken pl-8 pr-8 text-xs text-text placeholder:text-text-subtle focus:border-accent focus:outline-none"
            />
            {query ? (
              <button
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-text-subtle hover:text-text"
                aria-label="Clear search"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </label>
          <button
            onClick={() => refetch()}
            disabled={isFetching}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3 text-xs text-text-muted transition-colors hover:text-text disabled:opacity-60"
            title={data ? `Updated ${formatAge((Date.now() - data.fetchedAt) / 1000)}` : 'Refresh'}
          >
            <RefreshCw className={cn('size-3.5', isFetching && 'animate-spin')} aria-hidden />
            <span className="hidden sm:inline">
              {data ? formatAge((Date.now() - data.fetchedAt) / 1000) : 'Refresh'}
            </span>
          </button>
        </div>
      </div>

      {/* Trending topics */}
      {all.length > 0 ? (
        <ChipRow>
          <span className="mr-1 inline-flex shrink-0 items-center gap-1 text-xs font-medium text-text-subtle">
            <Flame className="size-3.5 text-[var(--viz-2)]" aria-hidden />
            Trending
          </span>
          {TOPICS.filter((t) => (topicCounts.get(t.id) ?? 0) > 0).map((t) => (
            <FilterChip key={t.id} active={topic === t.id} onClick={() => setTopic(topic === t.id ? null : t.id)}>
              {t.label}
              <span className="text-[10px] opacity-70 nums">{topicCounts.get(t.id)}</span>
            </FilterChip>
          ))}
        </ChipRow>
      ) : null}

      {/* Sources */}
      {data ? (
        <ChipRow>
          <FilterChip active={source === null} onClick={() => setSource(null)}>
            All sources
          </FilterChip>
          {data.sources
            .filter((s) => s.ok && s.count > 0)
            .map((s) => (
              <FilterChip key={s.id} active={source === s.id} onClick={() => setSource(source === s.id ? null : s.id)}>
                <SourceDot id={s.id} />
                {s.name}
              </FilterChip>
            ))}
        </ChipRow>
      ) : null}

      {isLoading ? (
        <WorldSkeleton />
      ) : isError && all.length === 0 ? (
        <Card>
          <CardBody className="flex flex-col items-center gap-3 py-14 text-center text-sm text-text-muted">
            Couldn&apos;t load headlines right now.
            <button onClick={() => refetch()} className="rounded-full border border-border px-3 py-1 text-xs hover:text-text">
              Try again
            </button>
          </CardBody>
        </Card>
      ) : !lead ? (
        <Card>
          <CardBody className="py-14 text-center text-sm text-text-muted">No stories match these filters.</CardBody>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-5">
            <LeadStory article={lead} className="lg:col-span-3" />
            {side.length > 0 ? (
              <Card className="overflow-hidden lg:col-span-2">
                <ul className="divide-y divide-border">
                  {side.map((a) => (
                    <li key={a.id}>
                      <CompactStory article={a} />
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
          </div>

          {grid.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {grid.map((a) => (
                <StoryCard key={a.id} article={a} />
              ))}
            </div>
          ) : null}

          {rest.length > 4 + shown ? (
            <div className="flex justify-center">
              <button
                onClick={() => setShown((n) => n + PAGE)}
                className="rounded-full border border-border px-4 py-1.5 text-xs font-medium text-text-muted transition-colors hover:border-accent hover:text-accent"
              >
                Show more ({rest.length - 4 - shown})
              </button>
            </div>
          ) : null}
        </>
      )}

      <p className="flex items-start gap-2 text-xs text-text-subtle">
        <Info className="mt-0.5 size-3.5 shrink-0" />
        <span>
          Headlines and images come from each outlet&apos;s public feed and open on their site. Refreshed every 10 minutes.
          {failed.length > 0 ? ` Unavailable right now: ${failed.map((s) => s.name).join(', ')}.` : ''}
        </span>
      </p>
    </div>
  );
}

/**
 * Newest first, but never the same outlet twice in a row when another one has
 * a story nearly as fresh. A wire-heavy outlet that posts every few minutes
 * would otherwise fill the whole top of the page.
 */
function spreadSources(articles: WorldNewsArticle[]): WorldNewsArticle[] {
  const pool = [...articles];
  const out: WorldNewsArticle[] = [];
  while (pool.length > 0) {
    const last = out[out.length - 1]?.sourceId;
    const index = pool.findIndex((a, i) => i < 8 && a.sourceId !== last);
    out.push(pool.splice(index >= 0 ? index : 0, 1)[0]!);
  }
  return out;
}

function age(article: WorldNewsArticle): string {
  return formatAge(Math.max(0, (Date.now() - article.publishedAt) / 1000));
}

function LeadStory({ article, className }: { article: WorldNewsArticle; className?: string }) {
  return (
    <a
      href={article.url}
      target="_blank"
      rel="noreferrer noopener"
      className={cn(
        'group/lead relative block min-h-[280px] overflow-hidden rounded-card border border-border bg-surface sm:min-h-[360px]',
        className,
      )}
    >
      <NewsImage article={article} className="absolute inset-0 size-full transition-transform duration-500 group-hover/lead:scale-[1.03]" eager />
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6">
        <StoryMeta article={article} light />
        <h2 className="mt-2 text-lg font-semibold leading-snug text-white group-hover/lead:underline sm:text-2xl">
          {article.headline}
        </h2>
        {article.summary ? (
          <p className="mt-2 line-clamp-2 max-w-2xl text-sm text-white/80">{article.summary}</p>
        ) : null}
      </div>
    </a>
  );
}

function CompactStory({ article }: { article: WorldNewsArticle }) {
  return (
    <a
      href={article.url}
      target="_blank"
      rel="noreferrer noopener"
      className="group/item flex gap-3 p-3.5 transition-colors hover:bg-surface-raised/60"
    >
      <NewsImage article={article} className="h-[72px] w-24 shrink-0 rounded-lg sm:w-28" />
      <div className="min-w-0 flex-1">
        <StoryMeta article={article} />
        <p className="mt-1 line-clamp-3 text-sm font-medium leading-snug text-text group-hover/item:underline">
          {article.headline}
        </p>
      </div>
    </a>
  );
}

function StoryCard({ article }: { article: WorldNewsArticle }) {
  return (
    <a
      href={article.url}
      target="_blank"
      rel="noreferrer noopener"
      className="group/story flex flex-col overflow-hidden rounded-card border border-border bg-surface transition-colors hover:border-border-strong"
    >
      <div className="relative aspect-[16/9] overflow-hidden">
        <NewsImage article={article} className="size-full transition-transform duration-500 group-hover/story:scale-[1.04]" />
      </div>
      <div className="flex flex-1 flex-col p-4">
        <StoryMeta article={article} />
        <h3 className="mt-2 line-clamp-3 text-sm font-semibold leading-snug text-text group-hover/story:underline">
          {article.headline}
        </h3>
        {article.summary ? (
          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-text-muted">{article.summary}</p>
        ) : null}
        <span className="mt-auto inline-flex items-center gap-1 pt-3 text-[11px] text-text-subtle">
          Read on {article.source}
          <ExternalLink className="size-3" aria-hidden />
        </span>
      </div>
    </a>
  );
}

function StoryMeta({ article, light = false }: { article: WorldNewsArticle; light?: boolean }) {
  return (
    <div className={cn('flex items-center gap-2 text-[11px]', light ? 'text-white/75' : 'text-text-subtle')}>
      <span
        className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white"
        style={{ background: SOURCE_TONE[article.sourceId] ?? 'var(--accent)' }}
      >
        {article.source}
      </span>
      <span className="truncate capitalize">{article.category}</span>
      <span aria-hidden>·</span>
      <span className="shrink-0">{age(article)}</span>
    </div>
  );
}

/** Outlet image, or a tinted placeholder when there is none or it fails. */
function NewsImage({ article, className, eager = false }: { article: WorldNewsArticle; className?: string; eager?: boolean }) {
  const [failed, setFailed] = useState(false);
  const tone = SOURCE_TONE[article.sourceId] ?? 'var(--accent)';

  if (!article.imageUrl || failed) {
    return (
      <div
        className={cn('flex items-center justify-center', className)}
        style={{ background: `linear-gradient(135deg, ${tone}, color-mix(in oklab, ${tone} 35%, #0b1020))` }}
        aria-hidden
      >
        <span className="px-2 text-center text-xs font-bold uppercase tracking-widest text-white/80">{article.source}</span>
      </div>
    );
  }

  return (
    <img
      src={article.imageUrl}
      alt=""
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={cn('bg-surface-sunken object-cover', className)}
    />
  );
}

function SourceDot({ id }: { id: string }) {
  return <span className="size-2 shrink-0 rounded-full" style={{ background: SOURCE_TONE[id] ?? 'var(--accent)' }} aria-hidden />;
}

function WorldSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="h-[280px] animate-pulse rounded-card bg-surface-raised sm:h-[360px] lg:col-span-3" />
        <div className="space-y-3 lg:col-span-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[82px] animate-pulse rounded-card bg-surface-raised" />
          ))}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-64 animate-pulse rounded-card bg-surface-raised" />
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// PSX filings for holdings
// ---------------------------------------------------------------------------

const SENTIMENT_LABEL: Record<string, { label: string; className: string }> = {
  bullish: { label: 'Bullish', className: 'text-positive border-positive/30 bg-positive/10' },
  'somewhat-bullish': { label: 'Positive', className: 'text-positive border-positive/30 bg-positive/10' },
  neutral: { label: 'Neutral', className: 'text-text-muted border-border bg-surface-sunken' },
  'somewhat-bearish': { label: 'Negative', className: 'text-negative border-negative/30 bg-negative/10' },
  bearish: { label: 'Bearish', className: 'text-negative border-negative/30 bg-negative/10' },
};

function HoldingsFilings() {
  const { holdings, isEmpty } = usePortfolio();
  const [filter, setFilter] = useState<string | null>(null);

  const stockSymbols = useMemo(
    () => holdings.filter((h) => h.assetClass === 'stock').map((h) => h.symbol),
    [holdings],
  );

  const { data, isLoading } = useGetNewsQuery(stockSymbols, { skip: stockSymbols.length === 0 });

  const articles = useMemo(() => {
    const all = data?.articles ?? [];
    return filter ? all.filter((a) => a.symbols.includes(filter)) : all;
  }, [data, filter]);

  if (isEmpty) {
    return (
      <Card>
        <CardBody className="py-16 text-center text-sm text-text-muted">
          Add holdings to see their announcements.
        </CardBody>
      </Card>
    );
  }

  if (stockSymbols.length === 0) {
    return (
      <Card>
        <CardBody className="flex items-start gap-2 py-8 text-sm text-text-muted">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>You hold only crypto. PSX filings cover listed equities only.</span>
        </CardBody>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <ChipRow>
        <FilterChip active={filter === null} onClick={() => setFilter(null)}>
          All
        </FilterChip>
        {stockSymbols.map((symbol) => (
          <FilterChip key={symbol} active={filter === symbol} onClick={() => setFilter(symbol)}>
            {symbol}
          </FilterChip>
        ))}
      </ChipRow>

      <Card>
        <CardHeader title="PSX announcements" description={isLoading ? 'Loading…' : `${articles.length} filings`} />
        <CardBody className="p-0">
          {isLoading ? (
            <div className="space-y-3 p-5">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded bg-surface-raised" />
              ))}
            </div>
          ) : articles.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-text-muted">
              No recent filings for your holdings. PSX only lists announcements when a company files one.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {articles.map((article) => {
                const sentiment = article.sentiment ? SENTIMENT_LABEL[article.sentiment] : null;
                return (
                  <li key={article.id} className="px-5 py-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-text">{article.headline}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          {article.symbols.map((s) => (
                            <Link
                              key={s}
                              to={`/asset/${encodeURIComponent(s)}`}
                              className="text-xs font-medium text-accent hover:underline"
                            >
                              {s}
                            </Link>
                          ))}
                          <span className="text-xs text-text-subtle">{article.source}</span>
                          {sentiment ? (
                            <span
                              className={cn('rounded-full border px-1.5 py-0.5 text-[10px] font-medium', sentiment.className)}
                              title="Keyword heuristic over the headline — a scanning hint, not analysis."
                            >
                              {sentiment.label}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-xs text-text-subtle nums">{formatDate(article.publishedAt)}</span>
                        <a
                          href={article.url}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="rounded-md p-1 text-text-muted hover:bg-surface-raised hover:text-text"
                          aria-label="Open on PSX"
                        >
                          <ExternalLink className="size-3.5" />
                        </a>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------

/** One scrollable row on phones, wrapping on wider screens. */
function ChipRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
      {children}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon: Icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof Globe;
  children: React.ReactNode;
}) {
  return (
    <button
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors',
        active ? 'bg-accent text-accent-fg shadow-sm' : 'text-text-muted hover:text-text',
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {children}
    </button>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors',
        active
          ? 'border-accent bg-accent/10 text-accent'
          : 'border-border text-text-muted hover:text-text',
      )}
    >
      {children}
    </button>
  );
}
