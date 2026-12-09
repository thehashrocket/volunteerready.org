import {
	BACKSTOP_LOOKBACK_HOURS,
	BACKSTOP_MAX_PAGES,
	FORWARD_RETRY_HOURS,
	type ForwardConfig,
	forwardConfig,
	hoursBefore,
	inboundRecordFrom,
	isAddressedToUs,
	type ReceivedEmail,
	type ReceivedEmailSummary,
	referencedMessageIds,
	senderDomainCandidates,
} from '@/server/domain/outreach-inbound';
import {
	extractEmailAddress,
	matchOutreachReply,
} from '@/server/domain/outreach-reply-matching';
import { isUniqueViolationOn } from '@/server/lib/prisma-errors';
import { getFromEmail, getResend } from '@/server/lib/resend';
import {
	findReplyMatchCandidates,
	findStoredInbound,
	findStoredReceivingIds,
	listUnforwardedInbound,
	markInboundForwarded,
	storeInboundAndPause,
} from '@/server/repositories/outreachInboundRepo';

/**
 * Reply intake (#327). See `src/server/domain/outreach-inbound.ts` for the
 * ordering this keeps: store and pause in one transaction, forward after.
 */

/** Resend's receiving API, as the intake uses it. Injected in tests. */
export type ReceivingClient = {
	get(id: string): Promise<ReceivedEmail | null>;
	list(opts: {
		startDate: string;
		after?: string;
	}): Promise<{ data: ReceivedEmailSummary[]; hasMore: boolean }>;
	forward(opts: {
		emailId: string;
		to: string;
		from: string;
		idempotencyKey: string;
	}): Promise<string | null>;
};

/** A Resend call that failed. The webhook answers 5xx so Svix retries. */
export class ReceivingFetchError extends Error {}

export function resendReceivingClient(): ReceivingClient {
	const receiving = () => getResend().emails.receiving;
	return {
		async get(id) {
			const { data, error } = await receiving().get(id);
			if (error) {
				if (error.name === 'not_found') return null;
				throw new ReceivingFetchError(`get ${id}: ${error.name}`);
			}
			return data as ReceivedEmail | null;
		},
		async list({ startDate, after }) {
			const { data, error } = await receiving().list({
				startDate,
				limit: 100,
				...(after ? { after } : {}),
			});
			if (error || !data) {
				throw new ReceivingFetchError(`list: ${error?.name ?? 'no data'}`);
			}
			return { data: data.data, hasMore: data.has_more };
		},
		async forward({ emailId, to, from, idempotencyKey }) {
			const { data, error } = await receiving().forward(
				{ emailId, to, from, passthrough: true },
				{ idempotencyKey },
			);
			if (error || !data) return null;
			return data.id;
		},
	};
}

export type IntakeDeps = {
	client?: ReceivingClient;
	forward?: ForwardConfig;
	fromEmail?: () => string;
	now?: () => Date;
};

export type IntakeOutcome =
	| { status: 'duplicate' }
	| { status: 'not_found' }
	| { status: 'ignored' }
	| {
			status: 'stored';
			inboundId: string;
			matched: boolean;
			paused: number;
			forwarded: boolean;
	  };

function resolve(deps: IntakeDeps) {
	return {
		client: deps.client ?? resendReceivingClient(),
		forward:
			deps.forward ??
			forwardConfig({
				OUTREACH_FORWARD_ENABLED: process.env.OUTREACH_FORWARD_ENABLED,
				OUTREACH_FORWARD_TO: process.env.OUTREACH_FORWARD_TO,
			}),
		fromEmail: deps.fromEmail ?? getFromEmail,
		now: deps.now ?? (() => new Date()),
	};
}

async function forwardInbound(
	inboundId: string,
	receivingId: string,
	d: ReturnType<typeof resolve>,
): Promise<boolean> {
	if (!d.forward.enabled) return false;
	try {
		const forwardId = await d.client.forward({
			emailId: receivingId,
			to: d.forward.to,
			from: d.fromEmail(),
			// Resend dedupes on this, so a retry after a lost response
			// can't forward twice.
			idempotencyKey: `outreach-forward:${inboundId}`,
		});
		if (!forwardId) {
			console.error(`[outreach-inbound] forward failed for ${inboundId}`);
			return false;
		}
		await markInboundForwarded(inboundId, forwardId, d.now());
		return true;
	} catch (err) {
		// The row is stored and its sends are paused; the backstop retries the
		// forward. A failed forward must never fail the intake.
		console.error(`[outreach-inbound] forward threw for ${inboundId}:`, err);
		return false;
	}
}

/**
 * Store one received email by its Resend receiving id: fetch, filter to
 * volunteerready.org, dedupe, match, pause, forward. Idempotent.
 */
export async function ingestReceivedEmail(
	receivingId: string,
	deps: IntakeDeps = {},
): Promise<IntakeOutcome> {
	const d = resolve(deps);

	if (await findStoredInbound({ resendReceivingId: receivingId })) {
		return { status: 'duplicate' };
	}

	const email = await d.client.get(receivingId);
	if (!email) return { status: 'not_found' };
	if (!isAddressedToUs(email)) return { status: 'ignored' };

	const record = inboundRecordFrom(email);
	// One reply sent to two volunteerready.org aliases arrives as two receiving
	// ids with the same RFC Message-ID: store it once.
	if (
		record.rfcMessageId &&
		(await findStoredInbound({
			resendReceivingId: receivingId,
			rfcMessageId: record.rfcMessageId,
		}))
	) {
		return { status: 'duplicate' };
	}

	const messageIds = referencedMessageIds(record);
	const candidates = await findReplyMatchCandidates({
		messageIds,
		fromEmail: extractEmailAddress(record.fromEmail),
		domains: senderDomainCandidates(record.fromEmail),
	});
	const match = matchOutreachReply(
		{
			from: record.fromEmail,
			inReplyTo: record.inReplyTo,
			references: record.references,
		},
		candidates.sent,
		candidates.prospects,
	);

	let stored: { inboundId: string; paused: number };
	try {
		stored = await storeInboundAndPause({
			record,
			match,
			audit: {
				action: 'OUTREACH_INBOUND_RECEIVED',
				entityType: 'OutreachInboundMessage',
				metadata: {
					via: 'RESEND_RECEIVING',
					resendReceivingId: receivingId,
					matchKind: match?.kind ?? null,
					prospectIds: match?.prospectIds ?? [],
				},
			},
		});
	} catch (err) {
		if (
			isUniqueViolationOn(
				err,
				'OutreachInboundMessage_resendReceivingId_key',
			) ||
			isUniqueViolationOn(err, 'OutreachInboundMessage_rfcMessageId_key')
		) {
			return { status: 'duplicate' };
		}
		throw err;
	}

	const forwarded = await forwardInbound(stored.inboundId, receivingId, d);
	return {
		status: 'stored',
		inboundId: stored.inboundId,
		matched: match !== null,
		paused: stored.paused,
		forwarded,
	};
}

export type BackstopResult = {
	listed: number;
	stored: number;
	ignored: number;
	forwardsRetried: number;
	truncated: boolean;
};

/**
 * The backstop: list recent received mail and run the intake on anything not
 * stored, then retry recent forwards that failed. Runs hourly.
 */
export async function runInboundBackstop(
	deps: IntakeDeps = {},
): Promise<BackstopResult> {
	const d = resolve(deps);
	const now = d.now();
	const startDate = hoursBefore(now, BACKSTOP_LOOKBACK_HOURS).toISOString();

	const result: BackstopResult = {
		listed: 0,
		stored: 0,
		ignored: 0,
		forwardsRetried: 0,
		truncated: false,
	};

	let after: string | undefined;
	for (let page = 0; page < BACKSTOP_MAX_PAGES; page++) {
		const { data, hasMore } = await d.client.list({ startDate, after });
		result.listed += data.length;

		const ours = data.filter(isAddressedToUs);
		result.ignored += data.length - ours.length;
		const known = await findStoredReceivingIds(ours.map((e) => e.id));
		for (const email of ours) {
			if (known.has(email.id)) continue;
			const outcome = await ingestReceivedEmail(email.id, { ...deps, ...d });
			if (outcome.status === 'stored') result.stored += 1;
		}

		if (!hasMore || data.length === 0) break;
		after = data[data.length - 1].id;
		if (page === BACKSTOP_MAX_PAGES - 1) result.truncated = true;
	}

	if (d.forward.enabled) {
		const pending = await listUnforwardedInbound(
			hoursBefore(now, FORWARD_RETRY_HOURS),
			50,
		);
		for (const row of pending) {
			if (await forwardInbound(row.id, row.resendReceivingId, d)) {
				result.forwardsRetried += 1;
			}
		}
	}

	return result;
}
