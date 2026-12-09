import type {
	OutreachInboundClassification,
	OutreachMessageStatus,
	OutreachProspectStatus,
	OutreachSuppressionReason,
	OutreachTouch,
	OutreachTrack,
	Prisma,
	PrismaClient,
} from '@/prisma/generated/client';
import { ProspectMovedError } from '@/server/domain/outreach-agent';
import type { AuditLogInput } from './auditRepo';
import { writeAuditLogTx } from './auditRepo';
import { prisma } from './prisma';

/**
 * Prisma access for the outreach agent API (#325). The service decides; these
 * read and write. Every write the agent can cause goes through a function
 * here that takes no status from the caller except the ones the service
 * computed.
 */

type TxClient = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

// ---------------------------------------------------------------------------
// Prospects
// ---------------------------------------------------------------------------

const prospectMatchSelect = {
	id: true,
	track: true,
	status: true,
	orgKey: true,
	email: true,
	domain: true,
} as const;

export type ProspectMatchRow = {
	id: string;
	track: OutreachTrack;
	status: OutreachProspectStatus;
	orgKey: string;
	email: string | null;
	domain: string | null;
};

/** The live prospect an org key, domain or address already belongs to. */
export async function findLiveProspectBy(
	where: { orgKey: string } | { domain: { in: string[] } } | { email: string },
): Promise<ProspectMatchRow | null> {
	return prisma.outreachProspect.findFirst({
		where: { ...where, deletedAt: null },
		orderBy: { createdAt: 'asc' },
		select: prospectMatchSelect,
	});
}

export type ProspectResearch = {
	county: string | null;
	segment: string | null;
	priority: string | null;
	website: string | null;
	domain: string | null;
	contactName: string | null;
	contactRole: string | null;
	email: string | null;
	phone: string | null;
	evidence: Prisma.InputJsonValue;
	warnings: Prisma.InputJsonValue | undefined;
	notes: string | null;
};

export async function createAgentProspect(data: {
	track: OutreachTrack;
	orgName: string;
	orgKey: string;
	state: string;
	status: OutreachProspectStatus;
	research: ProspectResearch;
}): Promise<{ id: string }> {
	return prisma.outreachProspect.create({
		data: {
			track: data.track,
			orgName: data.orgName,
			orgKey: data.orgKey,
			state: data.state,
			status: data.status,
			...data.research,
		},
		select: { id: true },
	});
}

/**
 * Refresh a prospect's research. Conditional on the status the service read,
 * so a prospect that was queued in between is left alone; returns false then.
 */
export async function updateProspectResearch(
	id: string,
	expectedStatus: OutreachProspectStatus,
	research: Partial<ProspectResearch>,
): Promise<boolean> {
	const { count } = await prisma.outreachProspect.updateMany({
		where: { id, status: expectedStatus, deletedAt: null },
		data: research,
	});
	return count === 1;
}

// ---------------------------------------------------------------------------
// Suppressions
// ---------------------------------------------------------------------------

export type SuppressionRow = {
	orgKey: string | null;
	email: string | null;
	domain: string | null;
	reason: OutreachSuppressionReason;
};

/** Live suppressions that could touch any of these keys. */
export async function findSuppressionsFor(keys: {
	orgKeys: string[];
	emails: string[];
	domains: string[];
}): Promise<SuppressionRow[]> {
	const or: Prisma.OutreachSuppressionWhereInput[] = [];
	if (keys.orgKeys.length) or.push({ orgKey: { in: keys.orgKeys } });
	if (keys.emails.length) or.push({ email: { in: keys.emails } });
	if (keys.domains.length) or.push({ domain: { in: keys.domains } });
	if (or.length === 0) return [];
	return prisma.outreachSuppression.findMany({
		where: { deletedAt: null, OR: or },
		select: { orgKey: true, email: true, domain: true, reason: true },
	});
}

// ---------------------------------------------------------------------------
// Batches
// ---------------------------------------------------------------------------

export type BatchProspectRow = {
	id: string;
	track: OutreachTrack;
	orgKey: string;
	email: string | null;
	domain: string | null;
	status: OutreachProspectStatus;
	messages: {
		id: string;
		touch: OutreachTouch;
		status: string;
		batch: { status: string };
	}[];
};

export async function findBatchProspects(
	ids: string[],
): Promise<BatchProspectRow[]> {
	return prisma.outreachProspect.findMany({
		where: { id: { in: ids }, deletedAt: null },
		select: {
			...prospectMatchSelect,
			// Every message, deleted or not: (prospectId, touch) is unique over
			// all of them.
			messages: {
				select: {
					id: true,
					touch: true,
					status: true,
					batch: { select: { status: true } },
				},
			},
		},
	});
}

export type NewBatchMessage = {
	id: string;
	prospectId: string;
	touch: OutreachTouch;
	toEmail: string;
	subject: string;
	text: string;
	html: string;
	payloadHash: string;
	idempotencyKey: string;
};

/**
 * Create a PENDING_APPROVAL batch and its DRAFT messages, and move each
 * prospect from the status the service checked to QUEUED, in one
 * transaction. Draft messages left by a rejected batch are cleared first so
 * the prospect can be drafted again. Throws `ProspectMovedError` if any
 * prospect changed status in between.
 */
export async function createAgentBatch(input: {
	track: OutreachTrack;
	prospects: { id: string; status: OutreachProspectStatus }[];
	replaceMessageIds: string[];
	messages: NewBatchMessage[];
	audit: Omit<AuditLogInput, 'entityId'>;
}): Promise<{ id: string }> {
	return prisma.$transaction(async (tx) => {
		if (input.replaceMessageIds.length > 0) {
			await tx.outreachMessage.deleteMany({
				where: {
					id: { in: input.replaceMessageIds },
					status: 'DRAFT',
					batch: { status: 'REJECTED' },
				},
			});
		}
		for (const p of input.prospects) {
			const { count } = await tx.outreachProspect.updateMany({
				where: { id: p.id, status: p.status, deletedAt: null },
				data: { status: 'QUEUED' },
			});
			if (count !== 1) throw new ProspectMovedError(p.id);
		}
		const batch = await tx.outreachBatch.create({
			data: {
				track: input.track,
				source: 'AGENT',
				status: 'PENDING_APPROVAL',
			},
			select: { id: true },
		});
		await tx.outreachMessage.createMany({
			data: input.messages.map((m) => ({
				...m,
				batchId: batch.id,
				status: 'DRAFT' as const,
			})),
		});
		await writeAuditLogTx(tx, { ...input.audit, entityId: batch.id });
		return batch;
	});
}

// ---------------------------------------------------------------------------
// Inbound classification
// ---------------------------------------------------------------------------

export type InboundForClassification = {
	id: string;
	fromEmail: string;
	classification: OutreachInboundClassification | null;
	prospect: {
		id: string;
		orgKey: string;
		email: string | null;
		status: OutreachProspectStatus;
		deletedAt: Date | null;
	} | null;
};

export async function findInboundForClassification(
	id: string,
): Promise<InboundForClassification | null> {
	return prisma.outreachInboundMessage.findFirst({
		where: { id, deletedAt: null },
		select: {
			id: true,
			fromEmail: true,
			classification: true,
			prospect: {
				select: {
					id: true,
					orgKey: true,
					email: true,
					status: true,
					deletedAt: true,
				},
			},
		},
	});
}

/** Everything a classification changes, in one transaction. */
export async function applyInboundClassification(input: {
	inboundId: string;
	classification: OutreachInboundClassification;
	now: Date;
	suppression: {
		prospectId: string | null;
		orgKey: string | null;
		email: string | null;
		reason: OutreachSuppressionReason;
		note: string | null;
	} | null;
	prospectStatus: {
		id: string;
		from: OutreachProspectStatus;
		to: OutreachProspectStatus;
	} | null;
	skipFollowUps: {
		prospectId: string;
		statuses: readonly OutreachMessageStatus[];
		reason: string;
	} | null;
	releaseFollowUps: { prospectId: string; pauseReason: string } | null;
	audit: AuditLogInput;
}): Promise<{ classified: boolean; skipped: number; released: number }> {
	return prisma.$transaction(async (tx) => {
		// Claim the classification: only an unclassified row moves, so two
		// concurrent calls can't both apply effects.
		const { count } = await tx.outreachInboundMessage.updateMany({
			where: { id: input.inboundId, classification: null, deletedAt: null },
			data: { classification: input.classification, classifiedAt: input.now },
		});
		if (count !== 1) return { classified: false, skipped: 0, released: 0 };

		if (input.suppression) await ensureSuppression(tx, input.suppression);

		if (input.prospectStatus) {
			await tx.outreachProspect.updateMany({
				where: {
					id: input.prospectStatus.id,
					status: input.prospectStatus.from,
				},
				data: { status: input.prospectStatus.to },
			});
		}

		let skipped = 0;
		if (input.skipFollowUps) {
			const r = await tx.outreachMessage.updateMany({
				where: {
					prospectId: input.skipFollowUps.prospectId,
					deletedAt: null,
					status: { in: [...input.skipFollowUps.statuses] },
				},
				data: { status: 'SKIPPED', skipReason: input.skipFollowUps.reason },
			});
			skipped = r.count;
		}

		let released = 0;
		if (input.releaseFollowUps) {
			const where = {
				prospectId: input.releaseFollowUps.prospectId,
				deletedAt: null,
				status: 'HELD' as const,
				skipReason: input.releaseFollowUps.pauseReason,
			};
			// A dated follow-up goes back to SCHEDULED. A T1 goes back to
			// APPROVED even though approval dated it: the sender claims T1s
			// from APPROVED, so a released T1 marked SCHEDULED would never send.
			const scheduled = await tx.outreachMessage.updateMany({
				where: { ...where, touch: { not: 'T1' }, scheduledFor: { not: null } },
				data: { status: 'SCHEDULED', skipReason: null },
			});
			const approved = await tx.outreachMessage.updateMany({
				where: {
					...where,
					OR: [{ touch: 'T1' }, { scheduledFor: null }],
				},
				data: { status: 'APPROVED', skipReason: null },
			});
			released = scheduled.count + approved.count;
		}

		await writeAuditLogTx(tx, input.audit);
		return { classified: true, skipped, released };
	});
}

async function ensureSuppression(
	tx: TxClient,
	s: {
		prospectId: string | null;
		orgKey: string | null;
		email: string | null;
		reason: OutreachSuppressionReason;
		note: string | null;
	},
): Promise<void> {
	const existing = await tx.outreachSuppression.findFirst({
		where: {
			reason: s.reason,
			orgKey: s.orgKey,
			email: s.email,
			domain: null,
			deletedAt: null,
		},
		select: { id: true },
	});
	if (existing) return;
	await tx.outreachSuppression.create({
		data: {
			prospectId: s.prospectId,
			orgKey: s.orgKey,
			email: s.email,
			reason: s.reason,
			source: 'agent',
			note: s.note,
		},
	});
}

// ---------------------------------------------------------------------------
// Status feed
// ---------------------------------------------------------------------------

export type FeedCursor = { since: Date; afterId: string | null; limit: number };

/** `updatedAt` after the cursor, ties broken by id, oldest first. */
function feedWhere(c: FeedCursor) {
	return c.afterId
		? {
				OR: [
					{ updatedAt: { gt: c.since } },
					{ updatedAt: c.since, id: { gt: c.afterId } },
				],
			}
		: { updatedAt: { gte: c.since } };
}

const feedOrder = [{ updatedAt: 'asc' as const }, { id: 'asc' as const }];

// Deleted rows are included, with `deletedAt`, so the agent hears about them.

export function feedProspects(c: FeedCursor) {
	return prisma.outreachProspect.findMany({
		where: feedWhere(c),
		orderBy: feedOrder,
		take: c.limit + 1,
		select: {
			id: true,
			externalLeadId: true,
			track: true,
			orgName: true,
			orgKey: true,
			state: true,
			email: true,
			domain: true,
			status: true,
			updatedAt: true,
			deletedAt: true,
		},
	});
}

export function feedBatches(c: FeedCursor) {
	return prisma.outreachBatch.findMany({
		where: feedWhere(c),
		orderBy: feedOrder,
		take: c.limit + 1,
		select: {
			id: true,
			track: true,
			source: true,
			status: true,
			windowStart: true,
			windowEnd: true,
			approvedAt: true,
			reviewNote: true,
			heldReason: true,
			createdAt: true,
			updatedAt: true,
			deletedAt: true,
		},
	});
}

export function feedMessages(c: FeedCursor) {
	return prisma.outreachMessage.findMany({
		where: feedWhere(c),
		orderBy: feedOrder,
		take: c.limit + 1,
		select: {
			id: true,
			batchId: true,
			prospectId: true,
			touch: true,
			toEmail: true,
			subject: true,
			status: true,
			scheduledFor: true,
			sentAt: true,
			resendId: true,
			skipReason: true,
			lastError: true,
			updatedAt: true,
			deletedAt: true,
		},
	});
}

export function feedSuppressions(c: FeedCursor) {
	return prisma.outreachSuppression.findMany({
		where: feedWhere(c),
		orderBy: feedOrder,
		take: c.limit + 1,
		select: {
			id: true,
			prospectId: true,
			orgKey: true,
			email: true,
			domain: true,
			reason: true,
			source: true,
			note: true,
			acknowledgedAt: true,
			createdAt: true,
			updatedAt: true,
			deletedAt: true,
		},
	});
}

export function feedInbound(c: FeedCursor) {
	return prisma.outreachInboundMessage.findMany({
		where: feedWhere(c),
		orderBy: feedOrder,
		take: c.limit + 1,
		select: {
			id: true,
			fromEmail: true,
			toEmails: true,
			subject: true,
			text: true,
			html: true,
			receivedAt: true,
			prospectId: true,
			matchedMessageId: true,
			matchKind: true,
			classification: true,
			classifiedAt: true,
			forwardedAt: true,
			updatedAt: true,
			deletedAt: true,
		},
	});
}
