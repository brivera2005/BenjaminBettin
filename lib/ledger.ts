import type { Bet, BetOutcome } from './types';

export interface LedgerBet extends Bet {
  external_id: string | null;
  source: string;
  sport: string | null;
  bet_type: string | null;
  potential_win: number | null;
  net_profit: number | null;
}

const OUTCOMES = new Set<BetOutcome>(['win', 'loss', 'push', 'pending', 'void']);

export function coerceOutcome(value: string): BetOutcome {
  return OUTCOMES.has(value as BetOutcome) ? (value as BetOutcome) : 'pending';
}
