'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import { RunningUnitsChart } from '@/components/RunningUnitsChart';
import {
  DISPLAY_SCALE_KEY,
  filterSeries,
  formatBoardDate,
  formatNet,
  formatOdds,
  formatPct,
  formatRecord,
  formatStake,
  formatSynced,
  rangeChange,
  scaleCaption,
  toneClass,
} from '@/lib/scoreboardFormat';
import type { ChartRange, DisplayScale, PublicBet, PublicScoreboard, PublicStatus } from '@/lib/scoreboardTypes';
import { cn } from '@/lib/utils';

const RANGES: ChartRange[] = ['ALL', 'YTD', '30D', '7D'];
const GRADED_PAGE_SIZE = 25;
const SCALES: Array<{ id: DisplayScale; label: string }> = [
  { id: 'units', label: 'Units' },
  { id: '10', label: '$10/u' },
  { id: '100', label: '$100/u' },
  { id: '1000', label: '$1,000/u' },
];
const FILTERS: Array<{ id: 'all' | 'win' | 'loss' | 'push' | 'void'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'win', label: 'Wins' },
  { id: 'loss', label: 'Losses' },
  { id: 'push', label: 'Pushes' },
  { id: 'void', label: 'Voids' },
];

const RESULT: Record<
  Exclude<PublicStatus, 'pending'>,
  { row: string; rail: string; badge: string; label: string }
> = {
  win: {
    row: 'bg-emerald-400/[0.07] hover:bg-emerald-400/[0.13]',
    rail: 'border-l-emerald-300',
    badge: 'bg-emerald-300 text-[#042217]',
    label: 'Win',
  },
  loss: {
    row: 'bg-rose-500/[0.09] hover:bg-rose-500/[0.15]',
    rail: 'border-l-rose-400',
    badge: 'bg-rose-400 text-[#3f0610]',
    label: 'Loss',
  },
  push: {
    row: 'bg-sky-400/[0.08] hover:bg-sky-400/[0.14]',
    rail: 'border-l-sky-300',
    badge: 'bg-sky-200 text-[#042433]',
    label: 'Push',
  },
  void: {
    row: 'bg-white/[0.03] hover:bg-white/[0.06]',
    rail: 'border-l-white/25',
    badge: 'bg-white/15 text-stone-200',
    label: 'Void',
  },
};

const FILTER_ACTIVE: Record<(typeof FILTERS)[number]['id'], string> = {
  all: 'bg-white text-black',
  win: 'bg-emerald-300 text-[#042217]',
  loss: 'bg-rose-400 text-[#3f0610]',
  push: 'bg-sky-200 text-[#042433]',
  void: 'bg-white/20 text-white',
};

const scaleListeners = new Set<() => void>();
let storedScale: DisplayScale | null = null;

function normalizeScale(raw: string | null): DisplayScale {
  if (raw === '10' || raw === '100' || raw === '1000') return raw;
  if (raw === 'fun') return '1000';
  return 'units';
}

function readStoredScale(): DisplayScale {
  if (storedScale) return storedScale;
  try {
    storedScale = normalizeScale(localStorage.getItem(DISPLAY_SCALE_KEY));
  } catch {
    storedScale = 'units';
  }
  return storedScale;
}

function writeStoredScale(next: DisplayScale) {
  storedScale = next;
  try {
    localStorage.setItem(DISPLAY_SCALE_KEY, next);
  } catch {
    // Private mode can block storage. The toggle still works for this view.
  }
  for (const listener of scaleListeners) listener();
}

function useDisplayScale(): readonly [DisplayScale, (next: DisplayScale) => void] {
  const scale = useSyncExternalStore<DisplayScale>(
    (listener) => {
      scaleListeners.add(listener);
      return () => scaleListeners.delete(listener);
    },
    readStoredScale,
    () => 'units'
  );
  return [scale, writeStoredScale];
}

export function Scoreboard({ initial }: { initial: PublicScoreboard }) {
  const [data, setData] = useState(initial);
  const [scale, chooseScale] = useDisplayScale();
  const [range, setRange] = useState<ChartRange>('ALL');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<(typeof FILTERS)[number]['id']>('all');
  const [page, setPage] = useState(1);

  useEffect(() => {
    let cancelled = false;
    async function pull() {
      try {
        const response = await fetch('/api/scoreboard', { cache: 'no-store' });
        if (!response.ok) return;
        const next = (await response.json()) as PublicScoreboard;
        if (!cancelled) setData(next);
      } catch {
        // Keep the last good board.
      }
    }
    const timer = window.setInterval(() => void pull(), 20000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void pull();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const series = useMemo(
    () => filterSeries(data.series, range, data.asOf),
    [data.series, data.asOf, range]
  );
  const delta = rangeChange(series);
  const needle = query.trim().toLowerCase();
  const history = useMemo(() => {
    return data.graded.filter((bet) => {
      if (status !== 'all' && bet.status !== status) return false;
      if (!needle) return true;
      const haystack = [bet.description, bet.sport, bet.betType, bet.odds].filter(Boolean).join(' ').toLowerCase();
      return haystack.includes(needle);
    });
  }, [data.graded, needle, status]);
  const pageCount = Math.max(1, Math.ceil(history.length / GRADED_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageStart = history.length === 0 ? 0 : (currentPage - 1) * GRADED_PAGE_SIZE;
  const visibleHistory = history.slice(pageStart, pageStart + GRADED_PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [needle, status]);

  const stats = data.stats;

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-20 pt-3 sm:px-6">
      <header className="sticky top-0 z-20 -mx-4 mb-6 border-b border-white/10 bg-[#06070b] px-4 py-3 sm:-mx-6 sm:px-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <Image
              src="/brand/mark.png"
              alt=""
              width={640}
              height={640}
              priority
              unoptimized
              draggable={false}
              className="h-auto w-28 max-w-none shrink-0 object-contain sm:w-36"
              style={{ objectFit: 'contain', overflow: 'visible', height: 'auto' }}
            />
            <div className="min-w-0 leading-none">
              <p className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.28em] text-[#c4b5fd] sm:text-[10px] sm:tracking-[0.34em]">
                <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden>
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#05f7e1] opacity-70 motion-reduce:animate-none" />
                  <span className="relative h-1.5 w-1.5 rounded-full bg-[#05f7e1]" />
                </span>
                Benjamin
              </p>
              <h1 className="mt-1 truncate text-[1.35rem] font-black italic tracking-[-0.045em] text-white sm:text-[1.7rem]">
                Bettin<span className="text-[#05f7e1]">&apos;</span>
              </h1>
            </div>
          </div>
          <div
            role="group"
            aria-label="Display scale"
            className="grid grid-cols-4 rounded-full border border-white/10 bg-black/50 p-0.5 text-[10px] font-semibold sm:flex sm:text-[11px]"
          >
            {SCALES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={scale === item.id}
                onClick={() => chooseScale(item.id)}
                className={cn(
                  'rounded-full px-1.5 py-1.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#05f7e1]/70 sm:px-3',
                  scale === item.id ? 'bg-white text-black' : 'text-stone-400 hover:text-stone-100'
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {!data.ready ? (
        <p className="py-24 text-center text-sm text-stone-400">Scoreboard is temporarily unavailable.</p>
      ) : (
        <>
          <section className="mb-6">
            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-[#a89bc4]">
              {scaleCaption(scale)}
            </p>
            <p className={cn('mt-1 text-5xl font-semibold tabular-nums tracking-tight sm:text-6xl', toneClass(stats.netUnits))}>
              {formatNet(stats.netUnits, scale)}
            </p>
            {scale !== 'units' && (
              <p className="mt-1 text-sm tabular-nums text-stone-400">{formatNet(stats.netUnits, 'units')}</p>
            )}
            <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-4">
              <Stat label="Record" value={formatRecord(stats.wins, stats.losses, stats.pushes)} hint="W-L-P" />
              <Stat label="Win %" value={formatPct(stats.winPct)} />
              <Stat label="ROI" value={formatPct(stats.roiPct, true)} tone={stats.roiPct} />
              <Stat label="Wagered" value={formatStake(stats.wageredUnits, scale)} />
            </dl>
            <p className="mt-3 text-xs text-stone-500">
              Last synced {formatSynced(data.lastSyncedAt)}
              {stats.voids > 0 ? `. ${stats.voids} void${stats.voids === 1 ? '' : 's'}` : ''}
            </p>
          </section>

          <section className="mb-8 rounded-2xl border border-white/10 bg-white/[0.03] p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] sm:p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-stone-100">Running</h2>
              <div className="flex items-center gap-2">
                {delta != null && (
                  <span className={cn('text-xs font-semibold tabular-nums', toneClass(delta))}>
                    {formatNet(delta, scale)}
                  </span>
                )}
                <div className="flex rounded-lg border border-white/10 bg-black/30 p-0.5 text-[11px] font-semibold">
                  {RANGES.map((item) => (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={range === item}
                      onClick={() => setRange(item)}
                      className={cn(
                        'rounded-md px-2 py-1 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#05f7e1]/70',
                        range === item ? 'bg-white text-black' : 'text-stone-400 hover:text-stone-200'
                      )}
                    >
                      {item === 'ALL' ? 'All' : item}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <RunningUnitsChart
              key={`${range}:${series[0]?.date ?? ''}:${series[series.length - 1]?.date ?? ''}:${series.length}`}
              points={series}
              scale={scale}
              asOf={data.asOf}
            />
          </section>

          {data.pending.length > 0 && (
            <section className="mb-8">
              <div className="mb-2.5 flex items-center gap-2">
                <h2 className="text-sm font-semibold tracking-tight text-amber-100">Live</h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-300 px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.14em] text-[#2a1b04]">
                  <span className="relative flex h-1.5 w-1.5" aria-hidden>
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#2a1b04] opacity-60 motion-reduce:animate-none" />
                    <span className="relative h-1.5 w-1.5 rounded-full bg-[#2a1b04]" />
                  </span>
                  {data.pending.length} open
                </span>
              </div>
              <ul className="space-y-2">
                {data.pending.map((bet) => (
                  <li
                    key={bet.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-amber-300/45 bg-amber-300/[0.09] px-3 py-3 shadow-[inset_3px_0_0_0_#fbbf24] sm:px-4"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-amber-50">{bet.description}</p>
                      <p className="mt-0.5 truncate text-xs text-amber-100/70">
                        {[metaLine(bet), formatOdds(bet.odds), formatBoardDate(bet.date, data.asOf)]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold tabular-nums text-white">
                        {formatStake(bet.wagerUnits, scale)}
                      </p>
                      <p className="text-[11px] font-medium tabular-nums text-amber-200">
                        to win {formatStake(bet.potentialUnits ?? 0, scale)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-stone-100">
                  Graded
                  <span className="ml-2 text-xs font-medium text-stone-500">{history.length}</span>
                </h2>
                <p className="mt-0.5 text-[11px] text-stone-500">Settled tickets, colored by result</p>
              </div>
              <div className="relative w-full sm:max-w-xs">
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search picks"
                  aria-label="Search picks"
                  className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-stone-100 outline-none transition placeholder:text-stone-600 focus:border-[#05f7e1]/50 focus:ring-2 focus:ring-[#05f7e1]/20"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-1.5 text-xs text-stone-500 hover:text-stone-200"
                    aria-label="Clear search"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={status === item.id}
                  onClick={() => setStatus(item.id)}
                  className={cn(
                    'rounded-full px-2.5 py-1 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#05f7e1]/70',
                    status === item.id ? FILTER_ACTIVE[item.id] : 'bg-white/5 text-stone-400 hover:text-stone-100'
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {history.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-white/10 py-10 text-center text-sm text-stone-500">
                No picks match.
              </p>
            ) : (
              <>
                <ul className="space-y-2 md:hidden">
                  {visibleHistory.map((bet) => {
                    const tone = resultTone(bet.status);
                    return (
                      <li
                        key={bet.id}
                        className={cn(
                          'rounded-xl border border-white/10 border-l-[3px] px-3 py-3 transition-colors',
                          tone.row,
                          tone.rail
                        )}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] text-stone-500">{formatBoardDate(bet.date, data.asOf)}</p>
                            <p className="truncate text-sm font-medium text-stone-50">{bet.description}</p>
                            <p className="mt-0.5 text-xs text-stone-400">
                              {[metaLine(bet), formatOdds(bet.odds), formatStake(bet.wagerUnits, scale)]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <ResultBadge status={bet.status} />
                            <p className={cn('mt-1 text-sm font-semibold tabular-nums', toneClass(bet.netUnits))}>
                              {formatNet(bet.netUnits, scale)}
                            </p>
                            {scale !== 'units' && (
                              <p className="text-[11px] tabular-nums text-stone-500">
                                {formatNet(bet.netUnits, 'units')}
                              </p>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <div className="hidden overflow-hidden rounded-2xl border border-white/10 md:block">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-white/[0.04] text-[10px] uppercase tracking-[0.14em] text-stone-500">
                      <tr>
                        <th className="px-3 py-2.5 font-medium">Date</th>
                        <th className="px-3 py-2.5 font-medium">Pick</th>
                        <th className="px-3 py-2.5 font-medium">Odds</th>
                        <th className="px-3 py-2.5 text-right font-medium">Wager</th>
                        <th className="px-3 py-2.5 text-right font-medium">Net</th>
                        {scale !== 'units' && <th className="px-3 py-2.5 text-right font-medium">Units</th>}
                        <th className="px-3 py-2.5 text-right font-medium">Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleHistory.map((bet) => {
                        const tone = resultTone(bet.status);
                        return (
                          <tr key={bet.id} className={cn('border-t border-white/[0.04] transition-colors', tone.row)}>
                            <td className={cn('whitespace-nowrap border-l-[3px] px-3 py-2.5 text-stone-400', tone.rail)}>
                              {formatBoardDate(bet.date, data.asOf)}
                            </td>
                            <td className="max-w-[18rem] px-3 py-2.5">
                              <p className="truncate font-medium text-stone-50">{bet.description}</p>
                              {(bet.sport || bet.betType) && (
                                <p className="truncate text-xs text-stone-500">{metaLine(bet)}</p>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-stone-300">
                              {formatOdds(bet.odds)}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-stone-200">
                              {formatStake(bet.wagerUnits, scale)}
                            </td>
                            <td className={cn('whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums', toneClass(bet.netUnits))}>
                              {formatNet(bet.netUnits, scale)}
                            </td>
                            {scale !== 'units' && (
                              <td className={cn('whitespace-nowrap px-3 py-2.5 text-right tabular-nums', toneClass(bet.netUnits))}>
                                {formatNet(bet.netUnits, 'units')}
                              </td>
                            )}
                            <td className="px-3 py-2.5 text-right">
                              <ResultBadge status={bet.status} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-[11px] tabular-nums text-stone-500">
                    Showing {pageStart + 1}-{pageStart + visibleHistory.length} of {history.length}
                    <span className="mx-2 text-stone-700">·</span>
                    Page {currentPage} of {pageCount}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPage(currentPage - 1)}
                      disabled={currentPage <= 1}
                      className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[11px] font-semibold text-stone-200 transition hover:border-[#05f7e1]/40 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#05f7e1]/70 disabled:pointer-events-none disabled:opacity-35"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      onClick={() => setPage(currentPage + 1)}
                      disabled={currentPage >= pageCount}
                      className="rounded-full border border-[#9b4dff]/40 bg-[#9b4dff]/15 px-3 py-1.5 text-[11px] font-semibold text-[#e9ddff] transition hover:border-[#05f7e1]/50 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#05f7e1]/70 disabled:pointer-events-none disabled:opacity-35"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </>
      )}
    </main>
  );
}

function resultTone(status: PublicStatus) {
  if (status === 'pending') return RESULT.void;
  return RESULT[status];
}

function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: number | null;
}) {
  return (
    <div className="bg-[#0c0e16] px-3 py-3">
      <dt className="text-[10px] font-medium uppercase tracking-[0.16em] text-stone-500">
        {label}
        {hint ? <span className="ml-1 tracking-normal text-stone-600">{hint}</span> : null}
      </dt>
      <dd className={cn('mt-1 text-sm font-semibold tabular-nums', tone == null ? 'text-stone-100' : toneClass(tone))}>
        {value}
      </dd>
    </div>
  );
}

function ResultBadge({ status }: { status: PublicStatus }) {
  const tone = resultTone(status);
  return (
    <span className={cn('inline-flex rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wide', tone.badge)}>
      {tone.label}
    </span>
  );
}

function metaLine(bet: PublicBet): string {
  return [bet.sport, bet.betType].filter(Boolean).join(' · ');
}
