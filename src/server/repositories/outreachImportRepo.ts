import type { OutreachTrack } from '@/prisma/generated/client';
import type {
	PlannedInbound,
	PlannedMessage,
	PlannedProspect,
	PlannedSuppression,
} from '@/server/domain/outreach-import';
import { prisma } from './prisma';

/**
 * Prisma access for the one-time Hermes import (#324). Every write here is
 * keyed so a second run finds what the first wrote: prospects on the live org
 * key, messages on their `import/<leadId>/<touch>` idempotency key, inbound on
 * the Resend receiving id or RFC Message-ID, suppressions on their whole
 * target. The service owns the loop and the reporting.
 */

export type UpsertOutcome = 'created' | 'updated' | 'existing' | 'conflict';

export async function upsertImportedProspect(
	p: PlannedProspect,
): Promise<{ id: string | null; outcome: UpsertOutcome }> {
	const data = {
		track: p.track,
		orgName: p.orgName,
		orgKey: p.orgKey,
		state: p.state,
		county: p.county,
		segment: p.segment,
		priority: p.priority,
		website: p.website,
		domain: p.domain,
		contactName: p.contactName,
		email: p.email,
		phone: p.phone,
		evidence: p.evidence ?? undefined,
		notes: p.notes,
		status: p.status,
		externalLeadId: p.externalLeadId,
	};
	const existing = await prisma.outreachProspect.findFirst({
		where: { orgKey: p.orgKey, deletedAt: null },
		select: { id: true, externalLeadId: true },
	});
	if (!existing) {
		const created = await prisma.outreachProspect.create({
			data,
			select: { id: true },
		});
		return { id: created.id, outcome: 'created' };
	}
	// A live row under another Hermes lead id is a different record that
	// normalized to the same org: overwriting it would merge two sequences.
	if (
		existing.externalLeadId !== null &&
		existing.externalLeadId !== p.externalLeadId
	) {
		return { id: existing.id, outcome: 'conflict' };
	}
	await prisma.outreachProspect.update({ where: { id: existing.id }, data });
	return { id: existing.id, outcome: 'updated' };
}

export async function ensureImportBatch(track: OutreachTrack): Promise<string> {
	const existing = await prisma.outreachBatch.findFirst({
		where: { source: 'IMPORT', track, deletedAt: null },
		select: { id: true },
	});
	if (existing) return existing.id;
	const created = await prisma.outreachBatch.create({
		data: {
			track,
			source: 'IMPORT',
			status: 'SENT',
			reviewNote:
				'Sent by Hermes before cutover; imported as history. Nothing in this batch is ever sent.',
		},
		select: { id: true },
	});
	return created.id;
}

export async function upsertImportedMessage(
	m: PlannedMessage,
	ids: { prospectId: string; batchId: string },
): Promise<UpsertOutcome> {
	const existing = await prisma.outreachMessage.findUnique({
		where: { idempotencyKey: m.idempotencyKey },
		select: { id: true, prospectId: true },
	});
	if (existing)
		return existing.prospectId === ids.prospectId ? 'existing' : 'conflict';
	const taken = await prisma.outreachMessage.findUnique({
		where: { prospectId_touch: { prospectId: ids.prospectId, touch: m.touch } },
		select: { id: true },
	});
	if (taken) return 'conflict';
	await prisma.outreachMessage.create({
		data: {
			prospectId: ids.prospectId,
			batchId: ids.batchId,
			touch: m.touch,
			toEmail: m.toEmail,
			subject: m.subject,
			text: m.text,
			html: m.html,
			payloadHash: m.payloadHash,
			idempotencyKey: m.idempotencyKey,
			sentAt: m.sentAt,
			resendId: m.resendId,
			status: 'SENT',
		},
	});
	return 'created';
}

export async function ensureImportedSuppression(
	s: PlannedSuppression,
	prospectId: string | null,
	now: Date,
): Promise<UpsertOutcome> {
	const existing = await prisma.outreachSuppression.findFirst({
		where: {
			reason: s.reason,
			email: s.email,
			orgKey: s.orgKey,
			domain: s.domain,
			deletedAt: null,
		},
		select: { id: true },
	});
	if (existing) return 'existing';
	await prisma.outreachSuppression.create({
		data: {
			reason: s.reason,
			email: s.email,
			orgKey: s.orgKey,
			domain: s.domain,
			prospectId,
			source: 'import',
			note: s.note,
			acknowledgedAt: s.acknowledged ? now : null,
		},
	});
	return 'created';
}

export async function upsertImportedInbound(
	i: PlannedInbound,
	prospectId: string | null,
): Promise<UpsertOutcome> {
	const existing = await prisma.outreachInboundMessage.findFirst({
		where: {
			OR: [
				{
					resendReceivingId: {
						in: [i.resendReceivingId, ...i.aliasReceivingIds],
					},
				},
				...(i.rfcMessageId ? [{ rfcMessageId: i.rfcMessageId }] : []),
			],
		},
		select: { id: true, prospectId: true },
	});
	if (existing) {
		// A row an earlier run stored unmatched picks up a match found since
		// (the matcher learned the contact mailbox's domain). Never re-points a
		// matched row.
		if (existing.prospectId === null && prospectId !== null) {
			await prisma.outreachInboundMessage.update({
				where: { id: existing.id },
				data: { prospectId },
			});
			return 'updated';
		}
		return 'existing';
	}
	await prisma.outreachInboundMessage.create({
		data: {
			resendReceivingId: i.resendReceivingId,
			rfcMessageId: i.rfcMessageId,
			fromEmail: i.fromEmail,
			toEmails: [],
			subject: i.subject,
			references: [],
			receivedAt: i.receivedAt,
			prospectId,
			classification: i.classification,
			classifiedAt: i.classification ? i.receivedAt : null,
			forwardedAt: i.forwardedAt,
			forwardResendId: i.forwardResendId,
		},
	});
	return 'created';
}
