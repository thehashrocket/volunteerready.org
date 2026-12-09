import type { OutreachTouch, OutreachTrack } from '@/prisma/generated/client';
import { trackSendsTouch } from './outreach';

/**
 * Outreach dates, all in Pacific time.
 *
 * Follow-up rules (ported from Hermes's `followup_1_due_date` and its tests):
 *   - Youth FU1: 4 calendar days after T1; a Saturday or Sunday moves to Monday.
 *   - Animal welfare and food bank FU1: 5 business days after T1.
 *   - Animal welfare and food bank FU2: 5 business days after FU1 was sent.
 *   - Youth has no FU2.
 *
 * Dates are civil dates ("2026-12-09"), computed in America/Los_Angeles with
 * explicit `Intl` time zones, never the process TZ: Vercel runs in UTC and the
 * test suite runs in Los Angeles, and the code has to agree with itself in both.
 * Weekday arithmetic runs on UTC-midnight `Date`s, which have no DST.
 */

export const OUTREACH_TIME_ZONE = 'America/Los_Angeles';

/** A Pacific calendar date as `YYYY-MM-DD`. */
export type CivilDate = string;

/** Time of day in Pacific time. */
export type WallTime = { hour: number; minute: number; second?: number };

/** Default T1 window: 9:00 to 10:00 AM Pacific. */
export const DEFAULT_WINDOW_START: WallTime = { hour: 9, minute: 0 };
export const DEFAULT_WINDOW_MINUTES = 60;

const CIVIL_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseCivil(date: CivilDate): Date {
	const m = CIVIL_DATE.exec(date);
	if (!m) throw new Error(`Not a civil date: ${date}`);
	const parsed = new Date(
		Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])),
	);
	if (parsed.toISOString().slice(0, 10) !== date) {
		throw new Error(`Not a civil date: ${date}`);
	}
	return parsed;
}

function formatCivil(date: Date): CivilDate {
	return date.toISOString().slice(0, 10);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(date: CivilDate): number {
	return parseCivil(date).getUTCDay();
}

export function isWeekend(date: CivilDate): boolean {
	const day = weekdayOf(date);
	return day === 0 || day === 6;
}

export function addCalendarDays(date: CivilDate, days: number): CivilDate {
	const d = parseCivil(date);
	d.setUTCDate(d.getUTCDate() + days);
	return formatCivil(d);
}

/** Saturday and Sunday move forward to Monday; weekdays are unchanged. */
export function rollWeekendToMonday(date: CivilDate): CivilDate {
	const day = weekdayOf(date);
	if (day === 6) return addCalendarDays(date, 2);
	if (day === 0) return addCalendarDays(date, 1);
	return date;
}

/** `days` weekdays after `date` (which itself may be a weekend). */
export function addBusinessDays(date: CivilDate, days: number): CivilDate {
	if (!Number.isInteger(days) || days < 0) {
		throw new Error('addBusinessDays: days must be a non-negative integer');
	}
	let current = date;
	let remaining = days;
	while (remaining > 0) {
		current = addCalendarDays(current, 1);
		if (!isWeekend(current)) remaining -= 1;
	}
	return current;
}

/** The next weekday strictly after `date`. */
export function nextWeekday(date: CivilDate): CivilDate {
	return addBusinessDays(date, 1);
}

const pacificParts = new Intl.DateTimeFormat('en-US', {
	timeZone: OUTREACH_TIME_ZONE,
	hourCycle: 'h23',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	second: '2-digit',
});

function partsOf(instant: Date): Record<string, number> {
	const out: Record<string, number> = {};
	for (const part of pacificParts.formatToParts(instant)) {
		if (part.type !== 'literal') out[part.type] = Number(part.value);
	}
	return out;
}

/** The Pacific calendar date an instant falls on. */
export function pacificDateOf(instant: Date): CivilDate {
	const p = partsOf(instant);
	return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** Minutes Pacific time is offset from UTC at `instant` (-480 or -420). */
function pacificOffsetMinutes(instant: Date): number {
	const p = partsOf(instant);
	const asUtc = Date.UTC(
		p.year,
		p.month - 1,
		p.day,
		p.hour,
		p.minute,
		p.second,
	);
	return Math.round(
		(asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60_000,
	);
}

/**
 * The instant a Pacific wall-clock time occurs on a date.
 *
 * Outreach windows sit mid-morning, far from the 2 AM DST transitions; a time
 * that doesn't exist (spring forward) resolves to the hour after, and one that
 * happens twice (fall back) to the first occurrence.
 */
export function pacificInstant(date: CivilDate, time: WallTime): Date {
	const d = parseCivil(date);
	const naive = Date.UTC(
		d.getUTCFullYear(),
		d.getUTCMonth(),
		d.getUTCDate(),
		time.hour,
		time.minute,
		time.second ?? 0,
	);
	// Two passes: the offset at the naive guess can differ from the offset at
	// the answer only across a transition.
	let guess = naive - pacificOffsetMinutes(new Date(naive)) * 60_000;
	guess = naive - pacificOffsetMinutes(new Date(guess)) * 60_000;
	return new Date(guess);
}

/** Start (inclusive) and end (exclusive) of the Pacific day containing `now`. */
export function pacificDayBounds(now: Date): { start: Date; end: Date } {
	const today = pacificDateOf(now);
	return {
		start: pacificInstant(today, { hour: 0, minute: 0 }),
		end: pacificInstant(addCalendarDays(today, 1), { hour: 0, minute: 0 }),
	};
}

/** The time of day an instant falls at, in Pacific time. */
export function pacificWallTimeOf(instant: Date): WallTime {
	const p = partsOf(instant);
	return { hour: p.hour, minute: p.minute };
}

/**
 * The default T1 send window: the next weekday after today, 9:00 to 10:00 AM
 * Pacific. "Next" is strict so a batch approved at 8 AM doesn't go out an hour
 * later by surprise; the approver can pick today explicitly.
 */
export function defaultSendWindow(now: Date): { start: Date; end: Date } {
	const day = nextWeekday(pacificDateOf(now));
	const start = pacificInstant(day, DEFAULT_WINDOW_START);
	return {
		start,
		end: new Date(start.getTime() + DEFAULT_WINDOW_MINUTES * 60_000),
	};
}

export function isWindowOpen(
	now: Date,
	window: { start: Date; end: Date },
): boolean {
	const t = now.getTime();
	return t >= window.start.getTime() && t < window.end.getTime();
}

/**
 * The Pacific date a follow-up is due, from the date the touch before it was
 * sent. Null when the track doesn't send that follow-up.
 */
export function followUpDueDate(
	track: OutreachTrack,
	touch: Exclude<OutreachTouch, 'T1'>,
	previousSentOn: CivilDate,
): CivilDate | null {
	if (!trackSendsTouch(track, touch)) return null;
	if (touch === 'FU1' && track === 'YOUTH') {
		return rollWeekendToMonday(addCalendarDays(previousSentOn, 4));
	}
	return addBusinessDays(previousSentOn, 5);
}

/**
 * When a follow-up is scheduled: its due date, at the same Pacific time of day
 * as the batch's T1 window opened.
 *
 * Follow-ups run under the batch's original approval (its hash covers their
 * copy) but NOT inside the T1 window, which closed days earlier. Reusing the
 * window's time of day keeps them in the morning slot the approver chose.
 */
export function followUpScheduledFor(input: {
	track: OutreachTrack;
	touch: Exclude<OutreachTouch, 'T1'>;
	previousSentAt: Date;
	windowStart: Date | null;
}): Date | null {
	const due = followUpDueDate(
		input.track,
		input.touch,
		pacificDateOf(input.previousSentAt),
	);
	if (!due) return null;
	const slot = input.windowStart
		? pacificWallTimeOf(input.windowStart)
		: DEFAULT_WINDOW_START;
	return pacificInstant(due, slot);
}
