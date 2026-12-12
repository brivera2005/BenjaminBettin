import assert from 'node:assert/strict';
import { UNIT_SIZE } from '../lib/betMath';
import { planBetusSync } from '../lib/betusSync';
import { buildScoreboard } from '../lib/scoreboardBuild';
import {
  filterSeries,
  formatNet,
  formatStake,
  FUN_DOLLARS_PER_UNIT,
} from '../lib/scoreboardFormat';
import type { LedgerBet } from '../lib/ledger';
import { bearerMatchesSecret } from '../lib/secretMatch';
import { DEFAULT_UNIT_SIZE } from '../lib/units';

const FORBIDDEN = ['285.41', '570', '"wager"', 'unitSize', 'net_profit', 'potential_win'];

function ledger(partial: Partial<LedgerBet> & Pick<LedgerBet, 'id' | 'bet_date' | 'wager' | 'outcome'>): LedgerBet {
  return {
    user_id: 'user',
    bet: 'Yankees ML',
    odds: '-110',
    created_at: `${partial.bet_date}T12:00:00.000Z`,
    updated_at: `${partial.bet_date}T12:00:00.000Z`,
    external_id: null,
    source: 'manual',
    sport: null,
    bet_type: null,
    potential_win: null,
    net_profit: null,
    ...partial,
  };
}

function main() {
  assert.equal(DEFAULT_UNIT_SIZE, 20);
  assert.equal(UNIT_SIZE, 20);
  assert.equal(FUN_DOLLARS_PER_UNIT, 1000);
  assert.equal(formatNet(14.25, 'units'), '+14.25u');
  assert.equal(formatNet(-2.1, 'units'), '-2.10u');
  assert.equal(formatStake(1.5, 'units'), '1.50u');
  assert.equal(formatNet(14.25, 'fun'), '+$14,250');
  assert.equal(formatNet(2.1, 'fun'), '+$2,100');
  assert.equal(formatStake(1.5, 'fun'), '$1,500');

  const board = buildScoreboard(
    [
      ledger({
        id: 'a',
        bet_date: '2026-06-19',
        wager: 570,
        outcome: 'win',
        net_profit: 285.41,
        odds: '-110',
      }),
      ledger({
        id: 'b',
        bet_date: '2026-06-20',
        wager: 20,
        outcome: 'pending',
        odds: '-110',
        bet: 'Chiefs -3.5',
      }),
      ledger({
        id: 'c',
        bet_date: '2026-06-18',
        wager: 40,
        outcome: 'void',
        odds: '+140',
      }),
      ledger({
        id: 'd',
        bet_date: '2026-06-17',
        wager: 20,
        outcome: 'push',
        odds: '-110',
      }),
    ],
    20,
    null,
    new Date('2026-12-12T15:00:00.000Z')
  );

  assert.equal(board.ready, true);
  assert.equal(board.stats.netUnits, 14.27);
  assert.equal(board.stats.wageredUnits, 29.5);
  assert.equal(board.stats.wins, 1);
  assert.equal(board.stats.pushes, 1);
  assert.equal(board.stats.voids, 1);
  assert.equal(board.stats.pending, 1);
  assert.equal(board.pending.length, 1);
  assert.equal(board.pending[0].potentialUnits, 0.91);
  assert.equal(board.graded.some((bet) => bet.status === 'void'), true);
  const payload = JSON.stringify(board);
  for (const token of FORBIDDEN) {
    assert.equal(payload.includes(token), false, `leaked ${token}`);
  }
  assert.equal(payload.includes('570'), false);
  assert.equal(payload.includes('285'), false);

  const manual = {
    id: 'm1',
    external_id: null,
    bet_date: '2026-06-19',
    bet: 'Yankees ML',
    wager: 50,
    odds: '-110',
  };
  const first = planBetusSync(
    [manual],
    [
      {
        ticketId: 'T1',
        date: '2026-06-19',
        description: 'NYY moneyline',
        wager: 50,
        odds: -110,
        status: 'win',
        payout: 95.45,
      },
    ]
  );
  assert.equal(first.inserted, 0);
  assert.equal(first.linked, 1);
  assert.equal(first.actions[0].type, 'update');
  if (first.actions[0].type === 'update') assert.equal(first.actions[0].wager.netProfit, 45.45);

  const second = planBetusSync(
    [{ ...manual, external_id: 'T1' }],
    [
      {
        ticketId: 'T1',
        date: '2026-06-19',
        description: 'Yankees ML',
        wager: 50,
        odds: '-110',
        status: 'win',
        netProfit: 45.45,
      },
    ]
  );
  assert.equal(second.updated, 1);
  assert.equal(second.inserted, 0);

  const ambiguous = planBetusSync(
    [
      { ...manual, id: 'm1', bet: 'Yankees ML' },
      { ...manual, id: 'm2', bet: 'Mets ML' },
    ],
    [
      {
        ticketId: 'T9',
        date: '2026-06-19',
        description: 'Dodgers ML',
        wager: 50,
        odds: '-110',
        status: 'pending',
      },
    ]
  );
  assert.equal(ambiguous.inserted, 1);
  assert.equal(ambiguous.linked, 0);

  const shifted = planBetusSync(
    [{ ...manual, bet_date: '2026-06-18', bet: 'Yankees ML' }],
    [
      {
        ticketId: 'T2',
        date: '2026-06-19',
        description: 'Yankees ML',
        wager: '50.00',
        odds: '-110',
        status: 'loss',
        netProfit: 50,
      },
    ]
  );
  assert.equal(shifted.linked, 1);
  const linked = shifted.actions[0];
  assert.equal(linked.type, 'update');
  if (linked.type === 'update') {
    assert.equal(linked.wager.netProfit, -50);
    assert.equal(linked.wager.outcome, 'loss');
  }

  const lossBoard = buildScoreboard(
    [
      ledger({
        id: 'loss',
        bet_date: '2026-07-01',
        wager: 40,
        outcome: 'loss',
        net_profit: -40,
        odds: '+140',
      }),
    ],
    20,
    { lastSyncedAt: '2026-12-12T05:00:00.000Z' }
  );
  assert.equal(lossBoard.stats.netUnits, -2);
  assert.equal(lossBoard.graded[0].netUnits, -2);

  const ytd = filterSeries(
    [
      { date: '2025-12-01', dayUnits: 1, cumulativeUnits: 1 },
      { date: '2026-01-02', dayUnits: 2, cumulativeUnits: 3 },
    ],
    'YTD',
    '2026-12-12'
  );
  assert.equal(ytd[0].date, '2026-01-01');
  assert.equal(ytd[0].cumulativeUnits, 1);
  assert.equal(ytd[1].cumulativeUnits, 3);
  assert.deepEqual(
    filterSeries([{ date: '2026-06-20', dayUnits: 1.82, cumulativeUnits: 1.82 }], '7D', '2026-12-11'),
    []
  );

  return bearerMatchesSecret('Bearer secret-token', 'secret-token').then(async (ok) => {
    assert.equal(ok, 'ok');
    assert.equal(await bearerMatchesSecret('Bearer nope', 'secret-token'), 'unauthorized');
    assert.equal(await bearerMatchesSecret('Bearer secret-token', ''), 'unconfigured');
    assert.equal(await bearerMatchesSecret(null, 'secret-token'), 'unauthorized');
  });
}

main().then(
  () => {
    console.log('scoreboard self-check ok');
  },
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
