import { prospectsRequestSchema } from '@/server/domain/outreach-agent';
import { submitProspects } from '@/server/services/outreachAgentService';
import { issues, json, readJson, refuseUnlessAgent } from '../_lib/agent-auth';

/**
 * POST /api/outreach/prospects — upsert researched prospects with evidence.
 * Dedupes by org key, then domain, then address, across every track. Never
 * changes a prospect's status; see `submitProspects()`.
 */

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
	const refused = refuseUnlessAgent(req);
	if (refused) return refused;

	const parsed = prospectsRequestSchema.safeParse(await readJson(req));
	if (!parsed.success) {
		return json(
			{ error: 'Invalid request', issues: issues(parsed.error) },
			400,
		);
	}
	try {
		return json({ results: await submitProspects(parsed.data.prospects) });
	} catch (err) {
		console.error('[outreach-agent] Prospect submission failed:', err);
		return json({ error: 'Internal error' }, 500);
	}
}
