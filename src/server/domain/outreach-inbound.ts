import type { OutreachMessageStatus } from '@/prisma/generated/client';
import { emailDomain } from './outreach';
import { REPLY_PAUSE_PREFIX } from './outreach-agent';
import {
	extractEmailAddress,
	isVolunteerReadyAddress,
	parseMessageIds,
} from './outreach-reply-matching';

/**
 * Reply intake (#327): turning Resend's received mail into
 * `OutreachInboundMessage` rows.
 *
 * Resend's `email.received` webhook is only a notification, so the app fetches
 * the whole message by its receiving id. The backstop cron lists received mail
 * and runs the same intake for anything the webhook missed.
 *
 * The order that matters: store, match, pause, THEN forward and classify. A
 * reply pauses its org's pending sends in the same transaction that stores it,
 * so nothing that runs afterwards (a failed forward, an agent that never
 * classifies) can leave a follow-up scheduled after someone wrote back.
 */

export const RECEIVED_EVENT_TYPE = 'email.received';

/**
 * Unsent statuses a reply pauses. DRAFT is deliberately absent: releasing a
 * pause puts a message back to SCHEDULED or APPROVED, so pausing a draft
 * would let a release approve it without anyone approving it.
 */
export const REPLY_PAUSABLE_STATUSES = [
	'APPROVED',
	'SCHEDULED',
] as const satisfies readonly OutreachMessageStatus[];

export function replyPauseReason(inboundId: string): string {
	return `${REPLY_PAUSE_PREFIX}${inboundId}`;
}

/** The fields of a received email the intake reads (Resend's GET shape). */
export type ReceivedEmail = {
	id: string;
	from: string;
	to: string[] | null;
	cc?: string[] | null;
	received_for?: string[] | null;
	subject: string | null;
	text: string | null;
	html: string | null;
	headers: Record<string, string> | null;
	message_id: string | null;
	created_at: string;
};

/** The listed form: no body or headers. */
export type ReceivedEmailSummary = Pick<
	ReceivedEmail,
	'id' | 'from' | 'to' | 'cc' | 'received_for' | 'created_at' | 'message_id'
>;

function addresses(email: ReceivedEmailSummary): string[] {
	return [
		...(email.to ?? []),
		...(email.cc ?? []),
		...(email.received_for ?? []),
	].filter((a): a is string => typeof a === 'string');
}

/**
 * Only mail to a volunteerready.org address is stored. Anything else on the
 * account (another domain's inbound, Resend's own notices) is ignored.
 */
export function isAddressedToUs(email: ReceivedEmailSummary): boolean {
	return addresses(email).some(isVolunteerReadyAddress);
}

/** A header by name, case-insensitively; null when absent or empty. */
export function headerValue(
	headers: Record<string, string> | null | undefined,
	name: string,
): string | null {
	if (!headers) return null;
	const wanted = name.toLowerCase();
	for (const [key, value] of Object.entries(headers)) {
		if (key.toLowerCase() === wanted && typeof value === 'string') {
			return value.trim() || null;
		}
	}
	return null;
}

function bareMessageId(value: string | null | undefined): string | null {
	if (!value) return null;
	return parseMessageIds(value)[0] ?? (value.trim() || null);
}

export type InboundRecord = {
	resendReceivingId: string;
	rfcMessageId: string | null;
	fromEmail: string;
	toEmails: string[];
	subject: string;
	text: string | null;
	html: string | null;
	inReplyTo: string | null;
	references: string[];
	receivedAt: Date;
};

/** Map a fetched email to the row the intake stores. */
export function inboundRecordFrom(email: ReceivedEmail): InboundRecord {
	const receivedAt = new Date(email.created_at);
	return {
		resendReceivingId: email.id,
		rfcMessageId:
			bareMessageId(email.message_id) ??
			bareMessageId(headerValue(email.headers, 'message-id')),
		fromEmail: extractEmailAddress(email.from) ?? email.from.trim(),
		toEmails: [
			...new Set(
				addresses(email)
					.map((a) => extractEmailAddress(a))
					.filter((a): a is string => a !== null),
			),
		],
		subject: email.subject ?? '',
		text: email.text,
		html: email.html,
		inReplyTo: headerValue(email.headers, 'in-reply-to'),
		references: parseMessageIds(headerValue(email.headers, 'references')),
		receivedAt: Number.isNaN(receivedAt.getTime()) ? new Date() : receivedAt,
	};
}

/**
 * The sender's domain and each parent with at least two labels:
 * `mail.city.gov` → [`mail.city.gov`, `city.gov`]. The matcher accepts a
 * subdomain of a prospect's domain, so the candidate query has to look up
 * every suffix.
 */
export function senderDomainCandidates(from: string): string[] {
	const address = extractEmailAddress(from);
	const domain = address ? emailDomain(address) : null;
	if (!domain) return [];
	const labels = domain.split('.');
	const out: string[] = [];
	for (let i = 0; i <= labels.length - 2; i++) {
		out.push(labels.slice(i).join('.'));
	}
	return out;
}

/** Every Message-ID an inbound points at, In-Reply-To first. */
export function referencedMessageIds(record: InboundRecord): string[] {
	return [
		...new Set([...parseMessageIds(record.inReplyTo), ...record.references]),
	];
}

// ---------------------------------------------------------------------------
// Forwarding
// ---------------------------------------------------------------------------

export type ForwardConfig = { enabled: false } | { enabled: true; to: string };

/**
 * Forwarding to the operator inbox stays off until cutover: while Hermes
 * still forwards, both would. `OUTREACH_FORWARD_ENABLED=true` turns it on and
 * needs `OUTREACH_FORWARD_TO`; on without an address is treated as off, and
 * the intake logs it rather than failing the webhook.
 */
export function forwardConfig(env: {
	OUTREACH_FORWARD_ENABLED?: string;
	OUTREACH_FORWARD_TO?: string;
}): ForwardConfig {
	if (env.OUTREACH_FORWARD_ENABLED?.trim().toLowerCase() !== 'true') {
		return { enabled: false };
	}
	const to = env.OUTREACH_FORWARD_TO?.trim();
	if (!to || !extractEmailAddress(to)) return { enabled: false };
	return { enabled: true, to };
}

// ---------------------------------------------------------------------------
// Backstop
// ---------------------------------------------------------------------------

/**
 * How far back the backstop lists. Hourly runs overlap by a wide margin, so a
 * run that fails or a Resend listing that lags is still covered by the next
 * one. Storage is idempotent, so the overlap costs only listing calls.
 */
export const BACKSTOP_LOOKBACK_HOURS = 48;
/** Pages per run (100 a page). A day's inbound is a few dozen. */
export const BACKSTOP_MAX_PAGES = 10;
/**
 * A stored row whose forward failed is retried by the backstop only while
 * it's this recent, so turning forwarding on never re-forwards history (the
 * import's rows are older, and carry Hermes's forward when it made one).
 */
export const FORWARD_RETRY_HOURS = 48;

export function hoursBefore(now: Date, hours: number): Date {
	return new Date(now.getTime() - hours * 60 * 60 * 1000);
}
