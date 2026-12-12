import type { SyncPlan } from './betusSync';
import { getDb } from './db';
import { coerceOutcome, type LedgerBet } from './ledger';

export const BETUS_SYSTEM_USER_ID = 'system-betus';
const BETUS_SYSTEM_EMAIL = 'betus-sync@benjaminbettin.invalid';

export interface StoredSyncState {
  lastSyncedAt: string | null;
  inserted: number;
  updated: number;
  linked: number;
  skipped: number;
  total: number;
}

interface LedgerRow {
  id: string;
  user_id: string;
  bet_date: string;
  bet: string;
  wager: number;
  odds: string;
  outcome: string;
  created_at: string;
  updated_at: string;
  external_id: string | null;
  source: string | null;
  sport: string | null;
  bet_type: string | null;
  potential_win: number | null;
  net_profit: number | null;
}

export async function listLedgerBets(): Promise<LedgerBet[]> {
  const db = await getDb();
  const { results } = await db
    .prepare(
      `SELECT id, user_id, bet_date, bet, wager, odds, outcome, created_at, updated_at,
              external_id, source, sport, bet_type, potential_win, net_profit
       FROM bet_log
       ORDER BY bet_date DESC, created_at DESC`
    )
    .all<LedgerRow>();

  return (results ?? []).map(mapLedger);
}

export async function getBetusSyncState(): Promise<StoredSyncState | null> {
  const db = await getDb();
  const row = await db
    .prepare(
      `SELECT last_synced_at, inserted_count, updated_count, linked_count, skipped_count, total_count
       FROM sync_state
       WHERE source = 'betus'
       LIMIT 1`
    )
    .first<{
      last_synced_at: string | null;
      inserted_count: number;
      updated_count: number;
      linked_count: number;
      skipped_count: number;
      total_count: number;
    }>();

  if (!row) return null;
  return {
    lastSyncedAt: row.last_synced_at,
    inserted: row.inserted_count,
    updated: row.updated_count,
    linked: row.linked_count,
    skipped: row.skipped_count,
    total: row.total_count,
  };
}

export async function commitBetusSync(plan: SyncPlan, syncedAt = new Date().toISOString()): Promise<void> {
  const db = await getDb();
  await db
    .prepare(
      `INSERT INTO users (id, email, name)
       SELECT ?, ?, 'BetUS Sync'
       WHERE NOT EXISTS (
         SELECT 1 FROM users WHERE id = ? OR lower(email) = lower(?)
       )`
    )
    .bind(BETUS_SYSTEM_USER_ID, BETUS_SYSTEM_EMAIL, BETUS_SYSTEM_USER_ID, BETUS_SYSTEM_EMAIL)
    .run();

  const statements = [];
  for (const action of plan.actions) {
    if (action.type === 'skip') continue;
    const wager = action.wager;
    if (action.type === 'update') {
      statements.push(
        db
          .prepare(
            `UPDATE bet_log
             SET bet_date = ?, bet = ?, wager = ?, odds = ?, outcome = ?, updated_at = ?,
                 external_id = ?, source = 'betus', sport = ?, bet_type = ?,
                 potential_win = ?, net_profit = ?
             WHERE id = ?`
          )
          .bind(
            wager.betDate,
            wager.description,
            wager.wager,
            wager.odds,
            wager.outcome,
            syncedAt,
            wager.externalId,
            wager.sport,
            wager.betType,
            wager.potentialWin,
            wager.netProfit,
            action.id
          )
      );
      continue;
    }

    statements.push(
      db
        .prepare(
          `INSERT INTO bet_log (
             id, user_id, bet_date, bet, wager, odds, outcome, created_at, updated_at,
             external_id, source, sport, bet_type, potential_win, net_profit
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'betus', ?, ?, ?, ?)
           ON CONFLICT(external_id) WHERE external_id IS NOT NULL DO UPDATE SET
             bet_date = excluded.bet_date,
             bet = excluded.bet,
             wager = excluded.wager,
             odds = excluded.odds,
             outcome = excluded.outcome,
             updated_at = excluded.updated_at,
             source = 'betus',
             sport = excluded.sport,
             bet_type = excluded.bet_type,
             potential_win = excluded.potential_win,
             net_profit = excluded.net_profit`
        )
        .bind(
          crypto.randomUUID(),
          BETUS_SYSTEM_USER_ID,
          wager.betDate,
          wager.description,
          wager.wager,
          wager.odds,
          wager.outcome,
          wager.placedAt,
          syncedAt,
          wager.externalId,
          wager.sport,
          wager.betType,
          wager.potentialWin,
          wager.netProfit
        )
    );
  }

  statements.push(
    db
      .prepare(
        `INSERT INTO sync_state (
           source, last_synced_at, inserted_count, updated_count, linked_count, skipped_count, total_count
         ) VALUES ('betus', ?, ?, ?, ?, ?, ?)
         ON CONFLICT(source) DO UPDATE SET
           last_synced_at = excluded.last_synced_at,
           inserted_count = excluded.inserted_count,
           updated_count = excluded.updated_count,
           linked_count = excluded.linked_count,
           skipped_count = excluded.skipped_count,
           total_count = excluded.total_count`
      )
      .bind(syncedAt, plan.inserted, plan.updated, plan.linked, plan.skipped, plan.received)
  );

  const chunkSize = 40;
  for (let i = 0; i < statements.length; i += chunkSize) {
    await db.batch(statements.slice(i, i + chunkSize));
  }
}

function mapLedger(row: LedgerRow): LedgerBet {
  return {
    id: row.id,
    user_id: row.user_id,
    bet_date: row.bet_date,
    bet: row.bet ?? '',
    wager: Number(row.wager) || 0,
    odds: row.odds ?? '-110',
    outcome: coerceOutcome(row.outcome),
    created_at: row.created_at,
    updated_at: row.updated_at,
    external_id: row.external_id,
    source: row.source || 'manual',
    sport: row.sport,
    bet_type: row.bet_type,
    potential_win: row.potential_win == null ? null : Number(row.potential_win),
    net_profit: row.net_profit == null ? null : Number(row.net_profit),
  };
}
