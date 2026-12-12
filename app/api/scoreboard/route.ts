import { NextResponse } from 'next/server';
import { getPublicScoreboard } from '@/lib/scoreboard';

export const dynamic = 'force-dynamic';

export async function GET() {
  const board = await getPublicScoreboard();
  return NextResponse.json(board, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
