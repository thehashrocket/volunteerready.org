import {
	batchRequestSchema,
	parseAcceptingTracks,
} from '@/server/domain/outreach-agent';
import { createBatch } from '@/server/services/outreachAgentService';
import { issues, json, readJson, refuseUnlessAgent } from '../_lib/agent-auth';

/**
 * POST /api/outreach/batches — draft a batch for approval: prospect ids plus
 * the copy for every touch their track sends. Creates a PENDING_APPROVAL batch
 * or refuses with every reason at once (422). It can't approve the batch or
 * set its window; a person does that on the approval page.
 */

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
	const refused = refuseUnlessAgent(req);
	if (refused) return refused;

	// The copy check needs the footer address; without it nothing can pass.
	const postalAddress = process.env.OUTREACH_POSTAL_ADDRESS?.trim();
	if (!postalAddress) return json({ error: 'Not configured' }, 503);

	const parsed = batchRequestSchema.safeParse(await readJson(req));
	if (!parsed.success) {
		return json(
			{ error: 'Invalid request', issues: issues(parsed.error) },
			400,
		);
	}
	try {
		const result = await createBatch(parsed.data, {
			postalAddress,
			acceptingTracks: parseAcceptingTracks(
				process.env.OUTREACH_NEW_BATCH_TRACKS,
			),
		});
		if (result.ok) {
			return json(
				{
					batchId: result.batchId,
					status: 'PENDING_APPROVAL',
					messageCount: result.messageCount,
				},
				201,
			);
		}
		if (result.code === 'REFUSED') {
			return json({ error: 'Batch refused', refusals: result.refusals }, 422);
		}
		return json(
			{
				error: 'A prospect changed while the batch was created; resubmit',
				prospectId: result.prospectId,
			},
			409,
		);
	} catch (err) {
		console.error('[outreach-agent] Batch creation failed:', err);
		return json({ error: 'Internal error' }, 500);
	}
}
