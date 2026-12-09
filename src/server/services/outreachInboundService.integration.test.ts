/**
 * Integration tests for reply intake (#327).
 *
 * Uses real Postgres. Run with: pnpm test:integration
 *
 * Resend's receiving API is a fake: each test hands the intake the emails it
 * "received". What only holds against a database: a duplicate delivery is
 * stored once, a match pauses the org's approved sends in the same
 * transaction that stores the reply (before anyone classifies it), and mail
 * to other domains leaves no row.
 */

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ReceivedEmail } from '@/server/domain/outreach-inbound';
import { prisma } from '@/server/repositories/prisma';
import {
	classifyInbound,
	createBatch,
	submitProspects,
} from '@/server/services/outreachAgentService';
import {
	approveOutreachBatch,
	getOutreachBatch,
} from '@/server/services/outreachApprovalService';
import {
	type IntakeDeps,
	ingestReceivedEmail,
	type ReceivingClient,
	runInboundBackstop,
} from '@/server/services/outreachInboundService';
import { batchEntry, POSTAL } from '@/test/outreach-agent-fixtures';

const ORG = 'Zz Inbound Integration';
const DOMAIN = 'zz-inbound-integration.example';
const NOW = new Date('2026-12-09T16:00:00Z');
const CONFIG = {
	postalAddress: POSTAL,
	acceptingTracks: new Set(['ANIMAL_WELFARE'] as const),
};

let admin: { userId: string };

beforeAll(async () => {
	const user = await prisma.user.create({
		data: { email: `approver@${DOMAIN}`, name: 'Approver' },
	});
	admin = { userId: user.id };
});

afterEach(async () => {
	await prisma.outreachInboundMessage.deleteMany({
		where: { fromEmail: { endsWith: DOMAIN } },
	});
	await prisma.outreachInboundMessage.deleteMany({
		where: { resendReceivingId: { startsWith: 'zz-rcv-' } },
	});
	const prospects = await prisma.outreachProspect.findMany({
		where: { orgName: { startsWith: ORG } },
		select: { id: true },
	});
	const ids = prospects.map((p) => p.id);
	const batches = await prisma.outreachMessage.findMany({
		where: { prospectId: { in: ids } },
		select: { batchId: true },
	});
	await prisma.outreachSuppression.deleteMany({
		where: { prospectId: { in: ids } },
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
				{ metadata: { path: ['via'], equals: 'RESEND_RECEIVING' } },
			],
		},
	});
});

afterAll(async () => {
	await prisma.user.delete({ where: { id: admin.userId } });
});

/** A prospect with an approved batch: T1 APPROVED (dated), FU1/FU2 APPROVED. */
async function approvedProspect(name: string) {
	const [r] = await submitProspects([
		{
			track: 'ANIMAL_WELFARE',
			orgName: `${ORG} ${name}`,
			state: 'CA',
			email: `info@${name.toLowerCase()}.${DOMAIN}`,
			evidence: [{ url: `https://${name.toLowerCase()}.${DOMAIN}/` }],
		},
	]);
	const prospectId = r.id as string;
	const result = await createBatch(
		{
			track: 'ANIMAL_WELFARE',
			entries: [batchEntry(prospectId, 'ANIMAL_WELFARE')],
		},
		CONFIG,
	);
	if (!result.ok) throw new Error('batch refused');
	const view = await getOutreachBatch(result.batchId, NOW);
	await approveOutreachBatch(
		{
			batchId: result.batchId,
			date: '2026-12-10',
			start: '09:00',
			end: '10:00',
			expectedHash: view.currentHash,
		},
		admin,
		POSTAL,
		NOW,
	);
	return { prospectId, batchId: result.batchId };
}

function received(overrides: Partial<ReceivedEmail> = {}): ReceivedEmail {
	return {
		id: `zz-rcv-${Math.random().toString(36).slice(2)}`,
		from: `Someone <someone@stranger.${DOMAIN}>`,
		to: ['jason@volunteerready.org'],
		cc: null,
		received_for: null,
		subject: 'Re: Volunteer hours',
		text: 'Thanks!',
		html: null,
		headers: {},
		message_id: `<${Math.random().toString(36).slice(2)}@${DOMAIN}>`,
		created_at: '2026-12-09T17:00:00.000Z',
		...overrides,
	};
}

/** A fake Resend inbox. `forwardResult` null makes forwards fail. */
function fakeInbox(
	emails: ReceivedEmail[],
	opts: { forwardResult?: string | null } = {},
) {
	const forwarded: string[] = [];
	const client: ReceivingClient = {
		async get(id) {
			return emails.find((e) => e.id === id) ?? null;
		},
		async list() {
			return { data: emails, hasMore: false };
		},
		async forward({ emailId }) {
			const result =
				opts.forwardResult === undefined
					? `fwd-${emailId}`
					: opts.forwardResult;
			if (result) forwarded.push(emailId);
			return result;
		},
	};
	const deps = (forward = false): IntakeDeps => ({
		client,
		forward: forward
			? { enabled: true, to: 'ops@example.com' }
			: { enabled: false },
		fromEmail: () => 'VolunteerReady <noreply@volunteerready.org>',
		now: () => NOW,
	});
	return { client, deps, forwarded };
}

async function statuses(prospectId: string) {
	const rows = await prisma.outreachMessage.findMany({
		where: { prospectId },
		select: { touch: true, status: true, skipReason: true },
		orderBy: { touch: 'asc' },
	});
	return Object.fromEntries(
		rows.map((r) => [r.touch, [r.status, r.skipReason]]),
	);
}

describe('storing', () => {
	it('stores one reply delivered to two aliases once', async () => {
		const a = received({ to: ['jason@volunteerready.org'] });
		const b = received({
			to: ['hello@volunteerready.org'],
			message_id: a.message_id,
		});
		const inbox = fakeInbox([a, b]);

		const first = await ingestReceivedEmail(a.id, inbox.deps());
		const second = await ingestReceivedEmail(b.id, inbox.deps());
		const again = await ingestReceivedEmail(a.id, inbox.deps());

		expect(first.status).toBe('stored');
		expect(second.status).toBe('duplicate');
		expect(again.status).toBe('duplicate');
		const rows = await prisma.outreachInboundMessage.findMany({
			where: { resendReceivingId: { in: [a.id, b.id] } },
		});
		expect(rows).toHaveLength(1);
	});

	it('ignores mail that is not to a volunteerready.org address', async () => {
		const other = received({ to: ['someone@lelander.com'] });
		const inbox = fakeInbox([other]);

		expect(await ingestReceivedEmail(other.id, inbox.deps())).toEqual({
			status: 'ignored',
		});
		expect(
			await prisma.outreachInboundMessage.count({
				where: { resendReceivingId: other.id },
			}),
		).toBe(0);
	});

	it('stores an unmatched reply without pausing anything', async () => {
		const { prospectId } = await approvedProspect('Bystander');
		const stranger = received();
		const inbox = fakeInbox([stranger]);

		const outcome = await ingestReceivedEmail(stranger.id, inbox.deps());

		expect(outcome).toMatchObject({
			status: 'stored',
			matched: false,
			paused: 0,
		});
		expect((await statuses(prospectId)).T1[0]).toBe('APPROVED');
	});
});

describe('pausing', () => {
	it('pauses the org’s approved sends before anyone classifies the reply', async () => {
		const { prospectId } = await approvedProspect('Alpha');
		const reply = received({ from: `Pat <info@alpha.${DOMAIN}>` });
		const inbox = fakeInbox([reply]);

		const outcome = await ingestReceivedEmail(reply.id, inbox.deps());
		if (outcome.status !== 'stored') throw new Error(outcome.status);

		const reason = `PAUSED_BY_REPLY:${outcome.inboundId}`;
		expect(outcome.paused).toBe(3);
		expect(await statuses(prospectId)).toEqual({
			T1: ['HELD', reason],
			FU1: ['HELD', reason],
			FU2: ['HELD', reason],
		});
		const row = await prisma.outreachInboundMessage.findUniqueOrThrow({
			where: { id: outcome.inboundId },
		});
		expect(row).toMatchObject({
			prospectId,
			matchKind: 'ADDRESS',
			classification: null,
			forwardedAt: null,
		});
	});

	it('matches a colleague at the same domain and pauses that org', async () => {
		const { prospectId } = await approvedProspect('Bravo');
		const reply = received({ from: `director@bravo.${DOMAIN}` });
		const inbox = fakeInbox([reply]);

		const outcome = await ingestReceivedEmail(reply.id, inbox.deps());

		expect(outcome).toMatchObject({
			status: 'stored',
			matched: true,
			paused: 3,
		});
		expect((await statuses(prospectId)).FU1[0]).toBe('HELD');
	});

	it('never pauses a draft', async () => {
		const [r] = await submitProspects([
			{
				track: 'ANIMAL_WELFARE',
				orgName: `${ORG} Charlie`,
				state: 'CA',
				email: `info@charlie.${DOMAIN}`,
				evidence: [{ url: `https://charlie.${DOMAIN}/` }],
			},
		]);
		const created = await createBatch(
			{
				track: 'ANIMAL_WELFARE',
				entries: [batchEntry(r.id as string, 'ANIMAL_WELFARE')],
			},
			CONFIG,
		);
		if (!created.ok) throw new Error('batch refused');
		const reply = received({ from: `info@charlie.${DOMAIN}` });
		const inbox = fakeInbox([reply]);

		const outcome = await ingestReceivedEmail(reply.id, inbox.deps());

		expect(outcome).toMatchObject({
			status: 'stored',
			matched: true,
			paused: 0,
		});
		expect((await statuses(r.id as string)).T1[0]).toBe('DRAFT');
	});

	it('an auto-reply classification releases exactly what the reply paused', async () => {
		const { prospectId } = await approvedProspect('Delta');
		const reply = received({ from: `info@delta.${DOMAIN}` });
		const inbox = fakeInbox([reply]);
		const outcome = await ingestReceivedEmail(reply.id, inbox.deps());
		if (outcome.status !== 'stored') throw new Error(outcome.status);

		const classified = await classifyInbound(
			outcome.inboundId,
			'AUTO_REPLY',
			null,
		);

		expect(classified).toMatchObject({ ok: true, followUpsReleased: 3 });
		// The T1 goes back to APPROVED (the sender claims T1s from there), not
		// SCHEDULED, even though approval dated it.
		expect(await statuses(prospectId)).toEqual({
			T1: ['APPROVED', null],
			FU1: ['APPROVED', null],
			FU2: ['APPROVED', null],
		});
	});
});

describe('forwarding', () => {
	it('forwards a stored reply when the flag is on, and records it', async () => {
		const reply = received();
		const inbox = fakeInbox([reply]);

		const outcome = await ingestReceivedEmail(reply.id, inbox.deps(true));

		expect(outcome).toMatchObject({ status: 'stored', forwarded: true });
		expect(inbox.forwarded).toEqual([reply.id]);
		const row = await prisma.outreachInboundMessage.findUniqueOrThrow({
			where: { resendReceivingId: reply.id },
		});
		expect(row.forwardResendId).toBe(`fwd-${reply.id}`);
		expect(row.forwardedAt).not.toBeNull();
	});

	it('forwards nothing while the flag is off', async () => {
		const reply = received();
		const inbox = fakeInbox([reply]);
		await ingestReceivedEmail(reply.id, inbox.deps(false));
		expect(inbox.forwarded).toEqual([]);
	});

	it('keeps the reply and its pause when the forward fails', async () => {
		const { prospectId } = await approvedProspect('Echo');
		const reply = received({ from: `info@echo.${DOMAIN}` });
		const inbox = fakeInbox([reply], { forwardResult: null });
		const consoleError = console.error;
		console.error = () => {};
		try {
			const outcome = await ingestReceivedEmail(reply.id, inbox.deps(true));
			expect(outcome).toMatchObject({
				status: 'stored',
				forwarded: false,
				paused: 3,
			});
		} finally {
			console.error = consoleError;
		}
		expect((await statuses(prospectId)).T1[0]).toBe('HELD');
	});
});

describe('backstop', () => {
	it('stores what the webhook missed and skips what it already has', async () => {
		const seen = received();
		const missed = received();
		const elsewhere = received({ to: ['x@lelander.com'] });
		const inbox = fakeInbox([seen, missed, elsewhere]);
		await ingestReceivedEmail(seen.id, inbox.deps());

		const result = await runInboundBackstop(inbox.deps());

		expect(result).toMatchObject({ listed: 3, stored: 1, ignored: 1 });
		expect(
			await prisma.outreachInboundMessage.count({
				where: {
					resendReceivingId: { in: [seen.id, missed.id, elsewhere.id] },
				},
			}),
		).toBe(2);
	});

	it('retries a forward that failed', async () => {
		const reply = received({ created_at: new Date().toISOString() });
		const failing = fakeInbox([reply], { forwardResult: null });
		const consoleError = console.error;
		console.error = () => {};
		try {
			await ingestReceivedEmail(reply.id, {
				...failing.deps(true),
				now: () => new Date(),
			});
		} finally {
			console.error = consoleError;
		}

		const working = fakeInbox([reply]);
		const result = await runInboundBackstop({
			...working.deps(true),
			now: () => new Date(),
		});

		expect(result.forwardsRetried).toBe(1);
		expect(working.forwarded).toEqual([reply.id]);
	});
});
