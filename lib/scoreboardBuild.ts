import { calculateBetResult } from './betMath';
import { isFuturesBet } from './futures';
import type { LedgerBet } from './ledger';
import { assertPublicUnitsOnly } from './publicGuard';
import { formatIsoDateNY, round1, round2 } from './scoreboardFormat';
import type { PublicBet, PublicPoint, PublicScoreboard, PublicSource, PublicStats } from './scoreboardTypes';
import { resolveYearStartUnits } from './yearStartUnits';

export interface ScoreboardSync {
  lastSyncedAt: string | null;
}

export function settledProfitDollars(
  bet: Pick<LedgerBet, 'outcome' | 'wager' | 'odds' | 'net_profit'>
): number {
  if (bet.outcome === 'pending' || bet.outcome === 'push' || bet.outcome === 'void') return 0;
  if (bet.net_profit != null && Number.isFinite(bet.net_profit)) return bet.net_profit;
  return calculateBetResult(bet.wager, bet.odds, bet.outcome);
}

export function buildScoreboard(
  bets: LedgerBet[],
  unitSize: number,
  sync: ScoreboardSync | null,
  now = new Date(),
  yearStartUnits = resolveYearStartUnits(undefined)
): PublicScoreboard {
  const size = unitSize > 0 ? unitSize : 1;
  let wins = 0;
  let losses = 0;
  let pushes = 0;
  let voids = 0;
  let pending = 0;
  let profitDollars = 0;
  let wageredDollars = 0;

  for (const bet of bets) {
    if (bet.outcome === 'pending') {
      pending += 1;
      continue;
    }
    if (bet.outcome === 'void') {
      voids += 1;
      continue;
    }
    if (bet.outcome === 'win') wins += 1;
    else if (bet.outcome === 'loss') losses += 1;
    else if (bet.outcome === 'push') pushes += 1;
    profitDollars += settledProfitDollars(bet);
    wageredDollars += Math.abs(bet.wager);
  }

  const decided = wins + losses;
  const trackedProfit = profitDollars + yearStartUnits * size;
  const stats: PublicStats = {
    netUnits: round2(trackedProfit / size),
    wins,
    losses,
    pushes,
    voids,
    pending,
    winPct: decided > 0 ? round1((wins / decided) * 100) : null,
    roiPct: wageredDollars > 0 ? round1((trackedProfit / wageredDollars) * 100) : null,
    wageredUnits: round2(wageredDollars / size),
  };

  const asOf = formatIsoDateNY(now);
  const board: PublicScoreboard = {
    ready: true,
    asOf,
    lastSyncedAt: sync?.lastSyncedAt ?? null,
    stats,
    series: applyYearStart(buildSeries(bets, size), yearStartUnits, asOf),
    pending: newest(bets.filter((bet) => bet.outcome === 'pending' && !isFuturesBet(bet))).map((bet) =>
      toPublic(bet, size)
    ),
    graded: newest(bets.filter((bet) => bet.outcome !== 'pending' && !isFuturesBet(bet))).map((bet) =>
      toPublic(bet, size)
    ),
  };
  assertPublicUnitsOnly(board);
  return board;
}

export function emptyScoreboard(now = new Date()): PublicScoreboard {
  return {
    ready: false,
    asOf: formatIsoDateNY(now),
    lastSyncedAt: null,
    stats: {
      netUnits: 0,
      wins: 0,
      losses: 0,
      pushes: 0,
      voids: 0,
      pending: 0,
      winPct: null,
      roiPct: null,
      wageredUnits: 0,
    },
    series: [],
    pending: [],
    graded: [],
  };
}

function applyYearStart(points: PublicPoint[], opening: number, asOf: string): PublicPoint[] {
  const lift = round2(opening);
  if (!lift) return points;
  const yearStart = `${asOf.slice(0, 4)}-01-01`;
  const prior = [...points].reverse().find((point) => point.date < yearStart);
  const base = prior?.cumulativeUnits ?? 0;
  const lifted = points.map((point) =>
    point.date < yearStart ? point : { ...point, cumulativeUnits: round2(point.cumulativeUnits + lift) }
  );
  if (lifted.some((point) => point.date === yearStart)) {
    return lifted.map((point) =>
      point.date === yearStart ? { ...point, dayUnits: round2(point.dayUnits + lift) } : point
    );
  }
  const anchor: PublicPoint = {
    date: yearStart,
    dayUnits: lift,
    cumulativeUnits: round2(base + lift),
  };
  return [
    ...lifted.filter((point) => point.date < yearStart),
    anchor,
    ...lifted.filter((point) => point.date > yearStart),
  ];
}

function buildSeries(bets: LedgerBet[], unitSize: number) {
  const settled = bets
    .filter((bet) => bet.outcome !== 'pending' && bet.outcome !== 'void')
    .sort((a, b) => a.bet_date.localeCompare(b.bet_date) || a.created_at.localeCompare(b.created_at));

  const days = new Map<string, number>();
  for (const bet of settled) {
    days.set(bet.bet_date, (days.get(bet.bet_date) ?? 0) + settledProfitDollars(bet));
  }

  let running = 0;
  const series = [];
  for (const [date, dayProfit] of days) {
    running += dayProfit;
    series.push({
      date,
      dayUnits: round2(dayProfit / unitSize),
      cumulativeUnits: round2(running / unitSize),
    });
  }
  return series;
}

function toPublic(bet: LedgerBet, unitSize: number): PublicBet {
  const profit = settledProfitDollars(bet);
  const potential =
    bet.outcome === 'pending'
      ? bet.potential_win != null && Number.isFinite(bet.potential_win)
        ? bet.potential_win
        : calculateBetResult(bet.wager, bet.odds, 'win')
      : null;
  const source: PublicSource = bet.source === 'betus' ? 'betus' : 'manual';
  return {
    id: bet.id,
    date: bet.bet_date,
    description: bet.bet.trim() || 'Bet',
    sport: clean(bet.sport),
    betType: clean(bet.bet_type),
    odds: bet.odds.trim() || '-110',
    status: bet.outcome,
    wagerUnits: round2(Math.abs(bet.wager) / unitSize),
    netUnits: round2(profit / unitSize),
    potentialUnits: potential == null ? null : round2(potential / unitSize),
    source,
  };
}

function newest(bets: LedgerBet[]): LedgerBet[] {
  return [...bets].sort(
    (a, b) => b.bet_date.localeCompare(a.bet_date) || b.created_at.localeCompare(a.created_at)
  );
}

function clean(value: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}
