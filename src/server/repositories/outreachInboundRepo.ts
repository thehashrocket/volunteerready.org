import type { OutreachReplyMatchKind, Prisma } from '@/prisma/generated/client';
import type { InboundRecord } from '@/server/domain/outreach-inbound';
import {
	REPLY_PAUSABLE_STATUSES,
	replyPauseReason,
} from '@/server/domain/outreach-inbound';
import type {
	ProspectRef,
	SentMessageRef,
} from '@/server/domain/outreach-reply-matching';
import type { AuditLogInput } from './auditRepo';
import { writeAuditLogTx } from './auditRepo';
import { prisma } from './prisma';

/** The stored row for a receiving id or an RFC Message-ID, if any. */
export async function findStoredInbound(keys: {
	resendReceivingId: string;
	rfcMessageId?: string | null;
}) {
	return prisma.outreachInboundMessage.findFirst({
		where: {
			OR: [
				{ resendReceivingId: keys.resendReceivingId },
				...(keys.rfcMessageId ? [{ rfcMessageId: keys.rfcMessageId }] : []),
			],
		},
		select: { id: true, forwardedAt: true },
	});
}

/** Receiving ids already stored, out of the given ones. */
export async function findStoredReceivingIds(
	ids: string[],
): Promise<Set<string>> {
	if (ids.length === 0) return new Set();
	const rows = await prisma.outreachInboundMessage.findMany({
		where: { resendReceivingId: { in: ids } },
		select: { resendReceivingId: true },
	});
	return new Set(rows.map((r) => r.resendReceivingId));
}

/**
 * Just the sent messages and prospects an inbound could match, so the pure
 * matcher runs over a handful of rows instead of the whole table.
 *
 * Sent messages: those whose Message-ID header or Resend id appears in the
 * inbound's In-Reply-To/References. Prospects: those with the sender's address,
 * or whose domain or mailbox sits at one of the sender's domain suffixes.
 */
export async function findReplyMatchCandidates(input: {
	messageIds: string[];
	fromEmail: string | null;
	domains: string[];
}): Promise<{ sent: SentMessageRef[]; prospects: ProspectRef[] }> {
	const localParts = [
		...new Set(input.messageIds.map((id) => id.split('@')[0]).filter(Boolean)),
	];
	const headerForms = input.messageIds.flatMap((id) => [id, `<${id}>`]);

	const sent =
		input.messageIds.length === 0
			? []
			: await prisma.outreachMessage.findMany({
					where: {
						deletedAt: null,
						OR: [
							{ messageIdHeader: { in: headerForms } },
							{ resendId: { in: localParts } },
						],
					},
					select: {
						id: true,
						prospectId: true,
						messageIdHeader: true,
						resendId: true,
					},
				});

	const prospectOr: Prisma.OutreachProspectWhereInput[] = [];
	if (input.fromEmail) prospectOr.push({ email: input.fromEmail });
	if (input.domains.length > 0) {
		prospectOr.push({ domain: { in: input.domains } });
		for (const d of input.domains) {
			// Plain equality on the stored, normalized address's tail; never a
			// case-insensitive LIKE (CLAUDE.md: `mode: 'insensitive'` is ILIKE).
			prospectOr.push({ email: { endsWith: `@${d}` } });
		}
	}
	const prospects =
		prospectOr.length === 0
			? []
			: await prisma.outreachProspect.findMany({
					where: { deletedAt: null, OR: prospectOr },
					select: { id: true, email: true, domain: true },
				});

	return { sent, prospects };
}

export type StoreInboundResult =
	| { stored: true; inboundId: string; paused: number }
	| { stored: false };

/**
 * Store an inbound message and, in the same transaction, pause every pending
 * send of the prospects it matched. The pause reason names the inbound row so
 * a classification can release exactly the sends this reply paused.
 *
 * A unique violation (the webhook and the backstop racing, or one reply
 * delivered to two aliases at once) rolls the whole transaction back; the
 * service catches it and reports the message as already stored.
 */
export async function storeInboundAndPause(input: {
	record: InboundRecord;
	match: {
		kind: OutreachReplyMatchKind;
		prospectIds: string[];
		messageId: string | null;
	} | null;
	audit: Omit<AuditLogInput, 'entityId'>;
}): Promise<{ inboundId: string; paused: number }> {
	const { record, match } = input;
	return prisma.$transaction(async (tx) => {
		const inbound = await tx.outreachInboundMessage.create({
			data: {
				...record,
				// One matched prospect is stored; several are all paused but none
				// is named, so a classification can't release the wrong org.
				prospectId:
					match?.prospectIds.length === 1 ? match.prospectIds[0] : null,
				matchedMessageId: match?.messageId ?? null,
				matchKind: match?.kind ?? null,
			},
			select: { id: true },
		});

		let paused = 0;
		if (match && match.prospectIds.length > 0) {
			const r = await tx.outreachMessage.updateMany({
				where: {
					prospectId: { in: match.prospectIds },
					deletedAt: null,
					status: { in: [...REPLY_PAUSABLE_STATUSES] },
				},
				data: { status: 'HELD', skipReason: replyPauseReason(inbound.id) },
			});
			paused = r.count;
		}

		await writeAuditLogTx(tx, {
			...input.audit,
			entityId: inbound.id,
			metadata: { ...input.audit.metadata, paused },
		});
		return { inboundId: inbound.id, paused };
	});
}

/** Record a forward. Conditional, so a retry never stamps over an earlier one. */
export async function markInboundForwarded(
	inboundId: string,
	forwardResendId: string,
	at: Date,
): Promise<boolean> {
	const { count } = await prisma.outreachInboundMessage.updateMany({
		where: { id: inboundId, forwardedAt: null },
		data: { forwardedAt: at, forwardResendId },
	});
	return count === 1;
}

/** Recent stored rows whose forward hasn't happened (failed or flag was off). */
export async function listUnforwardedInbound(since: Date, limit: number) {
	return prisma.outreachInboundMessage.findMany({
		where: {
			forwardedAt: null,
			deletedAt: null,
			receivedAt: { gte: since },
			createdAt: { gte: since },
		},
		orderBy: { receivedAt: 'asc' },
		take: limit,
		select: { id: true, resendReceivingId: true },
	});
}
