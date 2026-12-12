import { calculateBetResult, parseAmericanOdds } from './betMath';
import type { BetOutcome } from './types';

export interface NormalizedBetusWager {
  externalId: string;
  betDate: string;
  description: string;
  sport: string | null;
  betType: string | null;
  wager: number;
  odds: string;
  outcome: BetOutcome;
  potentialWin: number;
  netProfit: number | null;
  placedAt: string;
}

export interface MatchableBet {
  id: string;
  external_id: string | null;
  bet_date: string;
  bet: string;
  wager: number;
  odds: string;
}

export type SyncAction =
  | { type: 'skip'; reason: string }
  | { type: 'insert'; wager: NormalizedBetusWager }
  | { type: 'update'; id: string; linked: boolean; wager: NormalizedBetusWager };

export interface SyncPlan {
  actions: SyncAction[];
  received: number;
  inserted: number;
  updated: number;
  linked: number;
  skipped: number;
}

const MAX_WAGERS = 2000;
const MAX_STAKE = 1_000_000;

export function extractBetusWagers(body: unknown): unknown[] | null {
  if (Array.isArray(body)) return body;
  if (!body || typeof body !== 'object') return null;
  const record = body as Record<string, unknown>;
  if (Array.isArray(record.wagers)) return record.wagers;
  if (Array.isArray(record.bets)) return record.bets;
  if (Array.isArray(record.tickets)) return record.tickets;
  return null;
}

export function planBetusSync(existing: MatchableBet[], wagers: unknown[]): SyncPlan {
  const actions: SyncAction[] = [];
  const indexByTicket = new Map<string, number>();
  const usedManualIds = new Set<string>();
  const byExternal = new Map<string, MatchableBet>();
  for (const row of existing) {
    if (row.external_id) byExternal.set(row.external_id, row);
  }

  const put = (action: Exclude<SyncAction, { type: 'skip' }>) => {
    const prev = indexByTicket.get(action.wager.externalId);
    if (prev == null) {
      indexByTicket.set(action.wager.externalId, actions.length);
      actions.push(action);
      return;
    }
    const previous = actions[prev];
    if (previous?.type === 'update' && previous.linked) usedManualIds.add(previous.id);
    actions[prev] = action;
    if (action.type === 'update' && action.linked) usedManualIds.add(action.id);
  };

  for (const raw of wagers) {
    const parsed = normalizeBetusWager(raw);
    if (!parsed.ok) {
      actions.push({ type: 'skip', reason: parsed.reason });
      continue;
    }
    const wager = parsed.wager;
    const already = indexByTicket.get(wager.externalId);
    if (already != null) {
      const previous = actions[already];
      if (previous && previous.type !== 'skip') {
        actions[already] = { ...previous, wager };
        continue;
      }
    }
    const found = byExternal.get(wager.externalId);
    if (found) {
      put({ type: 'update', id: found.id, linked: false, wager });
      continue;
    }
    const link = findManualLink(existing, wager, usedManualIds);
    if (link) {
      usedManualIds.add(link.id);
      put({ type: 'update', id: link.id, linked: true, wager });
      continue;
    }
    put({ type: 'insert', wager });
  }

  let inserted = 0;
  let updated = 0;
  let linked = 0;
  let skipped = 0;
  for (const action of actions) {
    if (action.type === 'skip') skipped += 1;
    else if (action.type === 'insert') inserted += 1;
    else if (action.linked) linked += 1;
    else updated += 1;
  }

  return {
    actions,
    received: wagers.length,
    inserted,
    updated,
    linked,
    skipped,
  };
}

export function wagerLimit(): number {
  return MAX_WAGERS;
}

function normalizeBetusWager(
  raw: unknown
): { ok: true; wager: NormalizedBetusWager } | { ok: false; reason: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, reason: 'not_an_object' };
  const obj = raw as Record<string, unknown>;
  const externalId = readTicketId(obj);
  if (!externalId) return { ok: false, reason: 'missing_ticket' };
  const betDate = readBetDate(obj);
  if (!betDate) return { ok: false, reason: 'missing_date' };
  const outcome = readStatus(obj.status ?? obj.result ?? obj.outcome);
  if (!outcome) return { ok: false, reason: 'bad_status' };
  const wager = readMoney(obj.wager ?? obj.risk ?? obj.stake ?? obj.amount ?? obj.riskAmount ?? obj.risk_amount);
  if (wager == null || wager < 0 || wager > MAX_STAKE) return { ok: false, reason: 'bad_wager' };

  const odds = readOdds(obj.odds ?? obj.price ?? obj.americanOdds);
  const netProfit = resolveNetProfit(outcome, wager, odds, obj);
  if (netProfit != null && Math.abs(netProfit) > MAX_STAKE * 20) {
    return { ok: false, reason: 'bad_profit' };
  }
  const explicitPotential = readMoney(
    obj.potentialWin ?? obj.potential_win ?? obj.toWin ?? obj.to_win
  );
  const oddsProfit = roundMoney(calculateBetResult(wager, odds, 'win'));
  const potentialWin =
    explicitPotential != null && explicitPotential >= 0 ? explicitPotential : oddsProfit;

  const description = clip(readString(obj.description ?? obj.pick ?? obj.bet ?? obj.selection ?? obj.name), 500);
  const sport = clip(readString(obj.sport ?? obj.league), 40);
  const betType = clip(readString(obj.betType ?? obj.bet_type ?? obj.type ?? obj.market), 40);

  return {
    ok: true,
    wager: {
      externalId: externalId.slice(0, 128),
      betDate,
      description,
      sport: sport || null,
      betType: betType || null,
      wager: roundMoney(wager),
      odds,
      outcome,
      potentialWin: roundMoney(potentialWin),
      netProfit: outcome === 'pending' ? null : netProfit,
      placedAt: readPlacedAt(obj, betDate),
    },
  };
}

function resolveNetProfit(
  outcome: BetOutcome,
  wager: number,
  odds: string,
  obj: Record<string, unknown>
): number | null {
  if (outcome === 'pending') return null;
  if (outcome === 'push' || outcome === 'void') return 0;
  const net = readMoney(obj.netProfit ?? obj.net_profit ?? obj.net ?? obj.profit);
  if (net != null) {
    if (outcome === 'loss' && net > 0) return roundMoney(-net);
    if (outcome === 'win' && net < 0) return roundMoney(Math.abs(net));
    return roundMoney(net);
  }
  const payout = readMoney(obj.payout ?? obj.paid ?? obj.returns ?? obj.toCollect ?? obj.collect);
  if (payout != null) {
    if (outcome === 'loss') return roundMoney(-Math.abs(wager));
    return roundMoney(payout - wager);
  }
  return roundMoney(calculateBetResult(wager, odds, outcome));
}

export function normalizeOddsKey(odds: string): string {
  const trimmed = odds.trim().replace(/[\u2212\u2013]/g, '-');
  const parsed = parseAmericanOdds(trimmed);
  if (parsed == null) return trimmed.toLowerCase();
  return String(parsed);
}

function findManualLink(
  existing: MatchableBet[],
  wager: NormalizedBetusWager,
  used: Set<string>
): MatchableBet | null {
  if (wager.wager <= 0) return null;
  const oddsKey = normalizeOddsKey(wager.odds);
  const pool = existing.filter(
    (row) =>
      !row.external_id &&
      !used.has(row.id) &&
      row.wager > 0 &&
      Math.abs(row.wager - wager.wager) < 0.02 &&
      normalizeOddsKey(row.odds) === oddsKey
  );
  const exact = pool.filter((row) => row.bet_date === wager.betDate);
  if (exact.length === 1) return exact[0];
  const exactByText = bestOverlap(exact, wager.description, 0.5);
  if (exactByText) return exactByText;
  const neighbor = pool.filter(
    (row) => row.bet_date !== wager.betDate && daysApart(row.bet_date, wager.betDate) === 1
  );
  return bestOverlap(neighbor, wager.description, 0.5);
}

function bestOverlap(rows: MatchableBet[], description: string, minScore: number): MatchableBet | null {
  let best: MatchableBet | null = null;
  let bestScore = 0;
  let ties = 0;
  for (const row of rows) {
    const score = tokenOverlap(row.bet, description);
    if (score > bestScore) {
      best = row;
      bestScore = score;
      ties = 1;
    } else if (score === bestScore && score > 0) {
      ties += 1;
    }
  }
  if (!best || ties !== 1 || bestScore < minScore) return null;
  return best;
}

function tokenOverlap(left: string, right: string): number {
  const a = tokens(left);
  const b = tokens(right);
  if (a.size === 0 || b.size === 0) return 0;
  let hits = 0;
  for (const token of a) if (b.has(token)) hits += 1;
  return hits / Math.min(a.size, b.size);
}

const GENERIC_TOKENS = new Set([
  'ml',
  'moneyline',
  'spread',
  'over',
  'under',
  'total',
  'tt',
  'vs',
  'at',
  'the',
  'and',
  'for',
  'bet',
  'pick',
]);

function tokens(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .replace(/[^a-z0-9+.-]+/g, ' ')
      .split(' ')
      .filter((token) => token.length >= 2 && !GENERIC_TOKENS.has(token))
  );
}

function daysApart(left: string, right: string): number {
  const [ay, am, ad] = left.split('-').map(Number);
  const [by, bm, bd] = right.split('-').map(Number);
  const a = Date.UTC(ay, (am || 1) - 1, ad || 1);
  const b = Date.UTC(by, (bm || 1) - 1, bd || 1);
  return Math.round(Math.abs(a - b) / 86_400_000);
}

function readTicketId(obj: Record<string, unknown>): string | null {
  const raw = obj.ticketId ?? obj.ticket_id ?? obj.wagerId ?? obj.wager_id ?? obj.externalId ?? obj.external_id;
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(Math.trunc(raw));
  if (typeof raw === 'string' && raw.trim()) return raw.trim();
  return null;
}

function readStatus(value: unknown): BetOutcome | null {
  if (typeof value !== 'string') return null;
  const status = value.trim().toLowerCase();
  if (['pending', 'open', 'unsettled', 'accepted', 'live'].includes(status)) return 'pending';
  if (['win', 'won', 'winner'].includes(status)) return 'win';
  if (['loss', 'lost', 'lose', 'loser'].includes(status)) return 'loss';
  if (['push', 'tie', 'draw', 'pushed'].includes(status)) return 'push';
  if (['void', 'voided', 'cancel', 'cancelled', 'canceled', 'refund', 'refunded'].includes(status)) {
    return 'void';
  }
  return null;
}

function readBetDate(obj: Record<string, unknown>): string | null {
  const date = obj.date ?? obj.betDate ?? obj.bet_date;
  if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(date.trim())) {
    return date.trim().slice(0, 10);
  }
  const placed = obj.placedAt ?? obj.placed_at ?? obj.timestamp ?? date;
  const parsed = readInstant(placed);
  if (!parsed) return null;
  return formatIsoDateNY(parsed);
}

function readPlacedAt(obj: Record<string, unknown>, betDate: string): string {
  const parsed = readInstant(obj.placedAt ?? obj.placed_at ?? obj.timestamp);
  if (parsed) return parsed.toISOString();
  return `${betDate}T16:00:00.000Z`;
}

function readInstant(value: unknown): Date | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value < 1e12 ? value * 1000 : value;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value === 'string' && value.trim()) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return null;
    const date = new Date(value.trim());
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

function formatIsoDateNY(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function readMoney(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().replace(/[$,\s]/g, '');
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function readOdds(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value) && value !== 0) {
    const rounded = Math.round(value);
    return rounded > 0 ? `+${rounded}` : String(rounded);
  }
  if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 24);
  return '-110';
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function clip(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}
