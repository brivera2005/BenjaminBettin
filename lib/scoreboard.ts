import { listLedgerBets, getBetusSyncState } from './betusStore';
import { getBindings } from './env';
import { buildScoreboard, emptyScoreboard } from './scoreboardBuild';
import type { PublicScoreboard } from './scoreboardTypes';
import { resolveUnitSize } from './units';

async function getUnitSize(): Promise<number> {
  const env = await getBindings();
  return resolveUnitSize(env.UNIT_SIZE ?? process.env.UNIT_SIZE);
}

export async function getPublicScoreboard(): Promise<PublicScoreboard> {
  try {
    const [unitSize, bets, sync] = await Promise.all([
      getUnitSize(),
      listLedgerBets(),
      getBetusSyncState(),
    ]);
    return buildScoreboard(bets, unitSize, sync);
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'scoreboard_read_failed',
        message: err instanceof Error ? err.message : 'unknown',
      })
    );
    return emptyScoreboard();
  }
}
