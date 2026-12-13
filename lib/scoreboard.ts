import { listLedgerBets, getBetusSyncState } from './betusStore';
import { getBindings } from './env';
import { buildScoreboard, emptyScoreboard } from './scoreboardBuild';
import type { PublicScoreboard } from './scoreboardTypes';
import { resolveUnitSize } from './units';
import { resolveYearStartUnits } from './yearStartUnits';

export async function getPublicScoreboard(): Promise<PublicScoreboard> {
  try {
    const env = await getBindings();
    const [bets, sync] = await Promise.all([listLedgerBets(), getBetusSyncState()]);
    return buildScoreboard(
      bets,
      resolveUnitSize(env.UNIT_SIZE ?? process.env.UNIT_SIZE),
      sync,
      new Date(),
      resolveYearStartUnits(env.YEAR_START_UNITS ?? process.env.YEAR_START_UNITS)
    );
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
