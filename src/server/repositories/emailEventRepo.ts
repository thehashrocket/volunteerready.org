import { prisma } from './prisma';

/**
 * Which of `addresses` already have a SENT event for this exact subject.
 *
 * ADVISORY, and the caller must treat it as such. Four reasons it cannot be a
 * hard gate:
 *
 *  1. `sendEmail` writes the SENT row fire-and-forget, so a missing row does not
 *     prove nothing was sent.
 *  2. A rejected send writes no row at all, so a genuine failure and a
 *     never-attempted send are indistinguishable here.
 *  3. `EmailEvent` carries no `orgId`, and the subject embeds only the org NAME
 *     — two orgs sharing a display name collide.
 *  4. The subject is rebuilt from the org's name as it stands NOW, while the
 *     stored one was built at send time — so a rename between the interrupted
 *     import and the recovery hides every earlier send from this query.
 *
 * Used to skip-and-report a resend, never to withhold one silently. (1), (2) and
 * (4) all fail toward re-sending, which is safe. (3) is the only one that fails
 * toward WITHHOLDING a notice — the dangerous direction, and the second reason a
 * hit is reported to the operator rather than acted on quietly.
 *
 * `to` + `eventType` is the leading pair of the `[to, eventType]` index; the
 * subject narrows an already-small result set and is not itself indexed.
 */
export async function findSentAddresses(
	addresses: readonly string[],
	subject: string,
): Promise<Set<string>> {
	if (addresses.length === 0) return new Set();

	const rows = await prisma.emailEvent.findMany({
		where: { to: { in: [...addresses] }, eventType: 'SENT', subject },
		select: { to: true },
		distinct: ['to'],
	});

	return new Set(rows.map((r) => r.to));
}

type WebhookEventType = 'SENT' | 'DELIVERED' | 'BOUNCED' | 'COMPLAINED';

/** True if this exact (message, recipient, event) was already recorded. */
export async function hasWebhookEvent(
	resendId: string,
	to: string,
	eventType: WebhookEventType,
): Promise<boolean> {
	const row = await prisma.emailEvent.findFirst({
		where: { resendId, to, eventType },
		select: { id: true },
	});
	return row !== null;
}

export async function createWebhookEvent(data: {
	resendId: string | null;
	to: string;
	subject: string;
	eventType: WebhookEventType;
	payload: object;
}): Promise<void> {
	await prisma.emailEvent.create({ data });
}

/**
 * Count one bounce for `email` and suppress once the count reaches `cap`.
 * `email` is the bare-lowercased key `sendEmail` reads (see the webhook route).
 */
export async function recordBounce(email: string, cap: number): Promise<void> {
	const now = new Date();
	await prisma.emailBounceStatus.upsert({
		where: { email },
		create: { email, bounceCount: 1, lastBouncedAt: now, suppressedAt: null },
		update: { bounceCount: { increment: 1 }, lastBouncedAt: now },
	});
	const updated = await prisma.emailBounceStatus.findUnique({
		where: { email },
		select: { bounceCount: true, suppressedAt: true },
	});
	if (updated && updated.bounceCount >= cap && !updated.suppressedAt) {
		await prisma.emailBounceStatus.update({
			where: { email },
			data: { suppressedAt: now },
		});
	}
}

/**
 * A spam complaint suppresses immediately. `sendEmail` only skips an address
 * whose count is at least the cap AND has `suppressedAt`, so both are raised;
 * an existing higher count is kept.
 */
export async function recordComplaint(
	email: string,
	cap: number,
): Promise<void> {
	const now = new Date();
	const existing = await prisma.emailBounceStatus.findUnique({
		where: { email },
		select: { bounceCount: true, suppressedAt: true },
	});
	await prisma.emailBounceStatus.upsert({
		where: { email },
		create: { email, bounceCount: cap, lastBouncedAt: now, suppressedAt: now },
		update: {
			bounceCount: Math.max(existing?.bounceCount ?? 0, cap),
			lastBouncedAt: now,
			suppressedAt: existing?.suppressedAt ?? now,
		},
	});
}

export type OutreachFeedRow = {
	id: string;
	resendId: string | null;
	to: string;
	eventType: string;
	createdAt: Date;
};

/**
 * Webhook-sourced events after a (createdAt, id) cursor, oldest first.
 * Callers pass only webhook-only types (DELIVERED/BOUNCED/COMPLAINED); `sendEmail`
 * writes SENT and SUPPRESSED_UNCLAIMED itself, so those never belong in the feed.
 */
export async function listWebhookEventsAfter(args: {
	after: Date;
	afterId: string | null;
	eventTypes: readonly WebhookEventType[];
	limit: number;
}): Promise<OutreachFeedRow[]> {
	return prisma.emailEvent.findMany({
		where: {
			eventType: { in: [...args.eventTypes] },
			resendId: { not: null },
			OR: [
				{ createdAt: { gt: args.after } },
				...(args.afterId
					? [{ createdAt: args.after, id: { gt: args.afterId } }]
					: []),
			],
		},
		orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
		take: args.limit,
		select: {
			id: true,
			resendId: true,
			to: true,
			eventType: true,
			createdAt: true,
		},
	});
}

/** Newest webhook-recorded event of the given types (liveness signal). */
export async function findLatestWebhookEventAt(
	eventTypes: readonly WebhookEventType[],
): Promise<Date | null> {
	const row = await prisma.emailEvent.findFirst({
		where: { eventType: { in: [...eventTypes] }, resendId: { not: null } },
		orderBy: { createdAt: 'desc' },
		select: { createdAt: true },
	});
	return row?.createdAt ?? null;
}
