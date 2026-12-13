/** Applied inside public totals. Not a response field. */
export function resolveYearStartUnits(raw: string | number | null | undefined): number {
  if (raw == null || raw === '') return 100;
  const parsed = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isFinite(parsed)) return 100;
  return parsed;
}
