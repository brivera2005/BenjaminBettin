/** Dollars per public unit. Server-side only. Never send this number to the browser. */
export const DEFAULT_UNIT_SIZE = 20;

export function resolveUnitSize(raw: string | number | undefined | null): number {
  const parsed = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_UNIT_SIZE;
  return parsed;
}
