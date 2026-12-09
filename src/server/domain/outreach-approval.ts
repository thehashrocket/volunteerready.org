import { z } from 'zod';
import type {
	OutreachBatchStatus,
	OutreachMessageStatus,
	OutreachTouch,
	OutreachTrack,
} from '@/prisma/generated/client';
import { canEditOutreachMessage, TRACK_TOUCHES } from './outreach';
import {
	type CivilDate,
	followUpScheduledFor,
	isWeekend,
	pacificDateOf,
	pacificInstant,
	pacificWallTimeOf,
} from './outreach-schedule';

/**
 * The approval page's rules (#326): what a platform admin may do to a batch
 * in each state, and what each action does to its messages. Pure; the
 * service reads the rows, asks these, and writes.
 *
 * The approval page is the only door to APPROVED. The agent API can't reach
 * any of this.
 */

// ---------------------------------------------------------------------------
// Send window
// ---------------------------------------------------------------------------

/** The sender's cron runs weekdays 8 AM to 4 PM Pacific (design doc, Sender). */
export const SENDER_FIRST_HOUR = 8;
export const SENDER_LAST_HOUR = 16;
export const MAX_WINDOW_HOURS = 8;
export const MAX_WINDOW_LEAD_DAYS = 14;

export type WindowProblem =
	| 'END_BEFORE_START'
	| 'TOO_LONG'
	| 'ENDS_IN_PAST'
	| 'TOO_FAR_AHEAD'
	| 'OUTSIDE_SEND_HOURS';

export const WINDOW_PROBLEM_COPY: Record<WindowProblem, string> = {
	END_BEFORE_START: 'The window has to end after it starts.',
	TOO_LONG: `A window can be at most ${MAX_WINDOW_HOURS} hours.`,
	ENDS_IN_PAST: 'That window has already closed.',
	TOO_FAR_AHEAD: `Pick a window within the next ${MAX_WINDOW_LEAD_DAYS} days.`,
	OUTSIDE_SEND_HOURS:
		'The sender only runs on weekdays, 8 AM to 4 PM Pacific. Pick a window that overlaps those hours.',
};

/**
 * Why a T1 window can't be approved, or null. A window the sender never runs
 * inside would approve a batch that then quietly goes to HELD, so it is
 * refused up front.
 */
export function windowProblem(
	window: { start: Date; end: Date },
	now: Date,
): WindowProblem | null {
	const start = window.start.getTime();
	const end = window.end.getTime();
	if (end <= start) return 'END_BEFORE_START';
	if (end - start > MAX_WINDOW_HOURS * 3_600_000) return 'TOO_LONG';
	if (end <= now.getTime()) return 'ENDS_IN_PAST';
	if (start - now.getTime() > MAX_WINDOW_LEAD_DAYS * 86_400_000) {
		return 'TOO_FAR_AHEAD';
	}
	if (!overlapsSendHours(window)) return 'OUTSIDE_SEND_HOURS';
	return null;
}

function minutesOfDay(instant: Date): number {
	const t = pacificWallTimeOf(instant);
	return t.hour * 60 + t.minute;
}

/** True when some minute of the window falls in the sender's weekday hours. */
function overlapsSendHours(window: { start: Date; end: Date }): boolean {
	// Walk the window in 15-minute steps, the cron's cadence. At most 8 hours,
	// so at most 33 checks.
	for (
		let t = window.start.getTime();
		t < window.end.getTime();
		t += 15 * 60_000
	) {
		const at = new Date(t);
		if (isWeekend(pacificDateOf(at))) continue;
		const m = minutesOfDay(at);
		if (m >= SENDER_FIRST_HOUR * 60 && m < SENDER_LAST_HOUR * 60) return true;
	}
	return false;
}

// ---------------------------------------------------------------------------
// Batch actions
// ---------------------------------------------------------------------------

const SENT_STATUSES: ReadonlySet<OutreachMessageStatus> = new Set([
	'SENDING',
	'SENT',
	'DELIVERED',
	'BOUNCED',
	'COMPLAINED',
	'REPLIED',
]);

/** True once a message has gone out, or may have. */
export function hasLeft(status: OutreachMessageStatus): boolean {
	return SENT_STATUSES.has(status);
}

/** Unsent and not removed: the messages an action can still affect. */
export function isPending(status: OutreachMessageStatus): boolean {
	return !SENT_STATUSES.has(status) && status !== 'SKIPPED';
}

export type BatchAction = 'APPROVE' | 'REJECT' | 'HOLD' | 'EDIT' | 'REMOVE';

/**
 * Whether an action applies to a batch in this state. IMPORT batches are
 * history and take no action at all.
 */
export function batchActionAllowed(
	action: BatchAction,
	batch: {
		status: OutreachBatchStatus;
		source: 'AGENT' | 'IMPORT';
		messageStatuses: readonly OutreachMessageStatus[];
	},
): boolean {
	if (batch.source === 'IMPORT') return false;
	const anyPending = batch.messageStatuses.some(isPending);
	const anyLeft = batch.messageStatuses.some(hasLeft);
	switch (action) {
		case 'APPROVE':
			// HELD covers both "missed its window" and "held by hand": approving
			// again with a new window is the Re-approve button.
			return (
				(batch.status === 'PENDING_APPROVAL' || batch.status === 'HELD') &&
				anyPending
			);
		case 'REJECT':
			// Once anything has gone out, the agent's draft is history; hold instead.
			return (
				['PENDING_APPROVAL', 'APPROVED', 'HELD'].includes(batch.status) &&
				!anyLeft
			);
		case 'HOLD':
			return (
				['APPROVED', 'SENDING', 'SENT'].includes(batch.status) && anyPending
			);
		case 'EDIT':
		case 'REMOVE':
			return batch.status !== 'REJECTED' && anyPending;
	}
}

/**
 * The messages removing one takes with it: that touch and every later one for
 * the same prospect that hasn't gone out. A follow-up without the touch
 * before it has nothing to follow, so removing a T1 removes the prospect from
 * the batch.
 */
export function messagesToRemove(
	target: { id: string; touch: OutreachTouch; status: OutreachMessageStatus },
	sameProspect: readonly {
		id: string;
		touch: OutreachTouch;
		status: OutreachMessageStatus;
	}[],
	track: OutreachTrack,
): string[] {
	if (!isPending(target.status)) return [];
	const order = TRACK_TOUCHES[track];
	const from = order.indexOf(target.touch);
	return sameProspect
		.filter((m) => isPending(m.status) && order.indexOf(m.touch) >= from)
		.map((m) => m.id);
}

/** True when a message's copy may be edited from the approval page. */
export function canEditFromApprovalPage(
	status: OutreachMessageStatus,
): boolean {
	return canEditOutreachMessage(status) && status !== 'SKIPPED';
}

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

const id = z.string().trim().min(1).max(64);

const wallTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM');

/**
 * The window arrives as a Pacific date and two Pacific wall times, never as
 * instants: outreach runs on Pacific time whatever zone the approver's
 * browser is in, and converting on the client would quietly use the latter.
 */
export const approveBatchInput = z.object({
	batchId: id,
	date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD'),
	start: wallTime,
	end: wallTime,
	/** The hash the approver saw; a batch that changed since is refused. */
	expectedHash: z.string().regex(/^[0-9a-f]{64}$/),
});

export const rejectBatchInput = z.object({
	batchId: id,
	note: z.string().trim().min(1, 'Say why, so the agent can fix it').max(2000),
});

export const holdBatchInput = z.object({
	batchId: id,
	reason: z.string().trim().min(1, 'Say why').max(500),
});

export const editMessageInput = z.object({
	messageId: id,
	subject: z.string().trim().min(1).max(300),
	text: z.string().trim().min(1).max(10_000),
	html: z.string().trim().min(1).max(30_000),
});

export const removeMessageInput = z.object({
	messageId: id,
	reason: z.string().trim().max(500).optional(),
});

/** A Pacific date and two wall times as the window's instants. */
export function windowFromPacific(input: {
	date: CivilDate;
	start: string;
	end: string;
}): {
	start: Date;
	end: Date;
} {
	const at = (hhmm: string) => {
		const [hour, minute] = hhmm.split(':').map(Number);
		return pacificInstant(input.date, { hour, minute });
	};
	return { start: at(input.start), end: at(input.end) };
}

/** The window's instants as the Pacific date and wall times the form shows. */
export function windowToPacific(window: { start: Date; end: Date }): {
	date: CivilDate;
	start: string;
	end: string;
} {
	const hhmm = (d: Date) => {
		const t = pacificWallTimeOf(d);
		return `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`;
	};
	return {
		date: pacificDateOf(window.start),
		start: hhmm(window.start),
		end: hhmm(window.end),
	};
}

// ---------------------------------------------------------------------------
// Projected follow-up dates
// ---------------------------------------------------------------------------

/**
 * When each touch would go out if every send went at the window's opening:
 * what the approver sees next to the copy. The sender recomputes from the
 * real send times, so a late T1 moves its follow-ups.
 */
export function projectedSendDates(
	track: OutreachTrack,
	windowStart: Date,
): Partial<Record<OutreachTouch, Date>> {
	const dates: Partial<Record<OutreachTouch, Date>> = { T1: windowStart };
	let previous = windowStart;
	for (const touch of TRACK_TOUCHES[track]) {
		if (touch === 'T1') continue;
		const at = followUpScheduledFor({
			track,
			touch,
			previousSentAt: previous,
			windowStart,
		});
		if (!at) break;
		dates[touch] = at;
		previous = at;
	}
	return dates;
}
