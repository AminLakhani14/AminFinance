/**
 * Latest news on what you hold. The full feed lives on the News page; this is
 * the four most recent items, tagged with the holding and the sentiment.
 */
import { useMemo } from 'react';
import { ExternalLink, Newspaper } from 'lucide-react';
import type { Sentiment } from '@aminfinance/shared';
import { usePortfolio } from '@/features/portfolio/usePortfolio';
import { useGetNewsQuery } from '@/services/endpoints';
import { formatAge } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Panel, PanelEmpty, PanelSkeleton } from './Panel';

const SENTIMENT: Record<Sentiment, { label: string; tone: string }> = {
  bullish: { label: 'Bullish', tone: 'text-positive border-positive/30' },
  'somewhat-bullish': { label: 'Leaning bullish', tone: 'text-positive border-positive/30' },
  neutral: { label: 'Neutral', tone: 'text-text-muted border-border' },
  'somewhat-bearish': { label: 'Leaning bearish', tone: 'text-negative border-negative/30' },
  bearish: { label: 'Bearish', tone: 'text-negative border-negative/30' },
};

export function HeadlinesPanel({ className }: { className?: string }) {
  const { holdings } = usePortfolio();

  // Same argument the Needs-attention card sends, so both share one cached request.
  const symbols = useMemo(
    () => holdings.filter((h) => h.assetClass === 'stock').map((h) => h.symbol),
    [holdings],
  );
  const news = useGetNewsQuery(symbols, { skip: symbols.length === 0 });
  const articles = useMemo(
    () => [...(news.data?.articles ?? [])].sort((a, b) => b.publishedAt - a.publishedAt).slice(0, 4),
    [news.data],
  );

  return (
    <Panel icon={Newspaper} title="Headlines" subtitle="On the stocks you hold" to="/news" linkLabel="All news" accent="var(--viz-8)" className={className}>
      {symbols.length === 0 ? (
        <PanelEmpty icon={Newspaper} title="No stock holdings" body="News is matched to the PSX stocks you own." to="/news" cta="Read market news" />
      ) : news.isLoading ? (
        <PanelSkeleton rows={4} />
      ) : articles.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-xs text-text-muted">
          No recent headlines on your holdings.
        </p>
      ) : (
        <ul className="-mx-2 space-y-1">
          {articles.map((a) => {
            const s = a.sentiment ? SENTIMENT[a.sentiment] : null;
            return (
              <li key={a.id}>
                <a
                  href={a.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="group/news block rounded-xl px-2 py-2 transition-colors hover:bg-surface-raised/70"
                >
                  <div className="flex items-center gap-2 text-[10px] text-text-subtle">
                    {a.symbols.slice(0, 2).map((sym) => (
                      <span key={sym} className="rounded bg-surface-sunken px-1.5 py-0.5 font-semibold text-text-muted">
                        {sym}
                      </span>
                    ))}
                    <span className="truncate">{a.source}</span>
                    <span aria-hidden>·</span>
                    <span className="shrink-0">{formatAge((Date.now() - a.publishedAt) / 1000)}</span>
                    {s ? (
                      <span className={cn('ml-auto shrink-0 rounded-full border px-1.5 py-px', s.tone)}>{s.label}</span>
                    ) : null}
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-text group-hover/news:underline">
                    {a.headline}
                    <ExternalLink className="ml-1 inline size-3 text-text-subtle" aria-hidden />
                  </p>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
