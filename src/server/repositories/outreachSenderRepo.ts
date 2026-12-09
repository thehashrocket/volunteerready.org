import type {
	OutreachSendRunOutcome,
	OutreachTouch,
	Prisma,
} from '@/prisma/generated/client';
import {
	LEFT_STATUSES,
	type RunGateResult,
	SENDABLE_BATCH_STATUSES,
} from '@/server/domain/outreach-sender';
import { MAX_REENABLE_CAP } from '@/server/domain/resend-webhook';
import type { AuditLogInput } from './auditRepo';
import { writeAuditLogTx } from './auditRepo';
import { prisma } from './prisma';

/**
 * Prisma access for the outreach sender (#328). Every status change is a
 * conditional `updateMany` on the status the sender read, so two overlapping
 * runs can't both act on one row.
 */

// ---------------------------------------------------------------------------
// Runs
// ---------------------------------------------------------------------------

export function createSendRun(startedAt: Date) {
	return prisma.outreachSendRun.create({
		data: { startedAt },
		select: { id: true },
	});
}

export function finishSendRun(
	id: string,
	data: {
		outcome: OutreachSendRunOutcome;
		gateResults: RunGateResult[];
		sentCount: number;
		skippedCount: number;
		failedCount: number;
		error?: string | null;
		finishedAt: Date;
	},
) {
	return prisma.outreachSendRun.update({
		where: { id },
		data: {
			...data,
			gateResults: data.gateResults as unknown as Prisma.InputJsonValue,
		},
	});
}

/** The run before this one, to alert on a brake only when it first engages. */
export function findPreviousSendRun(beforeId: string) {
	return prisma.outreachSendRun.findFirst({
		where: { id: { not: beforeId }, deletedAt: null },
		// createdAt breaks a startedAt tie (database time, so never equal).
		orderBy: [{ startedAt: 'desc' }, { createdAt: 'desc' }],
		select: { outcome: true, gateResults: true },
	});
}

// ---------------------------------------------------------------------------
// Complaint brake
// ---------------------------------------------------------------------------

/**
 * Turn each COMPLAINED webhook event on an outreach message into an
 * unacknowledged COMPLAINT suppression, once. Delivery events stay in
 * `EmailEvent` (joined on `resendId`, not copied); the suppression is what an
 * admin acknowledges to release the brake. Returns how many were new.
 */
export async function reconcileOutreachComplaints(): Promise<number> {
	const events = await prisma.emailEvent.findMany({
		where: { eventType: 'COMPLAINED', resendId: { not: null } },
		select: { resendId: true },
	});
	const resendIds = [
		...new Set(events.map((e) => e.resendId).filter((r): r is string => !!r)),
	];
	if (resendIds.length === 0) return 0;

	const messages = await prisma.outreachMessage.findMany({
		where: { resendId: { in: resendIds } },
		select: {
			resendId: true,
			toEmail: true,
			prospect: { select: { id: true, orgKey: true, domain: true } },
		},
	});
	let created = 0;
	for (const m of messages) {
		const note = `resend:${m.resendId}`;
		const existing = await prisma.outreachSuppression.findFirst({
			where: { reason: 'COMPLAINT', note },
			select: { id: true },
		});
		if (existing) continue;
		await prisma.outreachSuppression.create({
			data: {
				reason: 'COMPLAINT',
				source: 'webhook',
				note,
				email: m.toEmail,
				orgKey: m.prospect.orgKey,
				prospectId: m.prospect.id,
			},
		});
		created += 1;
	}
	return created;
}

export function findUnacknowledgedComplaints() {
	return prisma.outreachSuppression.findMany({
		where: { reason: 'COMPLAINT', acknowledgedAt: null, deletedAt: null },
		select: { id: true, email: true, orgKey: true, createdAt: true },
		orderBy: { createdAt: 'asc' },
	});
}

// ---------------------------------------------------------------------------
// Stuck and due messages
// ---------------------------------------------------------------------------

/**
 * Hold messages left in SENDING by a run that died between Resend and the
 * database. Only ones older than `olderThan`: a message another run claimed
 * seconds ago is in flight, not stuck. Never retried: Resend's idempotency
 * key lasts 24 hours, so a later retry could send twice.
 */
export async function holdStuckSending(olderThan: Date) {
	const stuck = await prisma.outreachMessage.findMany({
		where: { status: 'SENDING', deletedAt: null, updatedAt: { lt: olderThan } },
		select: { id: true, toEmail: true, touch: true },
	});
	if (stuck.length === 0) return stuck;
	await prisma.outreachMessage.updateMany({
		where: {
			id: { in: stuck.map((m) => m.id) },
			status: 'SENDING',
			updatedAt: { lt: olderThan },
		},
		data: {
			status: 'HELD',
			skipReason: 'STUCK_IN_SENDING',
			lastError:
				'Found in SENDING at the start of a run: it may or may not have gone out. Check Resend before releasing it.',
		},
	});
	return stuck;
}

export function countSentBetween(start: Date, end: Date) {
	return prisma.outreachMessage.count({
		where: { deletedAt: null, sentAt: { gte: start, lt: end } },
	});
}

const DUE_SELECT = {
	id: true,
	touch: true,
	status: true,
	toEmail: true,
	subject: true,
	text: true,
	html: true,
	idempotencyKey: true,
	scheduledFor: true,
	prospect: {
		select: {
			id: true,
			track: true,
			status: true,
			email: true,
			orgKey: true,
			deletedAt: true,
		},
	},
	batch: {
		select: {
			id: true,
			track: true,
			status: true,
			approvalHash: true,
			windowStart: true,
			windowEnd: true,
		},
	},
} satisfies Prisma.OutreachMessageSelect;

export type DueMessage = Prisma.OutreachMessageGetPayload<{
	select: typeof DUE_SELECT;
}>;

/**
 * Approved messages whose time has come, oldest first. Only AGENT batches: an
 * IMPORT batch is history and never sends.
 */
export function findDueMessages(now: Date, limit: number) {
	return prisma.outreachMessage.findMany({
		where: {
			deletedAt: null,
			status: { in: ['APPROVED', 'SCHEDULED'] },
			scheduledFor: { lte: now },
			batch: { source: 'AGENT', deletedAt: null },
		},
		orderBy: [{ scheduledFor: 'asc' }, { id: 'asc' }],
		take: limit,
		select: DUE_SELECT,
	});
}

/** Every live message of each batch, for recomputing its approval hash. */
export async function findBatchHashMessages(batchIds: string[]) {
	const rows = await prisma.outreachMessage.findMany({
		where: { batchId: { in: batchIds }, deletedAt: null },
		select: {
			id: true,
			batchId: true,
			touch: true,
			toEmail: true,
			subject: true,
			text: true,
			html: true,
		},
	});
	const byBatch = new Map<string, typeof rows>();
	for (const r of rows) {
		const list = byBatch.get(r.batchId) ?? [];
		list.push(r);
		byBatch.set(r.batchId, list);
	}
	return byBatch;
}

// ---------------------------------------------------------------------------
// Gate data
// ---------------------------------------------------------------------------

export function findLiveSuppressions(keys: {
	prospectIds: string[];
	emails: string[];
	orgKeys: string[];
}) {
	return prisma.outreachSuppression.findMany({
		where: {
			deletedAt: null,
			OR: [
				{ prospectId: { in: keys.prospectIds } },
				{ email: { in: keys.emails } },
				{ orgKey: { in: keys.orgKeys } },
			],
		},
		select: { reason: true, prospectId: true, email: true, orgKey: true },
		orderBy: { createdAt: 'asc' },
	});
}

/** Addresses `sendEmail` would refuse too: suppressed at or past the cap. */
export async function findBounceSuppressed(emails: string[]) {
	const rows = await prisma.emailBounceStatus.findMany({
		where: {
			email: { in: emails },
			suppressedAt: { not: null },
			bounceCount: { gte: MAX_REENABLE_CAP },
		},
		select: { email: true },
	});
	return new Set(rows.map((r) => r.email));
}

export function findInboundForProspects(prospectIds: string[]) {
	return prisma.outreachInboundMessage.findMany({
		where: { prospectId: { in: prospectIds }, deletedAt: null },
		select: { prospectId: true, classification: true },
	});
}

/**
 * Org keys (out of `orgKeys`) where a prospect OTHER than the given ones has
 * a T1 that went out, on any track.
 */
export async function findOrgKeysWithSentT1(
	orgKeys: string[],
	excludeProspectIds: string[],
) {
	const rows = await prisma.outreachMessage.findMany({
		where: {
			touch: 'T1',
			status: { in: [...LEFT_STATUSES] },
			prospectId: { notIn: excludeProspectIds },
			prospect: { orgKey: { in: orgKeys } },
		},
		select: { prospect: { select: { orgKey: true } } },
	});
	return new Set(rows.map((r) => r.prospect.orgKey));
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

/** Hold an approved batch the sender can't trust. Conditional on status. */
export async function holdBatchForSender(batchId: string, reason: string) {
	const { count } = await prisma.outreachBatch.updateMany({
		where: { id: batchId, status: { in: [...SENDABLE_BATCH_STATUSES] } },
		data: { status: 'HELD', heldReason: reason },
	});
	return count === 1;
}

/**
 * Skip a message and the prospect's later unsent touches in the batch: a
 * gate that stops FU1 (a suppression, a reply) stops FU2 too, and an undated
 * follow-up behind a skipped T1 would otherwise wait forever.
 */
export async function skipMessageAndLater(input: {
	batchId: string;
	prospectId: string;
	touches: OutreachTouch[];
	reason: string;
}) {
	const { count } = await prisma.outreachMessage.updateMany({
		where: {
			batchId: input.batchId,
			prospectId: input.prospectId,
			touch: { in: input.touches },
			status: { in: ['APPROVED', 'SCHEDULED'] },
			deletedAt: null,
		},
		data: { status: 'SKIPPED', skipReason: input.reason },
	});
	await prisma.$transaction((tx) => settleBatchStatus(tx, input.batchId));
	return count;
}

/**
 * Claim a message for sending. Only one run's update can match, so two
 * overlapping runs can't both send it. Our Message-ID is stored here, before
 * the send, so a reply can match even if the run dies after Resend accepts.
 */
export async function claimMessage(
	id: string,
	messageIdHeader: string,
	now: Date,
) {
	const { count } = await prisma.outreachMessage.updateMany({
		where: { id, status: { in: ['APPROVED', 'SCHEDULED'] }, deletedAt: null },
		// updatedAt is the claim time `holdStuckSending` reads: set it from the
		// run's clock so "stuck" means older than the run that finds it.
		data: { status: 'SENDING', messageIdHeader, updatedAt: now },
	});
	return count === 1;
}

export async function markMessageSent(input: {
	messageId: string;
	prospectId: string;
	batchId: string;
	resendId: string;
	sentAt: Date;
	deliveredMessageId: string | null;
	next: { touch: Exclude<OutreachTouch, 'T1'>; scheduledFor: Date } | null;
}) {
	await prisma.$transaction(async (tx) => {
		await tx.outreachMessage.updateMany({
			where: { id: input.messageId, status: 'SENDING' },
			data: {
				status: 'SENT',
				resendId: input.resendId,
				sentAt: input.sentAt,
				lastError: null,
				...(input.deliveredMessageId
					? { messageIdHeader: input.deliveredMessageId }
					: {}),
			},
		});
		await tx.outreachProspect.updateMany({
			where: { id: input.prospectId, status: { in: ['NEW', 'QUEUED'] } },
			data: { status: 'CONTACTED' },
		});
		if (input.next) {
			// Only an APPROVED, undated follow-up: a paused (HELD) or skipped
			// one stays as it is.
			await tx.outreachMessage.updateMany({
				where: {
					batchId: input.batchId,
					prospectId: input.prospectId,
					touch: input.next.touch,
					status: 'APPROVED',
					deletedAt: null,
				},
				data: { status: 'SCHEDULED', scheduledFor: input.next.scheduledFor },
			});
		}
		await settleBatchStatus(tx, input.batchId);
	});
}

/** APPROVED → SENDING once anything has gone; → SENT once nothing is left to go. */
async function settleBatchStatus(
	tx: Prisma.TransactionClient,
	batchId: string,
) {
	const pending = await tx.outreachMessage.count({
		where: {
			batchId,
			deletedAt: null,
			status: { in: ['APPROVED', 'SCHEDULED', 'SENDING'] },
		},
	});
	await tx.outreachBatch.updateMany({
		where: { id: batchId, status: { in: ['APPROVED', 'SENDING'] } },
		data: { status: pending === 0 ? 'SENT' : 'SENDING' },
	});
}

/** A send Resend refused: hold it for a person, with the error. */
export async function markMessageFailed(id: string, error: string) {
	await prisma.outreachMessage.updateMany({
		where: { id, status: 'SENDING' },
		data: { status: 'HELD', skipReason: 'SEND_FAILED', lastError: error },
	});
}

// ---------------------------------------------------------------------------
// Unsubscribe and complaint acknowledgement
// ---------------------------------------------------------------------------

export function findMessageForUnsubscribe(messageId: string) {
	return prisma.outreachMessage.findUnique({
		where: { id: messageId },
		select: {
			id: true,
			toEmail: true,
			prospect: { select: { id: true, orgKey: true, status: true } },
		},
	});
}

/**
 * One-click unsubscribe: an OPT_OUT suppression for the address and the org,
 * the prospect opted out, every unsent message skipped. Idempotent: a second
 * click (or a mail client's prefetch POST) finds the suppression and stops.
 */
export async function recordOutreachUnsubscribe(input: {
	messageId: string;
	prospectId: string;
	email: string;
	orgKey: string;
	audit: AuditLogInput;
}): Promise<{ created: boolean }> {
	return prisma.$transaction(async (tx) => {
		const existing = await tx.outreachSuppression.findFirst({
			where: {
				reason: 'OPT_OUT',
				source: 'unsubscribe',
				prospectId: input.prospectId,
				deletedAt: null,
			},
			select: { id: true },
		});
		if (existing) return { created: false };
		await tx.outreachSuppression.create({
			data: {
				reason: 'OPT_OUT',
				source: 'unsubscribe',
				prospectId: input.prospectId,
				email: input.email,
				orgKey: input.orgKey,
				note: `List-Unsubscribe from message ${input.messageId}`,
			},
		});
		await tx.outreachProspect.updateMany({
			where: { id: input.prospectId, status: { not: 'OPTED_OUT' } },
			data: { status: 'OPTED_OUT' },
		});
		await tx.outreachMessage.updateMany({
			where: {
				prospectId: input.prospectId,
				deletedAt: null,
				status: { in: ['DRAFT', 'APPROVED', 'SCHEDULED', 'HELD'] },
			},
			data: { status: 'SKIPPED', skipReason: 'UNSUBSCRIBED' },
		});
		await writeAuditLogTx(tx, input.audit);
		return { created: true };
	});
}

/** Acknowledge one complaint; conditional, so two admins can't both. */
export async function acknowledgeComplaint(input: {
	suppressionId: string;
	userId: string;
	now: Date;
	audit: AuditLogInput;
}): Promise<boolean> {
	return prisma.$transaction(async (tx) => {
		const { count } = await tx.outreachSuppression.updateMany({
			where: {
				id: input.suppressionId,
				reason: 'COMPLAINT',
				acknowledgedAt: null,
				deletedAt: null,
			},
			data: { acknowledgedAt: input.now, acknowledgedById: input.userId },
		});
		if (count !== 1) return false;
		await writeAuditLogTx(tx, input.audit);
		return true;
	});
}
