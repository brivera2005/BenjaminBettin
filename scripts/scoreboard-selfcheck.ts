import assert from 'node:assert/strict';
import { UNIT_SIZE } from '../lib/betMath';
import { planBetusSync } from '../lib/betusSync';
import { buildScoreboard } from '../lib/scoreboardBuild';
import { splitAtZero } from '../lib/chartSplit';
import {
  DISPLAY_MULTIPLIER,
  filterSeries,
  formatNet,
  formatStake,
  rangeChange,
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
    source: 'betus',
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
  assert.equal(DISPLAY_MULTIPLIER['10'], 10);
  assert.equal(DISPLAY_MULTIPLIER['100'], 100);
  assert.equal(DISPLAY_MULTIPLIER['1000'], 1000);
  assert.equal(formatNet(14.25, 'units'), '+14.25u');
  assert.equal(formatNet(-2.1, 'units'), '-2.10u');
  assert.equal(formatStake(1.5, 'units'), '1.50u');
  assert.equal(formatNet(14.25, '10'), '+$143');
  assert.equal(formatNet(2.1, '100'), '+$210');
  assert.equal(formatNet(14.25, '1000'), '+$14,250');
  assert.equal(formatNet(2.1, '1000'), '+$2,100');
  assert.equal(formatStake(1.5, '10'), '$15');
  assert.equal(formatStake(1.5, '100'), '$150');
  assert.equal(formatStake(1.5, '1000'), '$1,500');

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
      ledger({
        id: 'old-manual',
        bet_date: '2026-06-15',
        wager: 80,
        outcome: 'win',
        net_profit: 80,
        bet: 'Old manual sheet',
        source: 'manual',
      }),
    ],
    20,
    null,
    new Date('2026-12-12T15:00:00.000Z')
  );

  assert.equal(board.ready, true);
  assert.equal(board.stats.netUnits, 114.27);
  assert.equal(board.stats.wageredUnits, 29.5);
  assert.equal(board.series.length, 0);
  assert.equal(JSON.stringify(board.series).includes('2026-01-01'), false);
  assert.equal(board.stats.wins, 1);
  assert.equal(board.stats.pushes, 1);
  assert.equal(board.stats.voids, 1);
  assert.equal(board.stats.pending, 1);
  assert.equal(board.pending.length, 1);
  assert.equal(board.pending[0].potentialUnits, 0.91);
  assert.equal(board.graded.some((bet) => bet.status === 'void'), true);
  const payload = JSON.stringify(board);
  assert.equal(/opening|offset|baseline|yearStart/i.test(payload), false);
  for (const token of FORBIDDEN) {
    assert.equal(payload.includes(token), false, `leaked ${token}`);
  }
  assert.equal(payload.includes('570'), false);
  assert.equal(payload.includes('285'), false);
  assert.equal(payload.includes('Old manual sheet'), false);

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
    { lastSyncedAt: '2026-12-12T05:00:00.000Z' },
    new Date('2026-12-12T15:00:00.000Z')
  );
  assert.equal(lossBoard.stats.netUnits, 98);
  assert.equal(lossBoard.graded[0].netUnits, -2);
  assert.equal(lossBoard.series.length, 0);
  assert.equal(rangeChange(lossBoard.series), null);

  const carried = buildScoreboard(
    [
      ledger({
        id: 'june',
        bet_date: '2026-06-20',
        wager: 40,
        outcome: 'win',
        net_profit: 40,
        bet: 'June win',
      }),
      ledger({
        id: 'aug',
        bet_date: '2026-08-03',
        wager: 20,
        outcome: 'loss',
        net_profit: -20,
        bet: 'August loss',
      }),
    ],
    20,
    null,
    new Date('2026-12-12T15:00:00.000Z')
  );
  assert.equal(carried.stats.netUnits, 101);
  assert.equal(carried.graded.length, 2);
  assert.equal(carried.series.length, 1);
  assert.equal(carried.series[0].date, '2026-08-03');
  assert.equal(carried.series[0].dayUnits, -1);
  assert.equal(carried.series[0].cumulativeUnits, 101);
  assert.equal(JSON.stringify(carried).includes('2026-01-01'), false);
  assert.equal(JSON.stringify(carried).includes('2026-06-20'), true);

  const tracked = buildScoreboard(
    [
      ledger({
        id: 'live',
        bet_date: '2026-12-01',
        wager: 20,
        outcome: 'pending',
        bet: 'Chiefs -3',
        bet_type: 'Straight',
      }),
      ledger({
        id: 'fut-open',
        bet_date: '2026-12-02',
        wager: 40,
        outcome: 'pending',
        bet: 'Football Futures NFL Super Bowl',
        bet_type: 'Future/Prop',
      }),
      ledger({
        id: 'fut-copy',
        bet_date: '2026-12-03',
        wager: 20,
        outcome: 'pending',
        bet: 'Basketball Futures NBA title',
        bet_type: null,
      }),
      ledger({
        id: 'fut-win',
        bet_date: '2026-08-01',
        wager: 20,
        outcome: 'win',
        net_profit: 40,
        bet: 'Baseball Futures MLB World Series',
        bet_type: 'Future/Prop',
      }),
      ledger({
        id: 'straight-win',
        bet_date: '2026-08-02',
        wager: 20,
        outcome: 'win',
        net_profit: 20,
        bet: 'Packers ML',
        bet_type: 'Straight',
      }),
    ],
    20,
    null,
    new Date('2026-12-12T15:00:00.000Z')
  );
  assert.equal(tracked.pending.length, 1);
  assert.equal(tracked.pending[0].description, 'Chiefs -3');
  assert.equal(tracked.graded.length, 1);
  assert.equal(tracked.graded[0].description, 'Packers ML');
  assert.equal(tracked.stats.pending, 3);
  assert.equal(tracked.stats.wins, 2);
  assert.equal(tracked.stats.netUnits, 103);
  assert.equal(tracked.series[0]?.date, '2026-08-01');
  assert.equal(tracked.series[0]?.dayUnits, 2);
  assert.equal(tracked.series[0]?.cumulativeUnits, 102);
  assert.equal(tracked.series[tracked.series.length - 1]?.cumulativeUnits, 103);
  assert.equal(tracked.series.some((point) => point.date < '2026-08-01'), false);
  assert.equal(JSON.stringify(tracked.series).includes('2026-01-01'), false);
  const trackedPayload = JSON.stringify(tracked);
  assert.equal(trackedPayload.includes('Future'), false);
  assert.equal(trackedPayload.includes('Super Bowl'), false);
  assert.equal(/opening|offset|baseline|yearStart/i.test(trackedPayload), false);

  const kept = planBetusSync(
    [],
    [
      {
        ticketId: 'F1',
        date: '2026-08-01',
        description: 'Football Futures NFL Super Bowl',
        betType: 'Future/Prop',
        wager: 50,
        odds: '+800',
        status: 'pending',
      },
    ]
  );
  assert.equal(kept.inserted, 1);
  assert.equal(kept.skipped, 0);
  assert.equal(kept.actions[0].type, 'insert');
  if (kept.actions[0].type === 'insert') assert.equal(kept.actions[0].wager.betType, 'Future/Prop');

  const above = splitAtZero([
    { x: 0, value: 4 },
    { x: 10, value: 6 },
  ]);
  assert.equal(above.length, 1);
  assert.equal(above[0].positive, true);

  const cross = splitAtZero([
    { x: 0, value: -2 },
    { x: 10, value: 2 },
  ]);
  assert.equal(cross.length, 2);
  assert.equal(cross[0].positive, false);
  assert.equal(cross[0].points[cross[0].points.length - 1].value, 0);
  assert.equal(cross[0].points[cross[0].points.length - 1].x, 5);
  assert.equal(cross[1].positive, true);
  assert.equal(cross[1].points[0].value, 0);
  assert.equal(cross[1].points[1].value, 2);

  const down = splitAtZero([
    { x: 0, value: 2 },
    { x: 6, value: -4 },
  ]);
  assert.equal(down.length, 2);
  assert.equal(down[0].positive, true);
  assert.equal(down[0].points[1].value, 0);
  assert.equal(down[0].points[1].x, 2);
  assert.equal(down[1].positive, false);

  const touch = splitAtZero([
    { x: 0, value: 1 },
    { x: 2, value: 0 },
    { x: 4, value: -1 },
  ]);
  assert.equal(touch.length, 2);
  assert.equal(touch[0].positive, true);
  assert.equal(touch[1].positive, false);
  assert.equal(touch[1].points[0].value, 0);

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
