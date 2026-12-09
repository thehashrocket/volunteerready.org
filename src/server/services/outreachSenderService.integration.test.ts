/**
 * Integration tests for the outreach sender (#328).
 *
 * Uses real Postgres. Run with: pnpm test:integration
 *
 * Resend is a fake: `send` records what would have gone out. What only holds
 * against a database: two overlapping runs send a message once, every gate
 * that stops a send leaves the row HELD or SKIPPED with its reason, the
 * complaint brake reads webhook events and stops everything, and a sent T1
 * dates its follow-up.
 */

import {
	afterAll,
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from 'vitest';
import type { OutreachEmail } from '@/server/lib/outreach-email';
import { outreachUnsubscribeToken } from '@/server/lib/outreach-unsubscribe-token';
import { prisma } from '@/server/repositories/prisma';
import {
	createBatch,
	submitProspects,
} from '@/server/services/outreachAgentService';
import {
	acknowledgeOutreachComplaint,
	approveOutreachBatch,
	getOutreachBatch,
} from '@/server/services/outreachApprovalService';
import {
	runOutreachSend,
	type SenderDeps,
} from '@/server/services/outreachSenderService';
import { unsubscribeFromOutreach } from '@/server/services/outreachUnsubscribeService';
import { batchEntry, POSTAL } from '@/test/outreach-agent-fixtures';

const ORG = 'Zz Sender Integration';
const DOMAIN = 'zz-sender-integration.example';
const APPROVED_AT = new Date('2026-12-09T16:00:00Z');
// The batch window: Thursday 2026-12-10, 9:00–10:00 Pacific (17:00–18:00Z).
const IN_WINDOW = new Date('2026-12-10T17:59:00Z');
const WINDOW_CLOSED = new Date('2026-12-10T18:00:00Z');
// Animal welfare FU1: five business days later, at the window's 9:00.
const FU1_DUE = new Date('2026-12-17T17:00:00Z');
const SECRET = 'sender-integration-secret';
const CONFIG = {
	sendingEnabled: true,
	from: 'Jason <jason@hello.volunteerready.org>',
	replyTo: 'jason@volunteerready.org',
	unsubscribeSecret: SECRET,
};

let admin: { userId: string };
let sends: OutreachEmail[];
let alerts: { title: string; lines: string[] }[];
let runIds: string[];

function deps(now: Date, overrides: Partial<SenderDeps> = {}): SenderDeps {
	return {
		now: () => now,
		config: CONFIG,
		send: async (email) => {
			sends.push(email);
			return `zz-re-${sends.length}-${Math.random().toString(36).slice(2)}`;
		},
		deliveredId: async (resendId) => `<${resendId}@delivered.example>`,
		alert: async (a) => {
			alerts.push(a);
		},
		...overrides,
	};
}

async function run(now: Date, overrides: Partial<SenderDeps> = {}) {
	const summary = await runOutreachSend(deps(now, overrides));
	runIds.push(summary.runId);
	return summary;
}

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
	await prisma.emailEvent.deleteMany({ where: { to: { endsWith: DOMAIN } } });
	await prisma.outreachInboundMessage.deleteMany({
		where: { resendReceivingId: { startsWith: 'zz-snd-' } },
	});
	await prisma.outreachSuppression.deleteMany({
		where: {
			OR: [{ prospectId: { in: ids } }, { email: { endsWith: DOMAIN } }],
		},
	});
	await prisma.outreachMessage.deleteMany({
		where: { prospectId: { in: ids } },
	});
	await prisma.outreachBatch.deleteMany({
		where: { id: { in: batches.map((b) => b.batchId) } },
	});
	await prisma.outreachProspect.deleteMany({ where: { id: { in: ids } } });
	await prisma.outreachSendRun.deleteMany({ where: { id: { in: runIds } } });
	await prisma.auditLog.deleteMany({
		where: {
			OR: [
				{ actorId: admin.userId },
				{ entityId: { in: ids } },
				{ metadata: { path: ['via'], equals: 'OUTREACH_AGENT_API' } },
			],
		},
	});
	vi.unstubAllEnvs();
});

afterAll(async () => {
	await prisma.user.delete({ where: { id: admin.userId } });
});

beforeEach(() => {
	sends = [];
	alerts = [];
	runIds = [];
});

/** One approved animal-welfare batch with a prospect per name. */
async function approvedBatch(...names: string[]) {
	const results = await submitProspects(
		names.map((name) => ({
			track: 'ANIMAL_WELFARE',
			orgName: `${ORG} ${name}`,
			state: 'CA',
			email: `info@${name.toLowerCase()}.${DOMAIN}`,
			evidence: [{ url: `https://${name.toLowerCase()}.${DOMAIN}/` }],
		})),
	);
	const prospectIds = results.map((r) => r.id as string);
	const created = await createBatch(
		{
			track: 'ANIMAL_WELFARE',
			entries: prospectIds.map((id) => batchEntry(id, 'ANIMAL_WELFARE')),
		},
		{
			postalAddress: POSTAL,
			acceptingTracks: new Set(['ANIMAL_WELFARE'] as const),
		},
	);
	if (!created.ok) throw new Error('batch refused');
	const view = await getOutreachBatch(created.batchId, APPROVED_AT);
	await approveOutreachBatch(
		{
			batchId: created.batchId,
			date: '2026-12-10',
			start: '09:00',
			end: '10:00',
			expectedHash: view.currentHash,
		},
		admin,
		POSTAL,
		APPROVED_AT,
	);
	return { batchId: created.batchId, prospectIds };
}

function messagesOf(prospectId: string) {
	return prisma.outreachMessage
		.findMany({ where: { prospectId }, orderBy: { touch: 'asc' } })
		.then((rows) => Object.fromEntries(rows.map((r) => [r.touch, r])));
}

describe('runOutreachSend', () => {
	it('sends a due T1, dates its FU1 and marks the prospect contacted', async () => {
		const { batchId, prospectIds } = await approvedBatch('Alpha');
		const summary = await run(IN_WINDOW);

		expect(summary).toMatchObject({ outcome: 'COMPLETED', sent: 1, failed: 0 });
		expect(sends).toHaveLength(1);
		const [email] = sends;
		expect(email.to).toBe(`info@alpha.${DOMAIN}`);
		expect(email.from).toBe(CONFIG.from);
		expect(email.replyTo).toBe(CONFIG.replyTo);
		expect(email.unsubscribeUrl).toContain('/api/unsubscribe/outreach?m=');

		const m = await messagesOf(prospectIds[0]);
		expect(m.T1.status).toBe('SENT');
		expect(m.T1.resendId).toMatch(/^zz-re-/);
		// Resend's own Message-ID replaces ours when it differs.
		expect(m.T1.messageIdHeader).toBe(`<${m.T1.resendId}@delivered.example>`);
		expect(m.FU1.status).toBe('SCHEDULED');
		expect(m.FU1.scheduledFor?.toISOString()).toBe(FU1_DUE.toISOString());
		expect(m.FU2.status).toBe('APPROVED');
		expect(m.FU2.scheduledFor).toBeNull();

		const prospect = await prisma.outreachProspect.findUniqueOrThrow({
			where: { id: prospectIds[0] },
		});
		expect(prospect.status).toBe('CONTACTED');
		const batch = await prisma.outreachBatch.findUniqueOrThrow({
			where: { id: batchId },
		});
		expect(batch.status).toBe('SENDING');
		expect(alerts).toEqual([]);
	});

	it('sends each message once when two runs overlap', async () => {
		await approvedBatch('Bravo', 'Charlie');
		const [a, b] = await Promise.all([run(IN_WINDOW), run(IN_WINDOW)]);
		expect(a.sent + b.sent).toBe(2);
		expect(sends.map((s) => s.to).sort()).toEqual([
			`info@bravo.${DOMAIN}`,
			`info@charlie.${DOMAIN}`,
		]);
	});

	it('writes nothing but its run row when sending is off', async () => {
		const { prospectIds } = await approvedBatch('Delta');
		const summary = await run(IN_WINDOW, {
			config: { ...CONFIG, sendingEnabled: false },
		});
		expect(summary).toMatchObject({ dryRun: true, wouldSend: 1, sent: 0 });
		expect(sends).toEqual([]);
		// The plan names each message, for comparing with Hermes.
		const plan = summary.gates.find((g) => g.gate === 'WOULD_SEND');
		expect(plan?.detail?.startsWith(`T1 info@delta.${DOMAIN} (`)).toBe(true);
		expect((await messagesOf(prospectIds[0])).T1.status).toBe('APPROVED');
		const row = await prisma.outreachSendRun.findUniqueOrThrow({
			where: { id: summary.runId },
		});
		expect(row.outcome).toBe('COMPLETED');
	});

	it('does nothing outside send hours, without alerting', async () => {
		await approvedBatch('Echo');
		const summary = await run(new Date('2026-12-11T03:00:00Z'));
		expect(summary.outcome).toBe('COMPLETED');
		expect(summary.gates.find((g) => g.gate === 'SEND_HOURS')?.ok).toBe(false);
		expect(sends).toEqual([]);
		expect(alerts).toEqual([]);
	});

	it('blocks and alerts when sending is on but config is missing', async () => {
		await approvedBatch('Foxtrot');
		const summary = await run(IN_WINDOW, {
			config: { ...CONFIG, from: null },
		});
		expect(summary.outcome).toBe('BLOCKED');
		expect(sends).toEqual([]);
		expect(alerts[0].lines.join(' ')).toContain('OUTREACH_FROM_EMAIL');
	});

	it('holds a batch whose copy changed after approval', async () => {
		const { batchId, prospectIds } = await approvedBatch('Golf');
		const t1 = (await messagesOf(prospectIds[0])).T1;
		await prisma.outreachMessage.update({
			where: { id: t1.id },
			data: { text: `${t1.text} Edited behind the approval.` },
		});
		await run(IN_WINDOW);
		expect(sends).toEqual([]);
		const batch = await prisma.outreachBatch.findUniqueOrThrow({
			where: { id: batchId },
		});
		expect(batch).toMatchObject({
			status: 'HELD',
			heldReason: 'APPROVAL_HASH_MISMATCH',
		});
		expect(alerts[0].lines.join(' ')).toContain('changed since approval');
	});

	it('holds the batch when its T1 window closed unsent', async () => {
		const { batchId, prospectIds } = await approvedBatch('Hotel');
		await run(WINDOW_CLOSED);
		expect(sends).toEqual([]);
		const batch = await prisma.outreachBatch.findUniqueOrThrow({
			where: { id: batchId },
		});
		expect(batch).toMatchObject({
			status: 'HELD',
			heldReason: 'WINDOW_EXPIRED',
		});
		expect((await messagesOf(prospectIds[0])).T1.status).toBe('APPROVED');
		expect(alerts[0].lines.join(' ')).toContain('send window closed');
	});

	it('holds a failed send with its error and carries on with the batch', async () => {
		const { prospectIds } = await approvedBatch('India', 'Juliet');
		let calls = 0;
		const summary = await run(IN_WINDOW, {
			send: async (email) => {
				calls += 1;
				if (calls === 1) throw new Error('422 invalid recipient');
				sends.push(email);
				return `zz-re-ok-${Math.random().toString(36).slice(2)}`;
			},
		});
		expect(summary).toMatchObject({ sent: 1, failed: 1, outcome: 'COMPLETED' });
		const statuses = await Promise.all(prospectIds.map(messagesOf));
		const failed = statuses.find((m) => m.T1.status === 'HELD');
		expect(failed?.T1).toMatchObject({
			skipReason: 'SEND_FAILED',
			lastError: '422 invalid recipient',
		});
		expect(statuses.filter((m) => m.T1.status === 'SENT')).toHaveLength(1);
		expect(alerts[0].lines.join(' ')).toContain('422 invalid recipient');
	});

	it('holds a message stuck in SENDING and never retries it', async () => {
		const { prospectIds } = await approvedBatch('Kilo');
		const t1 = (await messagesOf(prospectIds[0])).T1;
		await prisma.outreachMessage.update({
			where: { id: t1.id },
			data: {
				status: 'SENDING',
				updatedAt: new Date(IN_WINDOW.getTime() - 30 * 60_000),
			},
		});
		const summary = await run(IN_WINDOW);
		expect(summary.held).toBe(1);
		expect(sends).toEqual([]);
		expect((await messagesOf(prospectIds[0])).T1).toMatchObject({
			status: 'HELD',
			skipReason: 'STUCK_IN_SENDING',
		});
		expect(alerts[0].lines.join(' ')).toContain('stuck in SENDING');
	});

	it("skips an org's follow-ups once it has replied", async () => {
		const { prospectIds } = await approvedBatch('Lima');
		await run(IN_WINDOW);
		// A reply the intake stored without pausing (say it was classified
		// after): the sender's own gate still stops the follow-up.
		await prisma.outreachInboundMessage.create({
			data: {
				resendReceivingId: `zz-snd-${Math.random().toString(36).slice(2)}`,
				fromEmail: `info@lima.${DOMAIN}`,
				toEmails: ['jason@volunteerready.org'],
				subject: 'Re: Volunteer hours',
				receivedAt: new Date('2026-12-11T17:00:00Z'),
				prospectId: prospectIds[0],
			},
		});
		sends = [];
		const summary = await run(FU1_DUE);
		expect(summary.skipped).toBe(1);
		expect(sends).toEqual([]);
		const m = await messagesOf(prospectIds[0]);
		expect(m.FU1).toMatchObject({
			status: 'SKIPPED',
			skipReason: 'ORG_REPLIED',
		});
		expect(m.FU2).toMatchObject({
			status: 'SKIPPED',
			skipReason: 'ORG_REPLIED',
		});
	});

	it('still sends the follow-up after an out-of-office', async () => {
		const { prospectIds } = await approvedBatch('Mike');
		await run(IN_WINDOW);
		await prisma.outreachInboundMessage.create({
			data: {
				resendReceivingId: `zz-snd-${Math.random().toString(36).slice(2)}`,
				fromEmail: `info@mike.${DOMAIN}`,
				toEmails: ['jason@volunteerready.org'],
				subject: 'Out of office',
				receivedAt: new Date('2026-12-11T17:00:00Z'),
				prospectId: prospectIds[0],
				classification: 'AUTO_REPLY',
			},
		});
		sends = [];
		await run(FU1_DUE);
		expect(sends).toHaveLength(1);
		const m = await messagesOf(prospectIds[0]);
		expect(m.FU1.status).toBe('SENT');
		expect(m.FU2.status).toBe('SCHEDULED');
	});

	it('sends nothing more to an org that used the unsubscribe link', async () => {
		vi.stubEnv('OUTREACH_UNSUBSCRIBE_SECRET', SECRET);
		const { prospectIds } = await approvedBatch('November');
		await run(IN_WINDOW);
		const t1 = (await messagesOf(prospectIds[0])).T1;
		const result = await unsubscribeFromOutreach(
			t1.id,
			outreachUnsubscribeToken(SECRET, t1.id),
		);
		expect(result.ok).toBe(true);
		sends = [];
		await run(FU1_DUE);
		expect(sends).toEqual([]);
		const m = await messagesOf(prospectIds[0]);
		expect(m.FU1.status).toBe('SKIPPED');
		const prospect = await prisma.outreachProspect.findUniqueOrThrow({
			where: { id: prospectIds[0] },
		});
		expect(prospect.status).toBe('OPTED_OUT');
	});

	it('stops everything on a complaint until an admin acknowledges it', async () => {
		const first = await approvedBatch('Oscar');
		await run(IN_WINDOW);
		const t1 = (await messagesOf(first.prospectIds[0])).T1;
		await prisma.emailEvent.create({
			data: {
				resendId: t1.resendId,
				to: t1.toEmail,
				subject: t1.subject,
				eventType: 'COMPLAINED',
			},
		});
		const second = await approvedBatch('Papa');
		sends = [];

		const braked = await run(IN_WINDOW);
		expect(braked.outcome).toBe('BLOCKED');
		expect(sends).toEqual([]);
		expect(alerts).toHaveLength(1);
		expect(alerts[0].lines.join(' ')).toContain('Complaint brake is on');

		// The next braked run doesn't alert again.
		await run(IN_WINDOW);
		expect(alerts).toHaveLength(1);

		const suppression = await prisma.outreachSuppression.findFirstOrThrow({
			where: { reason: 'COMPLAINT', prospectId: first.prospectIds[0] },
		});
		expect(suppression.acknowledgedAt).toBeNull();
		await acknowledgeOutreachComplaint(
			{ suppressionId: suppression.id },
			admin,
		);
		await expect(
			acknowledgeOutreachComplaint({ suppressionId: suppression.id }, admin),
		).rejects.toMatchObject({ code: 'NOT_FOUND' });

		const after = await run(IN_WINDOW);
		expect(after.outcome).toBe('COMPLETED');
		expect(sends.map((s) => s.to)).toEqual([`info@papa.${DOMAIN}`]);
		expect((await messagesOf(second.prospectIds[0])).T1.status).toBe('SENT');
		// The complained-about org stays suppressed after the acknowledgement.
		sends = [];
		await run(FU1_DUE);
		const oscar = await messagesOf(first.prospectIds[0]);
		expect(oscar.FU1).toMatchObject({
			status: 'SKIPPED',
			skipReason: 'SUPPRESSED:COMPLAINT',
		});
		expect(sends.map((s) => s.to)).not.toContain(`info@oscar.${DOMAIN}`);
	});
});
