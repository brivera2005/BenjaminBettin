import { NextResponse } from 'next/server';
import { getSessionUserId } from '@/lib/auth';
import { createBet } from '@/lib/db';
import { getPublicScoreboard } from '@/lib/scoreboard';
import type { BetInput } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  const board = await getPublicScoreboard();
  const bets = [...board.pending, ...board.graded].sort((a, b) => {
    const byDate = b.date.localeCompare(a.date);
    return byDate !== 0 ? byDate : b.id.localeCompare(a.id);
  });
  return NextResponse.json(
    { ready: board.ready, bets },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await request.json()) as BetInput;
  const bet = await createBet(userId, body);
  return NextResponse.json({ bet }, { status: 201 });
}
