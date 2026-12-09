import { parseStatusQuery } from '@/server/domain/outreach-agent';
import { statusFeed } from '@/server/services/outreachAgentService';
import { json, refuseUnlessAgent } from '../_lib/agent-auth';

/**
 * GET /api/outreach/status?since=<ISO>[&kind=<list>&afterId=<id>][&limit=200]
 *
 * Prospects, batches, messages, suppressions and inbound mail changed since
 * `since`, oldest first. A truncated list comes back with a `nextCursors`
 * entry; page it with `kind` and `afterId`. Read-only. See `statusFeed()` for
 * how to poll without missing rows.
 */

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
	const refused = refuseUnlessAgent(req);
	if (refused) return refused;

	const query = parseStatusQuery(new URL(req.url).searchParams);
	if (!query) return json({ error: 'Invalid query' }, 400);
	try {
		return json(await statusFeed(query));
	} catch (err) {
		console.error('[outreach-agent] Status feed failed:', err);
		return json({ error: 'Internal error' }, 500);
	}
}
