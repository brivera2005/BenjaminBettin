# Benjamin Bettin'

**Live board:** [benjaminbettin.edgerushodds.com](https://benjaminbettin.edgerushodds.com)  
**workers.dev:** [benjamin-bettin.brivera2005.workers.dev](https://benjamin-bettin.brivera2005.workers.dev)

Public, read-only betting scoreboard. The page and `GET /api/scoreboard` show units, record, and running results. They never return ledger dollar amounts.

The header toggle switches **Units**, **$10/u**, **$100/u**, and **$1,000/u**. Dollar views multiply units by that amount for display. They are not the book balance.

---

## Scoreboard

- Hero: net units, record (W-L-P), win %, ROI, total wagered, last synced time
- Running chart for the full history, with All, YTD, 30D, and 7D
- Live section for open straight, parlay, and teaser tickets. Futures stay in the record and running total, and are left off the ticket list.
- Graded feed with search and win / loss / push / void filters
- Dark, mobile-friendly, no sign-in required to view

The public board shows BetUS rows only. Older manual rows stay in `bet_log` and are not deleted. BetUS sync upserts by ticket id and links a matching manual row (same date, stake, and price) instead of inserting a second copy. Once linked, that row is BetUS and appears on the board.

## Stack

| Layer | Tech |
|-------|------|
| Web | Next.js 16, React 19, Tailwind 4 |
| Host | Cloudflare Workers + D1 (`benjamin-bettin-db`) |
| Ingest | `POST /api/sync/betus` with `Authorization: Bearer $SYNC_SECRET` |
| Legacy edits | Google sign-in, still required for mutation routes |

## Sync payload

```bash
curl -X POST "$APP_URL/api/sync/betus" \
  -H "Authorization: Bearer $SYNC_SECRET" \
  -H "Content-Type: application/json" \
  -d '{
    "wagers": [{
      "ticketId": "10001",
      "placedAt": "2026-12-11T23:10:00Z",
      "description": "Chiefs -3.5",
      "sport": "NFL",
      "betType": "spread",
      "wager": 40,
      "odds": "-110",
      "status": "pending",
      "potentialWin": 36.36
    }]
  }'
```

`status` is `pending`, `win`, `loss`, `push`, or `void`. Send `netProfit` or `payout` when the ticket grades. The same `ticketId` updates the row in place.

Ledger unit size defaults to 20 and can be overridden with the `UNIT_SIZE` var. That conversion stays on the server.

## Local

```bash
npm install
cp .env.example .env.local
npm run db:migrate:local
npm run preview
```

## Deploy

```bash
npx wrangler secret put SYNC_SECRET
npm run db:migrate:remote
npm run deploy
```

The Worker keeps its D1 and Assets bindings and answers on both the custom domain and workers.dev.

Legacy mutation routes (`POST /api/bets`, grade, settings) stay behind the existing Google session. The public board does not use them.

## Android

The installed shell still loads the workers.dev URL. See [docs/ANDROID.md](docs/ANDROID.md).

## License

Private.
