'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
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
  toneClass,
} from '@/lib/scoreboardFormat';
import type { ChartRange, DisplayScale, PublicBet, PublicScoreboard, PublicStatus } from '@/lib/scoreboardTypes';
import { cn } from '@/lib/utils';

const RANGES: ChartRange[] = ['ALL', 'YTD', '30D', '7D'];
const FILTERS: Array<{ id: 'all' | PublicStatus; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'win', label: 'Wins' },
  { id: 'loss', label: 'Losses' },
  { id: 'push', label: 'Pushes' },
  { id: 'void', label: 'Voids' },
];

const BADGE: Record<PublicStatus, string> = {
  win: 'bg-emerald-400/15 text-emerald-300',
  loss: 'bg-rose-400/15 text-rose-300',
  push: 'bg-amber-200/15 text-amber-100',
  void: 'bg-white/10 text-stone-300',
  pending: 'bg-sky-400/15 text-sky-200',
};

const BADGE_LABEL: Record<PublicStatus, string> = {
  win: 'Win',
  loss: 'Loss',
  push: 'Push',
  void: 'Void',
  pending: 'Live',
};

const scaleListeners = new Set<() => void>();
let storedScale: DisplayScale | null = null;

function readStoredScale(): DisplayScale {
  if (storedScale) return storedScale;
  try {
    storedScale = localStorage.getItem(DISPLAY_SCALE_KEY) === 'fun' ? 'fun' : 'units';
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

  const stats = data.stats;

  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-4 sm:px-6">
      <header className="sticky top-0 z-20 -mx-4 mb-6 flex items-center justify-between gap-3 border-b border-white/5 bg-[#05070b]/80 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="relative flex h-2 w-2 shrink-0" aria-hidden>
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-lime-300 opacity-60 motion-reduce:animate-none" />
            <span className="relative h-2 w-2 rounded-full bg-lime-300" />
          </span>
          <h1 className="truncate text-lg font-semibold tracking-tight text-white sm:text-xl">
            Benjamin Bettin&apos;
          </h1>
        </div>
        <div className="grid shrink-0 grid-cols-2 rounded-full border border-white/10 bg-black/50 p-0.5 text-[11px] font-semibold">
          <button
            type="button"
            aria-pressed={scale === 'units'}
            onClick={() => chooseScale('units')}
            className={cn(
              'rounded-full px-3 py-1.5 transition',
              scale === 'units' ? 'bg-white text-black' : 'text-stone-400 hover:text-stone-200'
            )}
          >
            Units
          </button>
          <button
            type="button"
            aria-pressed={scale === 'fun'}
            onClick={() => chooseScale('fun')}
            className={cn(
              'rounded-full px-3 py-1.5 transition',
              scale === 'fun' ? 'bg-white text-black' : 'text-stone-400 hover:text-stone-200'
            )}
          >
            $1,000/u
          </button>
        </div>
      </header>

      {!data.ready ? (
        <p className="py-24 text-center text-sm text-stone-400">Scoreboard is temporarily unavailable.</p>
      ) : (
        <>
          <section className="mb-6">
            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-stone-500">
              {scale === 'units' ? 'All-time net' : '$1,000 per unit'}
            </p>
            <p className={cn('mt-1 text-5xl font-semibold tabular-nums tracking-tight sm:text-6xl', toneClass(stats.netUnits))}>
              {formatNet(stats.netUnits, scale)}
            </p>
            {scale === 'fun' && (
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
              {stats.voids > 0 ? `. ${stats.voids} void` : ''}
            </p>
          </section>

          <section className="mb-8 rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-stone-100">Running</h2>
              <div className="flex items-center gap-2">
                {delta != null && (
                  <span className={cn('text-xs font-semibold tabular-nums', toneClass(delta))}>
                    {formatNet(delta, scale)}
                  </span>
                )}
                <div className="flex rounded-lg border border-white/10 p-0.5 text-[11px] font-semibold">
                  {RANGES.map((item) => (
                    <button
                      key={item}
                      type="button"
                      aria-pressed={range === item}
                      onClick={() => setRange(item)}
                      className={cn(
                        'rounded-md px-2 py-1',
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
              <h2 className="mb-2 text-sm font-semibold text-stone-100">
                Live
                <span className="ml-2 text-xs font-medium text-stone-500">{data.pending.length}</span>
              </h2>
              <ul className="divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/10">
                {data.pending.map((bet) => (
                  <li key={bet.id} className="flex items-center justify-between gap-3 bg-white/[0.03] px-3 py-3 sm:px-4">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-stone-100">{bet.description}</p>
                      <p className="mt-0.5 truncate text-xs text-stone-500">
                        {[metaLine(bet), formatOdds(bet.odds)].filter(Boolean).join(', ')}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold tabular-nums text-stone-100">
                        {formatStake(bet.wagerUnits, scale)}
                      </p>
                      <p className="text-[11px] tabular-nums text-emerald-300/90">
                        to win {formatStake(bet.potentialUnits ?? 0, scale)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section>
            <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-sm font-semibold text-stone-100">
                Graded
                <span className="ml-2 text-xs font-medium text-stone-500">{history.length}</span>
              </h2>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search picks"
                aria-label="Search picks"
                className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm text-stone-100 outline-none placeholder:text-stone-600 focus:border-white/25 sm:max-w-xs"
              />
            </div>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={status === item.id}
                  onClick={() => setStatus(item.id)}
                  className={cn(
                    'rounded-full px-2.5 py-1 text-[11px] font-semibold',
                    status === item.id ? 'bg-white text-black' : 'bg-white/5 text-stone-400 hover:text-stone-200'
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {history.length === 0 ? (
              <p className="py-10 text-center text-sm text-stone-500">No picks match.</p>
            ) : (
              <>
                <ul className="divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/10 md:hidden">
                  {history.map((bet) => (
                    <li key={bet.id} className="bg-white/[0.03] px-3 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[11px] text-stone-500">{formatBoardDate(bet.date, data.asOf)}</p>
                          <p className="truncate text-sm font-medium text-stone-100">{bet.description}</p>
                          <p className="mt-0.5 text-xs text-stone-500">
                            {[metaLine(bet), formatOdds(bet.odds), formatStake(bet.wagerUnits, scale)]
                              .filter(Boolean)
                              .join(', ')}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <ResultBadge status={bet.status} />
                          <p className={cn('mt-1 text-sm font-semibold tabular-nums', toneClass(bet.netUnits))}>
                            {formatNet(bet.netUnits, scale)}
                          </p>
                          <p className="text-[11px] tabular-nums text-stone-500">{formatNet(bet.netUnits, 'units')}</p>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="hidden overflow-hidden rounded-2xl border border-white/10 md:block">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-white/[0.04] text-[10px] uppercase tracking-[0.14em] text-stone-500">
                      <tr>
                        <th className="px-3 py-2 font-medium">Date</th>
                        <th className="px-3 py-2 font-medium">Pick</th>
                        <th className="px-3 py-2 font-medium">Odds</th>
                        <th className="px-3 py-2 text-right font-medium">Wager</th>
                        <th className="px-3 py-2 text-right font-medium">Net</th>
                        <th className="px-3 py-2 text-right font-medium">Units</th>
                        <th className="px-3 py-2 text-right font-medium">Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.map((bet) => (
                        <tr key={bet.id} className="border-t border-white/5">
                          <td className="whitespace-nowrap px-3 py-2.5 text-stone-400">
                            {formatBoardDate(bet.date, data.asOf)}
                          </td>
                          <td className="max-w-[18rem] px-3 py-2.5">
                            <p className="truncate font-medium text-stone-100">{bet.description}</p>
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
                          <td className={cn('whitespace-nowrap px-3 py-2.5 text-right tabular-nums', toneClass(bet.netUnits))}>
                            {formatNet(bet.netUnits, 'units')}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <ResultBadge status={bet.status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </>
      )}
    </main>
  );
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
    <div className="bg-[#0c1016] px-3 py-3">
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
  return (
    <span className={cn('inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide', BADGE[status])}>
      {BADGE_LABEL[status]}
    </span>
  );
}

function metaLine(bet: PublicBet): string {
  return [bet.sport, bet.betType].filter(Boolean).join(', ');
}
