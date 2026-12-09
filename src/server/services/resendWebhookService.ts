import { normalizeEmail } from '@/server/domain/org-volunteer';
import { RECEIVED_EVENT_TYPE } from '@/server/domain/outreach-inbound';
import {
	MAX_REENABLE_CAP,
	OUTREACH_FEED_EVENT_TYPES,
	type OutreachFeedEventType,
	parseResendPayload,
	RESEND_EVENT_TYPE_MAP,
	type SvixHeaders,
	verifySvixSignature,
} from '@/server/domain/resend-webhook';
import {
	createWebhookEvent,
	findLatestWebhookEventAt,
	hasWebhookEvent,
	listWebhookEventsAfter,
	recordBounce,
	recordComplaint,
} from '@/server/repositories/emailEventRepo';
import { ingestReceivedEmail } from './outreachInboundService';

/** Signature failed or the body is unusable. Caller answers 4xx. */
export class ResendWebhookAuthError extends Error {}
/** Verification is impossible because the secret is unset. Caller answers 5xx so Resend retries once it is configured. */
export class ResendWebhookConfigError extends Error {}
export class ResendWebhookPayloadError extends Error {}

export type WebhookOutcome = { skipped: boolean; recorded: number };

/**
 * Verify and record one Resend webhook delivery.
 *
 * Every recipient row is idempotent on (resendId, recipient, eventType), so a
 * Svix retry of an already-recorded event changes nothing.
 */
export async function handleResendWebhook(
	rawBody: Buffer,
	headers: SvixHeaders,
	opts: { secret?: string; nowSeconds?: number } = {},
): Promise<WebhookOutcome> {
	const check = verifySvixSignature({
		secret: opts.secret ?? process.env.RESEND_WEBHOOK_SECRET,
		headers,
		rawBody,
		nowSeconds: opts.nowSeconds,
	});
	if (!check.ok) {
		if (check.reason === 'missing_secret') {
			throw new ResendWebhookConfigError('RESEND_WEBHOOK_SECRET is not set');
		}
		throw new ResendWebhookAuthError(check.reason);
	}

	const payload = parseResendPayload(rawBody);
	if (!payload) throw new ResendWebhookPayloadError('invalid payload');

	// Inbound mail (#327): the event only names the message, so the intake
	// fetches it. A Resend or database failure throws, the route answers 5xx,
	// and Svix retries; the intake is idempotent on the receiving id.
	if (payload.type === RECEIVED_EVENT_TYPE) {
		const receivingId = payload.data.email_id;
		if (typeof receivingId !== 'string' || !receivingId) {
			throw new ResendWebhookPayloadError('email.received without email_id');
		}
		const outcome = await ingestReceivedEmail(receivingId);
		return outcome.status === 'stored'
			? { skipped: false, recorded: 1 }
			: { skipped: true, recorded: 0 };
	}

	const eventType = RESEND_EVENT_TYPE_MAP[payload.type];
	if (!eventType) return { skipped: true, recorded: 0 };

	const resendId = payload.data.email_id ?? null;
	const recipients = Array.isArray(payload.data.to) ? payload.data.to : [];
	const subject =
		typeof payload.data.subject === 'string' ? payload.data.subject : '';

	let recorded = 0;
	for (const to of recipients) {
		if (typeof to !== 'string' || !to) continue;
		// TWO KEYS, deliberately: `EmailEvent.to` is canonical so webhook rows
		// file with the SENT rows `sendEmail` writes; `EmailBounceStatus.email`
		// stays bare-lowercased because that is the key `sendEmail` suppresses on.
		const eventKey = normalizeEmail(to);
		const bounceKey = to.toLowerCase();

		if (resendId && (await hasWebhookEvent(resendId, eventKey, eventType))) {
			continue;
		}
		await createWebhookEvent({
			resendId,
			to: eventKey,
			subject,
			eventType,
			payload: payload.data,
		});
		recorded += 1;

		if (eventType === 'BOUNCED') {
			await recordBounce(bounceKey, MAX_REENABLE_CAP);
		} else if (eventType === 'COMPLAINED') {
			await recordComplaint(bounceKey, MAX_REENABLE_CAP);
		}
	}
	return { skipped: false, recorded };
}

export const OUTREACH_FEED_MAX_LIMIT = 500;

export type OutreachFeedQuery = {
	since: Date;
	afterId: string | null;
	types: readonly OutreachFeedEventType[];
	limit: number;
};

/**
 * Parse the feed's query string. Returns null on anything malformed rather
 * than guessing, so a client bug can never silently widen or narrow the window.
 */
export function parseOutreachFeedQuery(
	params: URLSearchParams,
): OutreachFeedQuery | null {
	const sinceRaw = params.get('since');
	if (!sinceRaw) return null;
	const since = new Date(sinceRaw);
	if (Number.isNaN(since.getTime())) return null;

	const afterId = params.get('afterId');
	if (afterId !== null && !/^[a-z0-9]{1,64}$/i.test(afterId)) return null;

	const typesRaw = params.get('types');
	// `types=` present but empty is malformed, not "all": only an ABSENT param
	// means the default set.
	const types =
		typesRaw !== null
			? typesRaw.split(',').map((t) => t.trim().toUpperCase())
			: [...OUTREACH_FEED_EVENT_TYPES];
	if (
		types.length === 0 ||
		types.some(
			(t) => !(OUTREACH_FEED_EVENT_TYPES as readonly string[]).includes(t),
		)
	) {
		return null;
	}

	const limitRaw = params.get('limit');
	const limit = limitRaw === null ? 200 : Number(limitRaw);
	if (
		!Number.isInteger(limit) ||
		limit < 1 ||
		limit > OUTREACH_FEED_MAX_LIMIT
	) {
		return null;
	}

	return {
		since,
		afterId,
		types: types as OutreachFeedEventType[],
		limit,
	};
}

/**
 * Deliverability events for the outreach agent, oldest first, with a cursor.
 *
 * `latestEventAt` covers ALL feed types regardless of the filter: it is the
 * liveness signal. A caller that sees no complaints can only trust that if
 * DELIVERED events for its own recent sends are arriving too.
 */
export async function listOutreachFeed(query: OutreachFeedQuery) {
	const [rows, latestEventAt] = await Promise.all([
		listWebhookEventsAfter({
			after: query.since,
			afterId: query.afterId,
			eventTypes: query.types,
			limit: query.limit,
		}),
		findLatestWebhookEventAt(OUTREACH_FEED_EVENT_TYPES),
	]);
	const last = rows.at(-1);
	return {
		events: rows.map((r) => ({
			id: r.id,
			resendId: r.resendId,
			to: r.to,
			eventType: r.eventType,
			createdAt: r.createdAt.toISOString(),
		})),
		nextCursor:
			rows.length === query.limit && last
				? { since: last.createdAt.toISOString(), afterId: last.id }
				: null,
		latestEventAt: latestEventAt?.toISOString() ?? null,
	};
}
