/**
 * Integration tests for the outreach agent service (#325).
 *
 * Uses real Postgres. Run with: pnpm test:integration
 *
 * What only a database proves: the batch write is all-or-nothing, a prospect
 * that moved in between rolls it back, a rejected batch's drafts make way for
 * a new one, and a classification's effects land together and only once.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { ProspectMovedError } from '@/server/domain/outreach-agent';
import { createAgentBatch } from '@/server/repositories/outreachAgentRepo';
import { prisma } from '@/server/repositories/prisma';
import {
	classifyInbound,
	createBatch,
	statusFeed,
	submitProspects,
} from '@/server/services/outreachAgentService';
import { batchEntry, POSTAL } from '@/test/outreach-agent-fixtures';

const ORG = 'Zz Agent Integration';
const DOMAIN = 'zz-agent-integration.example';
const CONFIG = {
	postalAddress: POSTAL,
	acceptingTracks: new Set(['YOUTH', 'ANIMAL_WELFARE', 'FOOD_BANK'] as const),
};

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
	await prisma.outreachInboundMessage.deleteMany({
		where: { resendReceivingId: { startsWith: 'zz-agent-' } },
	});
	await prisma.outreachSuppression.deleteMany({
		where: {
			OR: [{ prospectId: { in: ids } }, { email: { endsWith: `@${DOMAIN}` } }],
		},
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
			action: { in: ['OUTREACH_BATCH_CREATED', 'OUTREACH_INBOUND_CLASSIFIED'] },
			metadata: { path: ['via'], equals: 'OUTREACH_AGENT_API' },
		},
	});
});

function submission(name: string, extra: Record<string, unknown> = {}) {
	return {
		track: 'ANIMAL_WELFARE' as const,
		orgName: `${ORG} ${name}`,
		state: 'CA',
		website: `https://${name.toLowerCase()}.${DOMAIN}/`,
		email: `info@${name.toLowerCase()}.${DOMAIN}`,
		evidence: [{ url: `https://${name.toLowerCase()}.${DOMAIN}/volunteer` }],
		...extra,
	};
}

async function seedProspect(name: string): Promise<string> {
	const [r] = await submitProspects([submission(name)]);
	if (!r.id) throw new Error('seed failed');
	return r.id;
}

describe('submitProspects', () => {
	it('creates once, then refreshes research and dedupes a renamed org by domain', async () => {
		const [created] = await submitProspects([submission('Alpha')]);
		expect(created.outcome).toBe('created');

		const [again] = await submitProspects([
			submission('Alpha', {
				orgName: `${ORG} Alpha Animal Rescue Inc`,
				contactName: 'Pat',
			}),
		]);
		expect(again).toMatchObject({
			id: created.id,
			outcome: 'updated',
			matchedBy: 'domain',
		});

		const row = await prisma.outreachProspect.findUniqueOrThrow({
			where: { id: created.id as string },
		});
		expect(row.orgName).toBe(`${ORG} Alpha`);
		expect(row.contactName).toBe('Pat');
		expect(row.status).toBe('NEW');
	});

	it('writes nothing for a suppressed org', async () => {
		await prisma.outreachSuppression.create({
			data: { email: `info@beta.${DOMAIN}`, reason: 'DNC', source: 'test' },
		});
		const [r] = await submitProspects([submission('Beta')]);
		expect(r.outcome).toBe('suppressed');
		expect(
			await prisma.outreachProspect.count({
				where: { orgName: `${ORG} Beta` },
			}),
		).toBe(0);
	});
});

describe('createBatch', () => {
	it('creates the batch, its drafts and queues the prospect in one go', async () => {
		const id = await seedProspect('Gamma');
		const result = await createBatch(
			{ track: 'ANIMAL_WELFARE', entries: [batchEntry(id, 'ANIMAL_WELFARE')] },
			CONFIG,
		);
		expect(result).toMatchObject({ ok: true, messageCount: 3 });
		if (!result.ok) return;

		const batch = await prisma.outreachBatch.findUniqueOrThrow({
			where: { id: result.batchId },
			include: { messages: true },
		});
		expect(batch).toMatchObject({
			status: 'PENDING_APPROVAL',
			source: 'AGENT',
			windowStart: null,
			approvedAt: null,
		});
		expect(batch.messages.map((m) => [m.touch, m.status])).toEqual(
			expect.arrayContaining([
				['T1', 'DRAFT'],
				['FU1', 'DRAFT'],
				['FU2', 'DRAFT'],
			]),
		);
		const p = await prisma.outreachProspect.findUniqueOrThrow({
			where: { id },
		});
		expect(p.status).toBe('QUEUED');

		// A second batch for the same org is refused, not duplicated.
		const second = await createBatch(
			{ track: 'ANIMAL_WELFARE', entries: [batchEntry(id, 'ANIMAL_WELFARE')] },
			CONFIG,
		);
		expect(second).toMatchObject({ ok: false, code: 'REFUSED' });
	});

	it('rolls back the whole batch when one prospect moved in between', async () => {
		const a = await seedProspect('Delta');
		const b = await seedProspect('Epsilon');
		// b was read as NEW, then queued elsewhere before this write.
		await prisma.outreachProspect.update({
			where: { id: b },
			data: { status: 'QUEUED' },
		});
		const write = createAgentBatch({
			track: 'ANIMAL_WELFARE',
			prospects: [
				{ id: a, status: 'NEW' },
				{ id: b, status: 'NEW' },
			],
			replaceMessageIds: [],
			messages: [],
			audit: {
				action: 'OUTREACH_BATCH_CREATED',
				entityType: 'OutreachBatch',
				metadata: { via: 'OUTREACH_AGENT_API' },
			},
		});
		await expect(write).rejects.toBeInstanceOf(ProspectMovedError);
		const pa = await prisma.outreachProspect.findUniqueOrThrow({
			where: { id: a },
		});
		expect(pa.status).toBe('NEW');
	});

	it('redrafts a prospect whose batch was rejected', async () => {
		const id = await seedProspect('Zeta');
		const first = await createBatch(
			{ track: 'ANIMAL_WELFARE', entries: [batchEntry(id, 'ANIMAL_WELFARE')] },
			CONFIG,
		);
		if (!first.ok) throw new Error('first batch refused');
		// What the approval page's reject does (PR 4): batch REJECTED, prospect back to NEW.
		await prisma.outreachBatch.update({
			where: { id: first.batchId },
			data: { status: 'REJECTED' },
		});
		await prisma.outreachProspect.update({
			where: { id },
			data: { status: 'NEW' },
		});

		const second = await createBatch(
			{ track: 'ANIMAL_WELFARE', entries: [batchEntry(id, 'ANIMAL_WELFARE')] },
			CONFIG,
		);
		expect(second.ok).toBe(true);
		const messages = await prisma.outreachMessage.findMany({
			where: { prospectId: id },
		});
		expect(messages).toHaveLength(3);
		expect(new Set(messages.map((m) => m.batchId))).toEqual(
			new Set([second.ok && second.batchId]),
		);
	});
});

describe('classifyInbound', () => {
	async function sentProspect(name: string) {
		const id = await seedProspect(name);
		const result = await createBatch(
			{ track: 'ANIMAL_WELFARE', entries: [batchEntry(id, 'ANIMAL_WELFARE')] },
			CONFIG,
		);
		if (!result.ok) throw new Error('batch refused');
		await prisma.outreachProspect.update({
			where: { id },
			data: { status: 'CONTACTED' },
		});
		await prisma.outreachMessage.updateMany({
			where: { prospectId: id, touch: 'T1' },
			data: { status: 'SENT' },
		});
		await prisma.outreachMessage.updateMany({
			where: { prospectId: id, touch: { not: 'T1' } },
			data: {
				status: 'SCHEDULED',
				scheduledFor: new Date('2026-12-20T17:00:00Z'),
			},
		});
		const inbound = await prisma.outreachInboundMessage.create({
			data: {
				resendReceivingId: `zz-agent-${name}`,
				fromEmail: `director@${name.toLowerCase()}.${DOMAIN}`,
				subject: 'Re: hi',
				receivedAt: new Date(),
				prospectId: id,
				matchKind: 'DOMAIN',
			},
		});
		return { prospectId: id, inboundId: inbound.id };
	}

	it('an opt-out suppresses, opts out and skips the follow-ups, once', async () => {
		const { prospectId, inboundId } = await sentProspect('Eta');
		const r = await classifyInbound(inboundId, 'OPT_OUT', null);
		expect(r).toMatchObject({
			ok: true,
			changed: true,
			suppressed: true,
			followUpsSkipped: 2,
		});

		const p = await prisma.outreachProspect.findUniqueOrThrow({
			where: { id: prospectId },
		});
		expect(p.status).toBe('OPTED_OUT');
		const msgs = await prisma.outreachMessage.findMany({
			where: { prospectId },
			orderBy: { touch: 'asc' },
		});
		expect(msgs.map((m) => m.status).sort()).toEqual([
			'SENT',
			'SKIPPED',
			'SKIPPED',
		]);
		const s = await prisma.outreachSuppression.findMany({
			where: { prospectId },
		});
		expect(s).toHaveLength(1);
		expect(s[0]).toMatchObject({
			reason: 'OPT_OUT',
			source: 'agent',
			orgKey: p.orgKey,
		});

		// Again: a no-op. Something else: refused.
		expect(await classifyInbound(inboundId, 'OPT_OUT', null)).toMatchObject({
			ok: true,
			changed: false,
		});
		expect(await classifyInbound(inboundId, 'AUTO_REPLY', null)).toMatchObject({
			ok: false,
			code: 'ALREADY_CLASSIFIED',
		});
		expect(
			await prisma.outreachSuppression.count({ where: { prospectId } }),
		).toBe(1);
	});

	it('an auto-reply releases the follow-ups this message paused, and no others', async () => {
		const { prospectId, inboundId } = await sentProspect('Theta');
		await prisma.outreachMessage.updateMany({
			where: { prospectId, touch: 'FU1' },
			data: { status: 'HELD', skipReason: `PAUSED_BY_REPLY:${inboundId}` },
		});
		await prisma.outreachMessage.updateMany({
			where: { prospectId, touch: 'FU2' },
			data: {
				status: 'HELD',
				skipReason: 'PAUSED_BY_REPLY:some-other-inbound',
			},
		});
		const r = await classifyInbound(inboundId, 'AUTO_REPLY', null);
		expect(r).toMatchObject({
			ok: true,
			followUpsReleased: 1,
			suppressed: false,
		});
		const fu = await prisma.outreachMessage.findMany({
			where: { prospectId, touch: { not: 'T1' } },
		});
		const byTouch = Object.fromEntries(
			fu.map((m) => [m.touch, [m.status, m.skipReason]]),
		);
		expect(byTouch.FU1).toEqual(['SCHEDULED', null]);
		expect(byTouch.FU2).toEqual(['HELD', 'PAUSED_BY_REPLY:some-other-inbound']);
	});
});

describe('statusFeed', () => {
	it('pages a list without skipping rows that share an updatedAt', async () => {
		const ids = await Promise.all(
			['Iota', 'Kappa', 'Lambda'].map(seedProspect),
		);
		const t = new Date('2030-01-01T00:00:00Z');
		await prisma.$executeRaw`UPDATE "OutreachProspect" SET "updatedAt" = ${t} WHERE id = ANY(${ids})`;

		const seen: string[] = [];
		let cursor: { since: string; afterId: string } | undefined = {
			since: t.toISOString(),
			afterId: '',
		};
		let first = true;
		while (cursor) {
			const page = (await statusFeed({
				since: new Date(cursor.since),
				afterId: first ? null : cursor.afterId,
				kind: 'prospects',
				limit: 2,
			})) as {
				prospects: { id: string }[];
				nextCursors: { prospects?: { since: string; afterId: string } };
			};
			first = false;
			seen.push(...page.prospects.map((p) => p.id));
			cursor = page.nextCursors.prospects;
		}
		expect(seen.sort()).toEqual([...ids].sort());
	});
});
