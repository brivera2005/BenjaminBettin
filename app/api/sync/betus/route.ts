import { NextResponse } from 'next/server';
import { commitBetusSync, listLedgerBets } from '@/lib/betusStore';
import { extractBetusWagers, planBetusSync, wagerLimit } from '@/lib/betusSync';
import { getBindings } from '@/lib/env';
import { bearerMatchesSecret } from '@/lib/secretMatch';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 1_500_000;

// The one-click bookmarklet runs on the BetUS site, so allow only that origin.
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': 'https://www.betus.com.pa',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
  Vary: 'Origin',
};

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: CORS_HEADERS });
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(request: Request) {
  const { SYNC_SECRET } = await getBindings();
  const auth = await bearerMatchesSecret(request.headers.get('authorization'), SYNC_SECRET);
  if (auth === 'unconfigured') {
    return json({ error: 'Sync is not configured' }, 503);
  }
  if (auth === 'unauthorized') {
    return json({ error: 'Unauthorized' }, 401);
  }

  const length = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(length) && length > MAX_BYTES) {
    return json({ error: 'Payload too large' }, 413);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid JSON' }, 400);
  }

  const wagers = extractBetusWagers(body);
  if (!wagers) {
    return json({ error: 'Expected a wagers array' }, 400);
  }
  if (wagers.length > wagerLimit()) {
    return json({ error: 'Too many wagers' }, 413);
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
    return json({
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
    return json({ error: 'Sync failed' }, 500);
  }
}
