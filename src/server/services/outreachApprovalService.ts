import { TRPCError } from '@trpc/server';
import type { OutreachBatchStatus } from '@/prisma/generated/client';
import {
	checkOutreachCopy,
	OUTREACH_DAILY_CAP,
	outreachApprovalHash,
	outreachMessageHash,
} from '@/server/domain/outreach';
import {
	type BatchAction,
	batchActionAllowed,
	canEditFromApprovalPage,
	messagesToRemove,
	projectedSendDates,
	WINDOW_PROBLEM_COPY,
	windowFromPacific,
	windowProblem,
	windowToPacific,
} from '@/server/domain/outreach-approval';
import {
	defaultSendWindow,
	pacificDayBounds,
} from '@/server/domain/outreach-schedule';
import { parseGateResults } from '@/server/domain/outreach-sender';
import {
	approveBatch as approveBatchRow,
	BatchChangedError,
	type BatchDetailRow,
	countBatchesByStatus,
	countSentBetween,
	editMessage as editMessageRow,
	findBatchDetail,
	findMessageWithBatch,
	holdBatch as holdBatchRow,
	listBatches,
	listRecentDeliveryProblems,
	listRecentInbound,
	listRecentSendRuns,
	rejectBatch as rejectBatchRow,
	removeMessages,
} from '@/server/repositories/outreachApprovalRepo';
import {
	acknowledgeComplaint as acknowledgeComplaintRow,
	findUnacknowledgedComplaints,
} from '@/server/repositories/outreachSenderRepo';

/**
 * The outreach approval page (#326): a platform admin reviews the agent's
 * batches and approves, edits, removes, rejects or holds them. This is the
 * only path to APPROVED, and every action writes an AuditLog row in the same
 * transaction as the change.
 *
 * The acting admin is always the REAL user, and nothing here runs while
 * impersonating: an approval attributed to whoever was being impersonated
 * would be a lie in the audit log of the one action that most needs it true.
 */

export type ApprovalActor = { userId: string };

const CHANGED_MESSAGE =
	'This batch changed since you opened it. Reload and review it again.';

function refuse(
	code: 'BAD_REQUEST' | 'NOT_FOUND' | 'CONFLICT' | 'PRECONDITION_FAILED',
	message: string,
): never {
	throw new TRPCError({ code, message });
}

async function orChanged<T>(write: Promise<T>): Promise<T> {
	try {
		return await write;
	} catch (err) {
		if (err instanceof BatchChangedError) refuse('CONFLICT', CHANGED_MESSAGE);
		throw err;
	}
}

function allowed(
	action: BatchAction,
	batch: { status: OutreachBatchStatus; source: 'AGENT' | 'IMPORT' },
	statuses: BatchDetailRow['messages'][number]['status'][],
) {
	return batchActionAllowed(action, { ...batch, messageStatuses: statuses });
}

function approvalHashOf(batch: BatchDetailRow): string {
	return outreachApprovalHash(
		batch.messages.map((m) => ({
			id: m.id,
			touch: m.touch,
			toEmail: m.toEmail,
			subject: m.subject,
			text: m.text,
			html: m.html,
		})),
	);
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function getOutreachDashboard(now: Date = new Date()) {
	const today = pacificDayBounds(now);
	const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
	const [counts, sentToday, problems, runs, complaints] = await Promise.all([
		countBatchesByStatus(),
		countSentBetween(today.start, today.end),
		listRecentDeliveryProblems(weekAgo, 20),
		listRecentSendRuns(5),
		findUnacknowledgedComplaints(),
	]);
	return {
		batchCounts: Object.fromEntries(
			counts.map((c) => [c.status, c._count._all]),
		) as Partial<Record<OutreachBatchStatus, number>>,
		sentToday,
		deliveryProblems: problems,
		sendRuns: runs.map(({ gateResults, ...run }) => ({
			...run,
			gates: parseGateResults(gateResults),
		})),
		// Every unacknowledged complaint, however old: this is the list the
		// sender's brake reads, so the page must show all of it, not the last
		// week's twenty delivery problems.
		unacknowledgedComplaints: complaints,
		dailyCap: OUTREACH_DAILY_CAP,
	};
}

/**
 * Acknowledge a complaint (#328). The sender refuses to run while any
 * complaint is unacknowledged; acknowledging is an admin saying they have
 * looked at it. The suppression itself stays: that address and org are never
 * mailed again either way.
 */
export async function acknowledgeOutreachComplaint(
	input: { suppressionId: string },
	actor: ApprovalActor,
	now: Date = new Date(),
) {
	const done = await acknowledgeComplaintRow({
		suppressionId: input.suppressionId,
		userId: actor.userId,
		now,
		audit: {
			actorId: actor.userId,
			action: 'OUTREACH_COMPLAINT_ACKNOWLEDGED',
			entityType: 'OutreachSuppression',
			entityId: input.suppressionId,
		},
	});
	if (!done) {
		refuse(
			'NOT_FOUND',
			'That complaint is already acknowledged, or it no longer exists.',
		);
	}
}

export function listOutreachBatches(
	statuses: OutreachBatchStatus[],
	limit = 50,
) {
	return listBatches({ statuses, limit });
}

export function listOutreachInbound(limit = 50) {
	return listRecentInbound(limit);
}

/**
 * A batch as the approver reviews it: every message rendered as it will
 * send, the evidence behind each prospect, the dates each touch would go
 * out, what the approver may do, and the hash their approval will pin.
 */
export async function getOutreachBatch(
	batchId: string,
	now: Date = new Date(),
) {
	const batch = await findBatchDetail(batchId);
	if (!batch) refuse('NOT_FOUND', 'No such batch.');
	const statuses = batch.messages.map((m) => m.status);
	const suggestedWindow =
		batch.windowStart && batch.windowEnd && batch.windowEnd > now
			? { start: batch.windowStart, end: batch.windowEnd }
			: defaultSendWindow(now);
	return {
		...batch,
		approvalHash: undefined,
		currentHash: approvalHashOf(batch),
		/** True when the stored approval still matches every message's copy. */
		approvalMatches:
			batch.approvalHash !== null &&
			batch.approvalHash === approvalHashOf(batch),
		actions: {
			approve: allowed('APPROVE', batch, statuses),
			reject: allowed('REJECT', batch, statuses),
			hold: allowed('HOLD', batch, statuses),
			edit: allowed('EDIT', batch, statuses),
			remove: allowed('REMOVE', batch, statuses),
		},
		suggestedWindow: windowToPacific(suggestedWindow),
		projectedDates: projectedSendDates(batch.track, suggestedWindow.start),
		messages: batch.messages.map((m) => ({
			...m,
			editable:
				allowed('EDIT', batch, statuses) && canEditFromApprovalPage(m.status),
		})),
	};
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export async function approveOutreachBatch(
	input: {
		batchId: string;
		date: string;
		start: string;
		end: string;
		expectedHash: string;
	},
	actor: ApprovalActor,
	postalAddress: string,
	now: Date = new Date(),
) {
	const batch = await findBatchDetail(input.batchId);
	if (!batch) refuse('NOT_FOUND', 'No such batch.');
	if (
		!allowed(
			'APPROVE',
			batch,
			batch.messages.map((m) => m.status),
		)
	) {
		refuse(
			'PRECONDITION_FAILED',
			`A ${batch.status.toLowerCase().replace('_', ' ')} batch can't be approved.`,
		);
	}
	const window = windowFromPacific(input);
	const problem = windowProblem(window, now);
	if (problem) refuse('BAD_REQUEST', WINDOW_PROBLEM_COPY[problem]);

	const hash = approvalHashOf(batch);
	if (hash !== input.expectedHash) refuse('CONFLICT', CHANGED_MESSAGE);

	// The agent API checked the copy at submission, but an approver's edit or
	// a changed footer address since then would otherwise reach the sender.
	for (const m of batch.messages) {
		if (m.status === 'SKIPPED') continue;
		if (
			checkOutreachCopy({ text: m.text, html: m.html, postalAddress }).length >
			0
		) {
			refuse(
				'PRECONDITION_FAILED',
				`The ${m.touch} to ${m.toEmail} fails the copy check. Edit it before approving.`,
			);
		}
	}

	await orChanged(
		approveBatchRow({
			expected: { batchId: batch.id, updatedAt: batch.updatedAt },
			approverId: actor.userId,
			approvalHash: hash,
			window,
			now,
			audit: {
				actorId: actor.userId,
				action:
					batch.status === 'HELD'
						? 'OUTREACH_BATCH_REAPPROVED'
						: 'OUTREACH_BATCH_APPROVED',
				entityType: 'OutreachBatch',
				entityId: batch.id,
				metadata: {
					approvalHash: hash,
					windowStart: window.start.toISOString(),
					windowEnd: window.end.toISOString(),
					messages: batch.messages.filter((m) => m.status !== 'SKIPPED').length,
					previousStatus: batch.status,
				},
			},
		}),
	);
	return { approvalHash: hash };
}

export async function rejectOutreachBatch(
	input: { batchId: string; note: string },
	actor: ApprovalActor,
) {
	const batch = await findBatchDetail(input.batchId);
	if (!batch) refuse('NOT_FOUND', 'No such batch.');
	if (
		!allowed(
			'REJECT',
			batch,
			batch.messages.map((m) => m.status),
		)
	) {
		refuse(
			'PRECONDITION_FAILED',
			'Only a batch with nothing sent yet can be rejected. Hold it instead.',
		);
	}
	await orChanged(
		rejectBatchRow({
			expected: { batchId: batch.id, updatedAt: batch.updatedAt },
			note: input.note,
			audit: {
				actorId: actor.userId,
				action: 'OUTREACH_BATCH_REJECTED',
				entityType: 'OutreachBatch',
				entityId: batch.id,
				metadata: { note: input.note, previousStatus: batch.status },
			},
		}),
	);
}

export async function holdOutreachBatch(
	input: { batchId: string; reason: string },
	actor: ApprovalActor,
) {
	const batch = await findBatchDetail(input.batchId);
	if (!batch) refuse('NOT_FOUND', 'No such batch.');
	if (
		!allowed(
			'HOLD',
			batch,
			batch.messages.map((m) => m.status),
		)
	) {
		refuse(
			'PRECONDITION_FAILED',
			'Only an approved batch with something left to send can be held.',
		);
	}
	await orChanged(
		holdBatchRow({
			expected: { batchId: batch.id, updatedAt: batch.updatedAt },
			reason: input.reason,
			audit: {
				actorId: actor.userId,
				action: 'OUTREACH_BATCH_HELD',
				entityType: 'OutreachBatch',
				entityId: batch.id,
				metadata: { reason: input.reason, previousStatus: batch.status },
			},
		}),
	);
}

/**
 * Change a message's copy. The batch goes back to PENDING_APPROVAL however
 * far along it was: the approval covered the old words, not these.
 */
export async function editOutreachMessage(
	input: { messageId: string; subject: string; text: string; html: string },
	actor: ApprovalActor,
	postalAddress: string,
) {
	const message = await findMessageWithBatch(input.messageId);
	if (!message) refuse('NOT_FOUND', 'No such message.');
	const { batch } = message;
	if (
		!allowed(
			'EDIT',
			batch,
			batch.messages.map((m) => m.status),
		) ||
		!canEditFromApprovalPage(message.status)
	) {
		refuse(
			'PRECONDITION_FAILED',
			"This message has gone out or was removed, so it can't be edited.",
		);
	}
	const issues = checkOutreachCopy({
		text: input.text,
		html: input.html,
		postalAddress,
	});
	if (issues.length > 0) {
		const first = issues[0];
		const what =
			first.code === 'MISSING_POSTAL_FOOTER'
				? 'the postal address footer'
				: first.code === 'MISSING_OPT_OUT'
					? 'an opt-out line'
					: `UTM tags on ${first.url}`;
		refuse(
			'BAD_REQUEST',
			`The ${first.part === 'html' ? 'HTML' : 'text'} version is missing ${what}.`,
		);
	}
	await orChanged(
		editMessageRow({
			expected: { batchId: batch.id, updatedAt: batch.updatedAt },
			messageId: message.id,
			expectedStatus: message.status,
			copy: {
				subject: input.subject,
				text: input.text,
				html: input.html,
				payloadHash: outreachMessageHash({
					toEmail: message.toEmail,
					...input,
				}),
			},
			audit: {
				actorId: actor.userId,
				action: 'OUTREACH_MESSAGE_EDITED',
				entityType: 'OutreachMessage',
				entityId: message.id,
				metadata: {
					batchId: batch.id,
					touch: message.touch,
					previousBatchStatus: batch.status,
				},
			},
		}),
	);
}

/**
 * Take a message out of its batch. Later touches for the same prospect go
 * with it; removing a T1 takes the prospect out of the batch and parks it in
 * MANUAL_REVIEW, where the agent can't draft it again until a person decides.
 * The approval stands for the rest of the batch.
 */
export async function removeOutreachMessage(
	input: { messageId: string; reason?: string },
	actor: ApprovalActor,
) {
	const message = await findMessageWithBatch(input.messageId);
	if (!message) refuse('NOT_FOUND', 'No such message.');
	const { batch } = message;
	if (
		!allowed(
			'REMOVE',
			batch,
			batch.messages.map((m) => m.status),
		)
	) {
		refuse('PRECONDITION_FAILED', 'Nothing in this batch can be removed.');
	}
	const ids = messagesToRemove(
		message,
		batch.messages.filter((m) => m.prospectId === message.prospectId),
		batch.track,
	);
	if (ids.length === 0)
		refuse(
			'PRECONDITION_FAILED',
			'This message has already gone out or been removed.',
		);
	const reason = `REMOVED_BY_APPROVER${input.reason ? `: ${input.reason}` : ''}`;
	const removed = await orChanged(
		removeMessages({
			expected: { batchId: batch.id, updatedAt: batch.updatedAt },
			messageIds: ids,
			reason,
			prospect:
				message.touch === 'T1'
					? { id: message.prospectId, to: 'MANUAL_REVIEW' }
					: null,
			audit: {
				actorId: actor.userId,
				action: 'OUTREACH_MESSAGE_REMOVED',
				entityType: 'OutreachMessage',
				entityId: message.id,
				metadata: {
					batchId: batch.id,
					touch: message.touch,
					removed: ids,
					reason: input.reason ?? null,
				},
			},
		}),
	);
	return { removed };
}
