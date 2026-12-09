import { classifyRequestSchema } from '@/server/domain/outreach-agent';
import { classifyInbound } from '@/server/services/outreachAgentService';
import {
	issues,
	json,
	readJson,
	refuseUnlessAgent,
} from '../../../_lib/agent-auth';

/**
 * POST /api/outreach/inbound/:id/classify — say what a received message is.
 * An opt-out writes a suppression, a human reply stops the org's follow-ups,
 * an auto-reply releases the follow-ups its arrival paused. It can never
 * remove a suppression, and a classification can't be changed here.
 */

export const dynamic = 'force-dynamic';

export async function POST(
	req: Request,
	ctx: { params: Promise<{ id: string }> },
) {
	const refused = refuseUnlessAgent(req);
	if (refused) return refused;

	const { id } = await ctx.params;
	if (!/^[A-Za-z0-9_-]{1,64}$/.test(id))
		return json({ error: 'Not found' }, 404);

	const parsed = classifyRequestSchema.safeParse(await readJson(req));
	if (!parsed.success) {
		return json(
			{ error: 'Invalid request', issues: issues(parsed.error) },
			400,
		);
	}
	try {
		const result = await classifyInbound(
			id,
			parsed.data.classification,
			parsed.data.note ?? null,
		);
		if (result.ok) {
			const { ok: _ok, ...body } = result;
			return json(body);
		}
		if (result.code === 'NOT_FOUND') return json({ error: 'Not found' }, 404);
		return json(
			{ error: 'Already classified', classification: result.classification },
			409,
		);
	} catch (err) {
		console.error('[outreach-agent] Classification failed:', err);
		return json({ error: 'Internal error' }, 500);
	}
}
