const FORBIDDEN_KEYS = new Set([
  'wager',
  'stake',
  'amount',
  'risk',
  'dollars',
  'dollar',
  'payout',
  'profit',
  'net',
  'netProfit',
  'net_profit',
  'potentialWin',
  'potential_win',
  'toWin',
  'unitSize',
  'unit_size',
  'UNIT_SIZE',
]);

export function assertPublicUnitsOnly(value: unknown): void {
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      if (FORBIDDEN_KEYS.has(key)) {
        throw new Error(`Public scoreboard included forbidden field ${key}`);
      }
      walk(child);
    }
  };
  walk(value);
}
