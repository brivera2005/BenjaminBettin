/** BetUS stores futures as bet_type "Future/Prop" and copy like "Football Futures ...". */
export function isFuturesBet(input: {
  bet_type?: string | null;
  betType?: string | null;
  bet?: string | null;
  description?: string | null;
}): boolean {
  const type = (input.bet_type ?? input.betType ?? '').trim();
  if (/^futures?(?:\/|$|\b)/i.test(type)) return true;
  const text = `${input.bet ?? ''} ${input.description ?? ''}`;
  return /\bfutures\b/i.test(text);
}
