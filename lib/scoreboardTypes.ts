export type PublicStatus = 'pending' | 'win' | 'loss' | 'push' | 'void';
export type PublicSource = 'manual' | 'betus';
export type DisplayScale = 'units' | '10' | '100' | '1000';
export type ChartRange = 'ALL' | 'YTD' | '30D' | '7D';

/** Public bet. Stakes and results are units, never ledger dollars. */
export interface PublicBet {
  id: string;
  date: string;
  description: string;
  sport: string | null;
  betType: string | null;
  odds: string;
  status: PublicStatus;
  wagerUnits: number;
  netUnits: number;
  potentialUnits: number | null;
  source: PublicSource;
}

export interface PublicStats {
  netUnits: number;
  wins: number;
  losses: number;
  pushes: number;
  voids: number;
  pending: number;
  winPct: number | null;
  roiPct: number | null;
  wageredUnits: number;
}

export interface PublicPoint {
  date: string;
  dayUnits: number;
  cumulativeUnits: number;
}

export interface PublicScoreboard {
  ready: boolean;
  asOf: string;
  lastSyncedAt: string | null;
  stats: PublicStats;
  series: PublicPoint[];
  pending: PublicBet[];
  graded: PublicBet[];
}
