import { NextResponse } from 'next/server';
import { bearerTokenMatches } from '@/server/domain/resend-webhook';
import {
	listOutreachFeed,
	parseOutreachFeedQuery,
} from '@/server/services/resendWebhookService';

/**
 * Deliverability feed for the outreach agent (Hermes).
 *
 *   GET /api/resend/events?since=<ISO>[&afterId=<id>][&types=COMPLAINED,BOUNCED][&limit=200]
 *   Authorization: Bearer <OUTREACH_EVENTS_TOKEN>
 *
 * Returns webhook-recorded DELIVERED/BOUNCED/COMPLAINED events after the cursor,
 * oldest first, plus `latestEventAt` as a liveness signal. Read-only.
 *
 * The token travels in a header, never the query string, so it stays out of
 * access logs and the Sentry URL scrubber has nothing to catch.
 */

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
	const expected = process.env.OUTREACH_EVENTS_TOKEN;
	if (!expected) {
		return NextResponse.json({ error: 'Not configured' }, { status: 503 });
	}
	if (!bearerTokenMatches(req.headers.get('authorization'), expected)) {
		return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
	}

	const query = parseOutreachFeedQuery(new URL(req.url).searchParams);
	if (!query) {
		return NextResponse.json({ error: 'Invalid query' }, { status: 400 });
	}

	try {
		return NextResponse.json(await listOutreachFeed(query), {
			headers: { 'Cache-Control': 'no-store' },
		});
	} catch (err) {
		console.error('[resend-events] Query failed:', err);
		return NextResponse.json({ error: 'Internal error' }, { status: 500 });
	}
}
