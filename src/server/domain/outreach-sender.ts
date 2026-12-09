import type {
	OutreachBatchStatus,
	OutreachInboundClassification,
	OutreachMessageStatus,
	OutreachProspectStatus,
	OutreachSuppressionReason,
	OutreachTouch,
	OutreachTrack,
} from '@/prisma/generated/client';
import { OUTREACH_DAILY_CAP, trackSendsTouch } from './outreach';
import {
	pacificDateOf,
	pacificWallTimeOf,
	weekdayOf,
} from './outreach-schedule';

/**
 * The outreach sender (#328): which approved messages go out on a run, and
 * which gate stops the rest. Everything here is pure; the service reads the
 * rows, asks these functions, and writes what they decide.
 *
 * Gates, from the design doc's Sender table:
 *
 *   Run      kill switch, config, send hours, complaint brake, daily cap
 *   Batch    approval hash matches; T1 window not past its end
 *   Message  suppression (email, org key, prospect), bounce suppression,
 *            a reply from the org, an earlier T1 to the org from any track
 *
 * A failed gate never retries itself: a batch or message it stops is HELD or
 * SKIPPED with the reason, and the run alerts the approver.
 */

// ---------------------------------------------------------------------------
// Run gates
// ---------------------------------------------------------------------------

export type SenderConfig = {
	/** `OUTREACH_SENDING_ENABLED=true`. Off = a dry run that logs the plan. */
	sendingEnabled: boolean;
	/** `OUTREACH_FROM_EMAIL`, on the hello.volunteerready.org domain. */
	from: string | null;
	/** `OUTREACH_REPLY_TO`, on volunteerready.org, where replies are received. */
	replyTo: string | null;
	/** `OUTREACH_UNSUBSCRIBE_SECRET`, signs the List-Unsubscribe link. */
	unsubscribeSecret: string | null;
};

export function senderConfigFrom(env: {
	OUTREACH_SENDING_ENABLED?: string;
	OUTREACH_FROM_EMAIL?: string;
	OUTREACH_REPLY_TO?: string;
	OUTREACH_UNSUBSCRIBE_SECRET?: string;
}): SenderConfig {
	const clean = (v: string | undefined) => v?.trim() || null;
	return {
		sendingEnabled:
			env.OUTREACH_SENDING_ENABLED?.trim().toLowerCase() === 'true',
		from: clean(env.OUTREACH_FROM_EMAIL),
		replyTo: clean(env.OUTREACH_REPLY_TO),
		unsubscribeSecret: clean(env.OUTREACH_UNSUBSCRIBE_SECRET),
	};
}

/** Env vars a live run needs, by name, that are unset. */
export function missingSenderConfig(config: SenderConfig): string[] {
	const missing: string[] = [];
	if (!config.from) missing.push('OUTREACH_FROM_EMAIL');
	if (!config.replyTo) missing.push('OUTREACH_REPLY_TO');
	if (!config.unsubscribeSecret) missing.push('OUTREACH_UNSUBSCRIBE_SECRET');
	return missing;
}

/** Weekdays, 8:00 AM to 4:00 PM Pacific (the last run starts at 3:45). */
export const SEND_FIRST_HOUR = 8;
export const SEND_END_HOUR = 16;

/**
 * Whether `now` is inside send hours. The cron fires on a UTC schedule wide
 * enough to cover both PST and PDT, so this gate is what keeps sends to
 * weekday business hours in Pacific time all year.
 */
export function inSendHours(now: Date): boolean {
	const day = weekdayOf(pacificDateOf(now));
	if (day === 0 || day === 6) return false;
	const { hour } = pacificWallTimeOf(now);
	return hour >= SEND_FIRST_HOUR && hour < SEND_END_HOUR;
}

export function capRemaining(sentToday: number, cap = OUTREACH_DAILY_CAP) {
	return Math.max(0, cap - sentToday);
}

// ---------------------------------------------------------------------------
// Batch gates
// ---------------------------------------------------------------------------

/**
 * Batch statuses whose approval still covers a send, when the hash matches.
 * Follow-ups go out days after the batch's T1s, so the batch is usually
 * SENDING or SENT by then; see "Follow-ups and the send window".
 */
export const SENDABLE_BATCH_STATUSES = [
	'APPROVED',
	'SENDING',
	'SENT',
] as const satisfies readonly OutreachBatchStatus[];

export type BatchGate =
	| { ok: true }
	/** Not an approval (rejected, held, pending): skip without alerting. */
	| { ok: false; reason: 'NOT_APPROVED' }
	/** Approved, but the copy changed since: hold and alert. */
	| { ok: false; reason: 'APPROVAL_HASH_MISMATCH' };

export function batchGate(input: {
	status: OutreachBatchStatus;
	approvalHash: string | null;
	currentHash: string;
}): BatchGate {
	if (!(SENDABLE_BATCH_STATUSES as readonly string[]).includes(input.status)) {
		return { ok: false, reason: 'NOT_APPROVED' };
	}
	if (!input.approvalHash || input.approvalHash !== input.currentHash) {
		return { ok: false, reason: 'APPROVAL_HASH_MISMATCH' };
	}
	return { ok: true };
}

/** A T1 is sendable only inside its batch's window; past the end it holds. */
export function t1WindowState(
	now: Date,
	window: { start: Date | null; end: Date | null },
): 'BEFORE' | 'OPEN' | 'EXPIRED' {
	if (!window.start || !window.end) return 'EXPIRED';
	const t = now.getTime();
	if (t < window.start.getTime()) return 'BEFORE';
	if (t >= window.end.getTime()) return 'EXPIRED';
	return 'OPEN';
}

// ---------------------------------------------------------------------------
// Message gates
// ---------------------------------------------------------------------------

/** Statuses meaning a message went (or may have gone) out. */
export const LEFT_STATUSES = [
	'SENDING',
	'SENT',
	'DELIVERED',
	'BOUNCED',
	'COMPLAINED',
	'REPLIED',
] as const satisfies readonly OutreachMessageStatus[];

/** Prospect statuses that end outreach to the org. */
const CLOSED_PROSPECT_STATUSES: ReadonlySet<OutreachProspectStatus> = new Set([
	'IN_CONVERSATION',
	'COMPLETED',
	'OPTED_OUT',
	'BOUNCED',
	'DISQUALIFIED',
]);

/**
 * Inbound classifications that DON'T count as the org replying. Unclassified
 * mail counts: a reply that pauses an org stays a reply until someone says
 * it was an out-of-office.
 */
const NOT_A_REPLY: ReadonlySet<OutreachInboundClassification> = new Set([
	'AUTO_REPLY',
	'BOUNCE_NOTICE',
	'SPAM',
]);

export function countsAsReply(
	classification: OutreachInboundClassification | null,
): boolean {
	return classification === null || !NOT_A_REPLY.has(classification);
}

export type MessageGateInput = {
	touch: OutreachTouch;
	track: OutreachTrack;
	prospectStatus: OutreachProspectStatus;
	/** Live suppressions matching the prospect, its email or its org key. */
	suppressions: readonly { reason: OutreachSuppressionReason }[];
	/** `EmailBounceStatus` says the address is suppressed. */
	bounceSuppressed: boolean;
	/** Inbound mail matched to this prospect, by classification. */
	inboundClassifications: readonly (OutreachInboundClassification | null)[];
	/** Another live prospect with this org key already got a T1. */
	orgHadEarlierT1: boolean;
};

export type SkipReason =
	| `SUPPRESSED:${OutreachSuppressionReason}`
	| 'BOUNCE_SUPPRESSED'
	| 'ORG_REPLIED'
	| `PROSPECT_${OutreachProspectStatus}`
	| 'PRIOR_T1_TO_ORG'
	| 'TRACK_SKIPS_TOUCH';

/** Null when the message may go; otherwise why it's SKIPPED. */
export function messageSkipReason(input: MessageGateInput): SkipReason | null {
	if (!trackSendsTouch(input.track, input.touch)) return 'TRACK_SKIPS_TOUCH';
	const suppression = input.suppressions[0];
	if (suppression) return `SUPPRESSED:${suppression.reason}`;
	if (input.bounceSuppressed) return 'BOUNCE_SUPPRESSED';
	if (input.inboundClassifications.some(countsAsReply)) return 'ORG_REPLIED';
	if (CLOSED_PROSPECT_STATUSES.has(input.prospectStatus)) {
		return `PROSPECT_${input.prospectStatus}`;
	}
	if (input.touch === 'T1' && input.orgHadEarlierT1) return 'PRIOR_T1_TO_ORG';
	return null;
}

// ---------------------------------------------------------------------------
// After a send
// ---------------------------------------------------------------------------

/** The touch scheduled when `sent` goes out, if the track sends one. */
export function nextTouch(
	track: OutreachTrack,
	sent: OutreachTouch,
): Exclude<OutreachTouch, 'T1'> | null {
	const next = sent === 'T1' ? 'FU1' : sent === 'FU1' ? 'FU2' : null;
	return next && trackSendsTouch(track, next) ? next : null;
}

/** Run summary written to `OutreachSendRun.gateResults`. */
export type RunGateResult = {
	gate: string;
	ok: boolean;
	detail?: string;
};

/**
 * A dry run's plan, one line per message, so the shadow run can be compared
 * with what Hermes sends the same day: `T1 info@example.org (msg id)`, with
 * the skip reason after a dash for a message a gate stops.
 */
export const WOULD_SEND_GATE = 'WOULD_SEND';
export const WOULD_SKIP_GATE = 'WOULD_SKIP';
export const PLAN_LINES_MAX = 50;

export function planLine(input: {
	touch: OutreachTouch;
	toEmail: string;
	messageId: string;
	reason?: string;
}): string {
	const base = `${input.touch} ${input.toEmail} (${input.messageId})`;
	return input.reason ? `${base} — ${input.reason}` : base;
}

/** Join plan lines, saying how many were left out past the cap. */
export function planDetail(lines: readonly string[]): string {
	if (lines.length <= PLAN_LINES_MAX) return lines.join('\n');
	return [
		...lines.slice(0, PLAN_LINES_MAX),
		`…and ${lines.length - PLAN_LINES_MAX} more`,
	].join('\n');
}

/** `OutreachSendRun.gateResults` as stored JSON, read back defensively. */
export function parseGateResults(value: unknown): RunGateResult[] {
	if (!Array.isArray(value)) return [];
	return value.flatMap((g) => {
		if (!g || typeof g !== 'object') return [];
		const { gate, ok, detail } = g as Record<string, unknown>;
		if (typeof gate !== 'string' || typeof ok !== 'boolean') return [];
		return [typeof detail === 'string' ? { gate, ok, detail } : { gate, ok }];
	});
}

const TOUCH_ORDER: readonly OutreachTouch[] = ['T1', 'FU1', 'FU2'];

/** `touch` and every touch after it. */
export function touchesFrom(touch: OutreachTouch): OutreachTouch[] {
	return TOUCH_ORDER.slice(TOUCH_ORDER.indexOf(touch));
}

/** A message in SENDING longer than this at a run's start is stuck. */
export const STUCK_SENDING_MINUTES = 10;
/** Due messages read per run; the daily cap is far below it. */
export const DUE_MESSAGES_PER_RUN = 200;
