import { NextResponse } from 'next/server';
import { commitBetusSync, listLedgerBets } from '@/lib/betusStore';
import { extractBetusWagers, planBetusSync, wagerLimit } from '@/lib/betusSync';
import { getBindings } from '@/lib/env';
import { bearerMatchesSecret } from '@/lib/secretMatch';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 1_500_000;

export async function POST(request: Request) {
  const { SYNC_SECRET } = await getBindings();
  const auth = await bearerMatchesSecret(request.headers.get('authorization'), SYNC_SECRET);
  if (auth === 'unconfigured') {
    return NextResponse.json({ error: 'Sync is not configured' }, { status: 503 });
  }
  if (auth === 'unauthorized') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const length = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(length) && length > MAX_BYTES) {
    return NextResponse.json({ error: 'Payload too large' }, { status: 413 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
  }

  const wagers = extractBetusWagers(body);
  if (!wagers) {
    return NextResponse.json({ error: 'Expected a wagers array' }, { status: 400 });
  }
  if (wagers.length > wagerLimit()) {
    return NextResponse.json({ error: 'Too many wagers' }, { status: 413 });
  }

  try {
    const existing = await listLedgerBets();
    const plan = planBetusSync(existing, wagers);
    const lastSyncedAt = new Date().toISOString();
    await commitBetusSync(plan, lastSyncedAt);
    console.log(
      JSON.stringify({
        event: 'betus_sync',
        received: plan.received,
        inserted: plan.inserted,
        updated: plan.updated,
        linked: plan.linked,
        skipped: plan.skipped,
      })
    );
    return NextResponse.json({
      ok: true,
      received: plan.received,
      inserted: plan.inserted,
      updated: plan.updated,
      linked: plan.linked,
      skipped: plan.skipped,
      lastSyncedAt,
    });
  } catch (err) {
    console.error(
      JSON.stringify({
        event: 'betus_sync_failed',
        message: err instanceof Error ? err.message : 'unknown',
      })
    );
    return NextResponse.json({ error: 'Sync failed' }, { status: 500 });
  }
}
