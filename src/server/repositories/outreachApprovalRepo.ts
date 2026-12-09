import type {
	OutreachBatchStatus,
	OutreachMessageStatus,
	OutreachProspectStatus,
} from '@/prisma/generated/client';
import { type AuditLogInput, writeAuditLogTx } from './auditRepo';
import { prisma } from './prisma';

/**
 * Prisma access for the outreach approval page (#326).
 *
 * Every write is conditional on the batch's `updatedAt` as the approver last
 * read it, and every edit or removal bumps that `updatedAt`. So an approval
 * can only land on exactly the batch the approver looked at: if anything
 * changed in between, the write matches nothing and the service says so.
 */

export class BatchChangedError extends Error {
	constructor() {
		super('The batch changed since it was loaded');
		this.name = 'BatchChangedError';
	}
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export function countBatchesByStatus() {
	return prisma.outreachBatch.groupBy({
		by: ['status'],
		where: { deletedAt: null, source: 'AGENT' },
		_count: { _all: true },
	});
}

export function listBatches(input: {
	statuses: OutreachBatchStatus[];
	limit: number;
}) {
	return prisma.outreachBatch.findMany({
		where: { deletedAt: null, source: 'AGENT', status: { in: input.statuses } },
		orderBy: { createdAt: 'desc' },
		take: input.limit,
		select: {
			id: true,
			track: true,
			status: true,
			windowStart: true,
			windowEnd: true,
			approvedAt: true,
			approvedBy: { select: { name: true, email: true } },
			reviewNote: true,
			heldReason: true,
			createdAt: true,
			_count: { select: { messages: { where: { deletedAt: null } } } },
		},
	});
}

export function findBatchDetail(batchId: string) {
	return prisma.outreachBatch.findFirst({
		where: { id: batchId, deletedAt: null },
		select: {
			id: true,
			track: true,
			source: true,
			status: true,
			windowStart: true,
			windowEnd: true,
			approvedAt: true,
			approvalHash: true,
			approvedBy: { select: { name: true, email: true } },
			reviewNote: true,
			heldReason: true,
			createdAt: true,
			updatedAt: true,
			messages: {
				where: { deletedAt: null },
				orderBy: [{ prospectId: 'asc' }, { touch: 'asc' }],
				select: {
					id: true,
					touch: true,
					toEmail: true,
					subject: true,
					text: true,
					html: true,
					payloadHash: true,
					status: true,
					scheduledFor: true,
					sentAt: true,
					skipReason: true,
					lastError: true,
					prospect: {
						select: {
							id: true,
							orgName: true,
							state: true,
							county: true,
							segment: true,
							website: true,
							contactName: true,
							contactRole: true,
							evidence: true,
							warnings: true,
							notes: true,
							status: true,
						},
					},
				},
			},
		},
	});
}

export type BatchDetailRow = NonNullable<
	Awaited<ReturnType<typeof findBatchDetail>>
>;

export function findMessageWithBatch(messageId: string) {
	return prisma.outreachMessage.findFirst({
		where: { id: messageId, deletedAt: null },
		select: {
			id: true,
			touch: true,
			status: true,
			toEmail: true,
			prospectId: true,
			batch: {
				select: {
					id: true,
					track: true,
					source: true,
					status: true,
					updatedAt: true,
					messages: {
						where: { deletedAt: null },
						select: { id: true, touch: true, status: true, prospectId: true },
					},
				},
			},
		},
	});
}

export function listRecentInbound(limit: number) {
	return prisma.outreachInboundMessage.findMany({
		where: { deletedAt: null },
		orderBy: { receivedAt: 'desc' },
		take: limit,
		select: {
			id: true,
			fromEmail: true,
			subject: true,
			receivedAt: true,
			matchKind: true,
			classification: true,
			forwardedAt: true,
			prospect: { select: { id: true, orgName: true, track: true } },
		},
	});
}

export function countSentBetween(start: Date, end: Date) {
	return prisma.outreachMessage.count({
		where: { deletedAt: null, sentAt: { gte: start, lt: end } },
	});
}

export function listRecentDeliveryProblems(since: Date, limit: number) {
	return prisma.outreachSuppression.findMany({
		where: {
			deletedAt: null,
			reason: { in: ['BOUNCE', 'COMPLAINT'] },
			createdAt: { gte: since },
		},
		orderBy: { createdAt: 'desc' },
		take: limit,
		select: {
			id: true,
			reason: true,
			email: true,
			orgKey: true,
			source: true,
			note: true,
			acknowledgedAt: true,
			createdAt: true,
		},
	});
}

export function listRecentSendRuns(limit: number) {
	return prisma.outreachSendRun.findMany({
		where: { deletedAt: null },
		orderBy: { startedAt: 'desc' },
		take: limit,
		select: {
			id: true,
			startedAt: true,
			finishedAt: true,
			outcome: true,
			gateResults: true,
			sentCount: true,
			skippedCount: true,
			failedCount: true,
			error: true,
		},
	});
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

type Expected = { batchId: string; updatedAt: Date };

/** Claim the batch as last read, or throw `BatchChangedError`. */
async function claimBatch(
	tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
	expected: Expected,
	data: Parameters<typeof prisma.outreachBatch.update>[0]['data'],
) {
	const { count } = await tx.outreachBatch.updateMany({
		where: {
			id: expected.batchId,
			updatedAt: expected.updatedAt,
			deletedAt: null,
		},
		// Set explicitly: a removal changes no batch column, and the bump is
		// what refuses a concurrent approval against the old view.
		data: { ...data, updatedAt: new Date() },
	});
	if (count !== 1) throw new BatchChangedError();
}

export async function approveBatch(input: {
	expected: Expected;
	approverId: string;
	approvalHash: string;
	window: { start: Date; end: Date };
	now: Date;
	audit: AuditLogInput;
}): Promise<void> {
	await prisma.$transaction(async (tx) => {
		await claimBatch(tx, input.expected, {
			status: 'APPROVED',
			approvedById: input.approverId,
			approvedAt: input.now,
			approvalHash: input.approvalHash,
			windowStart: input.window.start,
			windowEnd: input.window.end,
			heldReason: null,
		});
		const batchId = input.expected.batchId;
		// T1 drafts go out in the window; follow-up drafts wait for the
		// sender to date them from the real T1 send.
		await tx.outreachMessage.updateMany({
			where: { batchId, deletedAt: null, status: 'DRAFT', touch: 'T1' },
			data: { status: 'APPROVED', scheduledFor: input.window.start },
		});
		await tx.outreachMessage.updateMany({
			where: { batchId, deletedAt: null, status: 'DRAFT' },
			data: { status: 'APPROVED' },
		});
		// A re-approval moves an unsent T1 into the new window.
		await tx.outreachMessage.updateMany({
			where: { batchId, deletedAt: null, status: 'APPROVED', touch: 'T1' },
			data: { scheduledFor: input.window.start },
		});
		await writeAuditLogTx(tx, input.audit);
	});
}

export async function rejectBatch(input: {
	expected: Expected;
	note: string;
	audit: AuditLogInput;
}): Promise<void> {
	await prisma.$transaction(async (tx) => {
		await claimBatch(tx, input.expected, {
			status: 'REJECTED',
			reviewNote: input.note,
		});
		const batchId = input.expected.batchId;
		// Back to drafts, so the agent's next batch replaces them (PR 3), and
		// the prospects go back to the pool.
		await tx.outreachMessage.updateMany({
			where: {
				batchId,
				deletedAt: null,
				status: { in: ['APPROVED', 'SCHEDULED', 'HELD'] },
			},
			data: { status: 'DRAFT', scheduledFor: null },
		});
		await tx.outreachProspect.updateMany({
			where: { status: 'QUEUED', messages: { some: { batchId } } },
			data: { status: 'NEW' },
		});
		await writeAuditLogTx(tx, input.audit);
	});
}

export async function holdBatch(input: {
	expected: Expected;
	reason: string;
	audit: AuditLogInput;
}): Promise<void> {
	await prisma.$transaction(async (tx) => {
		await claimBatch(tx, input.expected, {
			status: 'HELD',
			heldReason: input.reason,
		});
		await writeAuditLogTx(tx, input.audit);
	});
}

export async function editMessage(input: {
	expected: Expected;
	messageId: string;
	expectedStatus: OutreachMessageStatus;
	copy: { subject: string; text: string; html: string; payloadHash: string };
	audit: AuditLogInput;
}): Promise<void> {
	await prisma.$transaction(async (tx) => {
		// Any edit sends the batch back for approval and bumps its updatedAt.
		await claimBatch(tx, input.expected, { status: 'PENDING_APPROVAL' });
		const { count } = await tx.outreachMessage.updateMany({
			where: {
				id: input.messageId,
				status: input.expectedStatus,
				deletedAt: null,
			},
			data: input.copy,
		});
		if (count !== 1) throw new BatchChangedError();
		await writeAuditLogTx(tx, input.audit);
	});
}

export async function removeMessages(input: {
	expected: Expected;
	messageIds: string[];
	reason: string;
	/** Set when a T1 went: the prospect leaves the batch and waits for a person. */
	prospect: { id: string; to: OutreachProspectStatus } | null;
	audit: AuditLogInput;
}): Promise<number> {
	return prisma.$transaction(async (tx) => {
		// Removal keeps the approval (the hash ignores status) but still bumps
		// updatedAt, so an approval in flight against the old view is refused.
		await claimBatch(tx, input.expected, {});
		const { count } = await tx.outreachMessage.updateMany({
			where: {
				id: { in: input.messageIds },
				deletedAt: null,
				status: {
					notIn: [
						'SENDING',
						'SENT',
						'DELIVERED',
						'BOUNCED',
						'COMPLAINED',
						'REPLIED',
						'SKIPPED',
					],
				},
			},
			data: { status: 'SKIPPED', skipReason: input.reason },
		});
		if (input.prospect) {
			await tx.outreachProspect.updateMany({
				where: { id: input.prospect.id, status: 'QUEUED' },
				data: { status: input.prospect.to },
			});
		}
		await writeAuditLogTx(tx, input.audit);
		return count;
	});
}
