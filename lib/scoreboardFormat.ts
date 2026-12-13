import type { ChartRange, DisplayScale, PublicPoint } from './scoreboardTypes';

/** Display multipliers. These are not the ledger unit size. */
export const DISPLAY_MULTIPLIER: Record<Exclude<DisplayScale, 'units'>, number> = {
  '10': 10,
  '100': 100,
  '1000': 1000,
};
export const DISPLAY_SCALE_KEY = 'bb-display-scale';

export function round1(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(value) * 10)) / 10;
}

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(value) * 100)) / 100;
}

export function formatIsoDateNY(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function addIsoDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const utc = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  utc.setUTCDate(utc.getUTCDate() + days);
  const year = utc.getUTCFullYear();
  const month = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utc.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function rangeStart(range: ChartRange, asOf: string): string | null {
  if (range === 'ALL') return null;
  if (range === 'YTD') return `${asOf.slice(0, 4)}-01-01`;
  if (range === '30D') return addIsoDays(asOf, -29);
  return addIsoDays(asOf, -6);
}

export function filterSeries(points: PublicPoint[], range: ChartRange, asOf: string): PublicPoint[] {
  const start = rangeStart(range, asOf);
  if (!start) return points;
  const inRange = points.filter((point) => point.date >= start);
  if (inRange.length === 0) return [];
  const prior = [...points].reverse().find((point) => point.date < start);
  if (!prior) return inRange;
  if (inRange[0]?.date === start) return inRange;
  return [{ date: start, dayUnits: 0, cumulativeUnits: prior.cumulativeUnits }, ...inRange];
}

export function rangeChange(points: PublicPoint[]): number | null {
  if (points.length === 0) return null;
  const first = points[0];
  const last = points[points.length - 1];
  return round2(last.cumulativeUnits - first.cumulativeUnits);
}

export function formatOdds(odds: string): string {
  const trimmed = odds.trim();
  if (!trimmed) return 'n/a';
  if (trimmed.startsWith('+') || trimmed.startsWith('-')) return trimmed;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value === 0) return trimmed;
  return value > 0 ? `+${trimmed}` : trimmed;
}

export function formatBoardDate(iso: string, asOf: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const asOfYear = Number(asOf.slice(0, 4));
  const options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
  if (y !== asOfYear) options.year = '2-digit';
  return new Intl.DateTimeFormat('en-US', options).format(new Date(y, m - 1, d));
}

export function formatSynced(iso: string | null): string {
  if (!iso) return 'Not synced yet';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Not synced yet';
  const formatted = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
  return `${formatted} ET`;
}

function currency(dollars: number): string {
  return Math.abs(dollars).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });
}

export function formatNet(units: number, scale: DisplayScale): string {
  const safe = Number.isFinite(units) ? units : 0;
  const sign = safe > 0 ? '+' : safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  if (scale === 'units') return `${sign}${abs.toFixed(2)}u`;
  const body = currency(Math.round(abs * DISPLAY_MULTIPLIER[scale]));
  return sign ? `${sign}${body}` : body;
}

export function formatStake(units: number, scale: DisplayScale): string {
  const abs = Math.abs(Number.isFinite(units) ? units : 0);
  if (scale === 'units') return `${abs.toFixed(2)}u`;
  return currency(Math.round(abs * DISPLAY_MULTIPLIER[scale]));
}

export function scaleCaption(scale: DisplayScale): string {
  if (scale === 'units') return 'All-time net';
  return `$${DISPLAY_MULTIPLIER[scale].toLocaleString('en-US')} per unit`;
}

export function formatPct(value: number | null, signed = false): string {
  if (value == null || !Number.isFinite(value)) return 'n/a';
  const body = `${Math.abs(value).toFixed(1)}%`;
  if (!signed || value === 0) return body;
  return value > 0 ? `+${body}` : `-${body}`;
}

export function formatRecord(wins: number, losses: number, pushes: number): string {
  return `${wins}-${losses}-${pushes}`;
}

export function toneClass(value: number): string {
  if (value > 0) return 'text-[#7dffa8]';
  if (value < 0) return 'text-[#ff8fa3]';
  return 'text-stone-100';
}
