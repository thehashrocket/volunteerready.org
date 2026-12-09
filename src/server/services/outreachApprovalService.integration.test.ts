/**
 * Integration tests for the outreach approval service (#326).
 *
 * Uses real Postgres. Run with: pnpm test:integration
 *
 * The properties that only hold against a database: an edit after approval
 * sends the batch back, a removal keeps the approval, an approval against a
 * view that changed underneath it is refused, and every action leaves an
 * AuditLog row.
 */

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@/server/repositories/prisma';
import {
	createBatch,
	submitProspects,
} from '@/server/services/outreachAgentService';
import {
	approveOutreachBatch,
	editOutreachMessage,
	getOutreachBatch,
	holdOutreachBatch,
	rejectOutreachBatch,
	removeOutreachMessage,
} from '@/server/services/outreachApprovalService';
import { batchEntry, goodCopy, POSTAL } from '@/test/outreach-agent-fixtures';

const ORG = 'Zz Approval Integration';
const DOMAIN = 'zz-approval-integration.example';
// Wed Dec 9 2026, 8 AM Pacific; the window below is the next morning.
const NOW = new Date('2026-12-09T16:00:00Z');
const WINDOW = { date: '2026-12-10', start: '09:00', end: '10:00' };
const CONFIG = {
	postalAddress: POSTAL,
	acceptingTracks: new Set(['YOUTH', 'ANIMAL_WELFARE', 'FOOD_BANK'] as const),
};

let admin: { userId: string };

beforeAll(async () => {
	const user = await prisma.user.create({
		data: { email: `approver@${DOMAIN}`, name: 'Approver' },
	});
	admin = { userId: user.id };
});

afterEach(async () => {
	const prospects = await prisma.outreachProspect.findMany({
		where: { orgName: { startsWith: ORG } },
		select: { id: true },
	});
	const ids = prospects.map((p) => p.id);
	const batches = await prisma.outreachMessage.findMany({
		where: { prospectId: { in: ids } },
		select: { batchId: true },
	});
	await prisma.outreachMessage.deleteMany({
		where: { prospectId: { in: ids } },
	});
	await prisma.outreachBatch.deleteMany({
		where: { id: { in: batches.map((b) => b.batchId) } },
	});
	await prisma.outreachProspect.deleteMany({ where: { id: { in: ids } } });
	await prisma.auditLog.deleteMany({
		where: {
			OR: [
				{ actorId: admin.userId },
				{ metadata: { path: ['via'], equals: 'OUTREACH_AGENT_API' } },
			],
		},
	});
});

afterAll(async () => {
	await prisma.user.delete({ where: { id: admin.userId } });
});

async function draftBatch(names: string[]) {
	const ids: string[] = [];
	for (const name of names) {
		const [r] = await submitProspects([
			{
				track: 'ANIMAL_WELFARE',
				orgName: `${ORG} ${name}`,
				state: 'CA',
				email: `info@${name.toLowerCase()}.${DOMAIN}`,
				evidence: [{ url: `https://${name.toLowerCase()}.${DOMAIN}/` }],
			},
		]);
		ids.push(r.id as string);
	}
	const result = await createBatch(
		{
			track: 'ANIMAL_WELFARE',
			entries: ids.map((id) => batchEntry(id, 'ANIMAL_WELFARE')),
		},
		CONFIG,
	);
	if (!result.ok) throw new Error('batch refused');
	return { batchId: result.batchId, prospectIds: ids };
}

async function approve(batchId: string) {
	const view = await getOutreachBatch(batchId, NOW);
	return approveOutreachBatch(
		{ batchId, ...WINDOW, expectedHash: view.currentHash },
		admin,
		POSTAL,
		NOW,
	);
}

describe('approval', () => {
	it('approves with a window, schedules the T1s and records who', async () => {
		const { batchId } = await draftBatch(['Alpha']);
		const { approvalHash } = await approve(batchId);

		const batch = await prisma.outreachBatch.findUniqueOrThrow({
			where: { id: batchId },
			include: { messages: true },
		});
		expect(batch).toMatchObject({
			status: 'APPROVED',
			approvedById: admin.userId,
			approvalHash,
			windowStart: new Date('2026-12-10T17:00:00Z'),
			windowEnd: new Date('2026-12-10T18:00:00Z'),
		});
		const t1 = batch.messages.find((m) => m.touch === 'T1');
		expect(t1).toMatchObject({
			status: 'APPROVED',
			scheduledFor: new Date('2026-12-10T17:00:00Z'),
		});
		expect(
			batch.messages
				.filter((m) => m.touch !== 'T1')
				.every((m) => m.status === 'APPROVED' && m.scheduledFor === null),
		).toBe(true);

		const audit = await prisma.auditLog.findFirst({
			where: { action: 'OUTREACH_BATCH_APPROVED', entityId: batchId },
		});
		expect(audit?.actorId).toBe(admin.userId);
		expect((await getOutreachBatch(batchId, NOW)).approvalMatches).toBe(true);
	});

	it('refuses an approval against a batch that changed since it was read', async () => {
		const { batchId } = await draftBatch(['Beta']);
		const stale = await getOutreachBatch(batchId, NOW);
		const fu1 = stale.messages.find((m) => m.touch === 'FU1');
		await editOutreachMessage(
			{
				messageId: fu1?.id as string,
				...goodCopy('FU1', { subject: 'New subject' }),
			},
			admin,
			POSTAL,
		);
		await expect(
			approveOutreachBatch(
				{ batchId, ...WINDOW, expectedHash: stale.currentHash },
				admin,
				POSTAL,
				NOW,
			),
		).rejects.toMatchObject({ code: 'CONFLICT' });
		expect(
			(await prisma.outreachBatch.findUniqueOrThrow({ where: { id: batchId } }))
				.status,
		).toBe('PENDING_APPROVAL');
	});

	it('refuses a window the sender never runs in', async () => {
		const { batchId } = await draftBatch(['Gamma']);
		const view = await getOutreachBatch(batchId, NOW);
		await expect(
			approveOutreachBatch(
				{
					batchId,
					date: '2026-12-12',
					start: '09:00',
					end: '10:00',
					expectedHash: view.currentHash,
				},
				admin,
				POSTAL,
				NOW,
			),
		).rejects.toMatchObject({ code: 'BAD_REQUEST' });
	});
});

describe('editing and removing', () => {
	it('an edit after approval sends the batch back to PENDING_APPROVAL', async () => {
		const { batchId } = await draftBatch(['Delta']);
		await approve(batchId);
		const view = await getOutreachBatch(batchId, NOW);
		const t1 = view.messages.find((m) => m.touch === 'T1');
		await editOutreachMessage(
			{ messageId: t1?.id as string, ...goodCopy('T1', { subject: 'Edited' }) },
			admin,
			POSTAL,
		);

		const after = await getOutreachBatch(batchId, NOW);
		expect(after.status).toBe('PENDING_APPROVAL');
		expect(after.approvalMatches).toBe(false);
		expect(after.messages.find((m) => m.id === t1?.id)?.subject).toBe('Edited');
		expect(
			await prisma.auditLog.count({
				where: { action: 'OUTREACH_MESSAGE_EDITED', entityId: t1?.id },
			}),
		).toBe(1);

		// And it can be approved again.
		await approve(batchId);
		expect((await getOutreachBatch(batchId, NOW)).approvalMatches).toBe(true);
	});

	it('refuses an edit that fails the copy check, and changes nothing', async () => {
		const { batchId } = await draftBatch(['Epsilon']);
		await approve(batchId);
		const view = await getOutreachBatch(batchId, NOW);
		const t1 = view.messages.find((m) => m.touch === 'T1');
		await expect(
			editOutreachMessage(
				{
					messageId: t1?.id as string,
					...goodCopy('T1', { text: 'No footer' }),
				},
				admin,
				POSTAL,
			),
		).rejects.toMatchObject({ code: 'BAD_REQUEST' });
		expect((await getOutreachBatch(batchId, NOW)).status).toBe('APPROVED');
	});

	it('removing a T1 takes its follow-ups and parks the prospect, and the approval stands', async () => {
		const { batchId, prospectIds } = await draftBatch(['Zeta', 'Eta']);
		await approve(batchId);
		const view = await getOutreachBatch(batchId, NOW);
		const zetaT1 = view.messages.find(
			(m) => m.touch === 'T1' && m.prospect.id === prospectIds[0],
		);
		const { removed } = await removeOutreachMessage(
			{ messageId: zetaT1?.id as string, reason: 'not a fit' },
			admin,
		);
		expect(removed).toBe(3);

		const after = await getOutreachBatch(batchId, NOW);
		expect(after.status).toBe('APPROVED');
		expect(after.approvalMatches).toBe(true);
		const zeta = after.messages.filter((m) => m.prospect.id === prospectIds[0]);
		expect(
			zeta.every(
				(m) =>
					m.status === 'SKIPPED' &&
					m.skipReason === 'REMOVED_BY_APPROVER: not a fit',
			),
		).toBe(true);
		const eta = after.messages.filter((m) => m.prospect.id === prospectIds[1]);
		expect(eta.every((m) => m.status === 'APPROVED')).toBe(true);
		const p = await prisma.outreachProspect.findUniqueOrThrow({
			where: { id: prospectIds[0] },
		});
		expect(p.status).toBe('MANUAL_REVIEW');
	});
});

describe('reject and hold', () => {
	it('reject returns the prospects so the agent can draft them again', async () => {
		const { batchId, prospectIds } = await draftBatch(['Theta']);
		await rejectOutreachBatch({ batchId, note: 'Too salesy' }, admin);
		const batch = await prisma.outreachBatch.findUniqueOrThrow({
			where: { id: batchId },
		});
		expect(batch).toMatchObject({
			status: 'REJECTED',
			reviewNote: 'Too salesy',
		});
		const p = await prisma.outreachProspect.findUniqueOrThrow({
			where: { id: prospectIds[0] },
		});
		expect(p.status).toBe('NEW');

		const redraft = await createBatch(
			{
				track: 'ANIMAL_WELFARE',
				entries: [batchEntry(prospectIds[0], 'ANIMAL_WELFARE')],
			},
			CONFIG,
		);
		expect(redraft.ok).toBe(true);
	});

	it('refuses to reject once anything went out; hold, then re-approve', async () => {
		const { batchId } = await draftBatch(['Iota']);
		await approve(batchId);
		await prisma.outreachMessage.updateMany({
			where: { batchId, touch: 'T1' },
			data: { status: 'SENT', sentAt: new Date('2026-12-10T17:05:00Z') },
		});
		await prisma.outreachBatch.update({
			where: { id: batchId },
			data: { status: 'SENT' },
		});

		await expect(
			rejectOutreachBatch({ batchId, note: 'x' }, admin),
		).rejects.toMatchObject({
			code: 'PRECONDITION_FAILED',
		});
		await holdOutreachBatch({ batchId, reason: 'They called us' }, admin);
		expect(
			(await prisma.outreachBatch.findUniqueOrThrow({ where: { id: batchId } }))
				.status,
		).toBe('HELD');

		await approve(batchId);
		const batch = await prisma.outreachBatch.findUniqueOrThrow({
			where: { id: batchId },
		});
		expect(batch).toMatchObject({ status: 'APPROVED', heldReason: null });
		expect(
			await prisma.auditLog.count({
				where: { action: 'OUTREACH_BATCH_REAPPROVED', entityId: batchId },
			}),
		).toBe(1);
	});
});
