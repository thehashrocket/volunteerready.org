import { describe, expect, it } from 'vitest';
import {
	addBusinessDays,
	defaultSendWindow,
	followUpDueDate,
	followUpScheduledFor,
	isWindowOpen,
	pacificDateOf,
	pacificDayBounds,
	pacificInstant,
	rollWeekendToMonday,
	weekdayOf,
} from './outreach-schedule';

/**
 * Runs under the main suite's TZ=America/Los_Angeles pin. The functions use
 * explicit Intl time zones, so the UTC-instant assertions below are what prove
 * they don't lean on the process TZ: each expected instant is written in UTC.
 */

describe('calendar helpers', () => {
	it('knows the weekday of a civil date', () => {
		expect(weekdayOf('2026-12-07')).toBe(1); // Monday
		expect(weekdayOf('2026-12-13')).toBe(0); // Sunday
	});

	it('rolls only weekends to Monday', () => {
		expect(rollWeekendToMonday('2026-12-12')).toBe('2026-12-14'); // Sat
		expect(rollWeekendToMonday('2026-12-13')).toBe('2026-12-14'); // Sun
		expect(rollWeekendToMonday('2026-12-11')).toBe('2026-12-11'); // Fri
	});

	it('counts business days across weekends, months and years', () => {
		expect(addBusinessDays('2026-12-11', 1)).toBe('2026-12-14'); // Fri → Mon
		expect(addBusinessDays('2026-12-12', 1)).toBe('2026-12-14'); // Sat → Mon
		expect(addBusinessDays('2026-12-30', 5)).toBe('2027-01-06');
		expect(addBusinessDays('2026-12-09', 0)).toBe('2026-12-09');
	});

	it('rejects impossible dates', () => {
		expect(() => weekdayOf('2026-02-30')).toThrow();
		expect(() => weekdayOf('12/09/2026')).toThrow();
	});
});

describe('followUpDueDate — ported from Hermes test_volunteerready_outreach_followups', () => {
	it('youth FU1 is 4 calendar days later, weekend rolled to Monday', () => {
		expect(followUpDueDate('YOUTH', 'FU1', '2026-12-07')).toBe('2026-12-11'); // Mon → Fri
		expect(followUpDueDate('YOUTH', 'FU1', '2026-12-09')).toBe('2026-12-14'); // Wed → Sun → Mon
		expect(followUpDueDate('YOUTH', 'FU1', '2026-12-08')).toBe('2026-12-14'); // Tue → Sat → Mon
	});

	it.each(['ANIMAL_WELFARE', 'FOOD_BANK'] as const)(
		'%s FU1 is 5 business days later',
		(track) => {
			expect(followUpDueDate(track, 'FU1', '2026-12-07')).toBe('2026-12-14'); // Mon → Mon
			expect(followUpDueDate(track, 'FU1', '2026-12-09')).toBe('2026-12-16'); // Wed → Wed
			expect(followUpDueDate(track, 'FU1', '2026-12-11')).toBe('2026-12-18'); // Fri → Fri
		},
	);

	it.each(['ANIMAL_WELFARE', 'FOOD_BANK'] as const)(
		'%s FU2 is 5 business days after FU1',
		(track) => {
			expect(followUpDueDate(track, 'FU2', '2026-12-14')).toBe('2026-12-21');
		},
	);

	it('youth sends no FU2', () => {
		expect(followUpDueDate('YOUTH', 'FU2', '2026-12-14')).toBeNull();
	});

	it('crosses the DST change without losing a day', () => {
		// Pacific DST ends Sun Nov 1 2026.
		expect(followUpDueDate('ANIMAL_WELFARE', 'FU1', '2026-10-28')).toBe(
			'2026-11-04',
		);
		expect(followUpDueDate('YOUTH', 'FU1', '2026-10-29')).toBe('2026-11-02'); // Thu → Mon
	});
});

describe('Pacific instants', () => {
	it('maps wall time to UTC in standard and daylight time', () => {
		expect(
			pacificInstant('2026-12-09', { hour: 9, minute: 0 }).toISOString(),
		).toBe('2026-12-09T17:00:00.000Z');
		expect(
			pacificInstant('2026-07-09', { hour: 9, minute: 0 }).toISOString(),
		).toBe('2026-07-09T16:00:00.000Z');
	});

	it('takes the Pacific date, not the UTC date, of an instant', () => {
		// 5 PM Pacific on Dec 9 is already Dec 10 in UTC.
		expect(pacificDateOf(new Date('2026-12-10T01:00:00Z'))).toBe('2026-12-09');
	});

	it('bounds the Pacific day, including a 25-hour one', () => {
		const normal = pacificDayBounds(new Date('2026-12-09T20:00:00Z'));
		expect(normal.start.toISOString()).toBe('2026-12-09T08:00:00.000Z');
		expect(normal.end.toISOString()).toBe('2026-12-10T08:00:00.000Z');
		const fallBack = pacificDayBounds(new Date('2026-11-01T20:00:00Z'));
		expect(fallBack.end.getTime() - fallBack.start.getTime()).toBe(
			25 * 3_600_000,
		);
	});
});

describe('send windows', () => {
	it('defaults to the next weekday, 9 to 10 AM Pacific', () => {
		// Wednesday afternoon → Thursday morning
		const wed = defaultSendWindow(new Date('2026-12-09T22:00:00Z'));
		expect(wed.start.toISOString()).toBe('2026-12-10T17:00:00.000Z');
		expect(wed.end.toISOString()).toBe('2026-12-10T18:00:00.000Z');
		// Friday evening Pacific (Saturday in UTC) → Monday
		const fri = defaultSendWindow(new Date('2026-12-12T03:00:00Z'));
		expect(fri.start.toISOString()).toBe('2026-12-14T17:00:00.000Z');
	});

	it('is open from start inclusive to end exclusive', () => {
		const w = {
			start: new Date('2026-12-10T17:00:00Z'),
			end: new Date('2026-12-10T18:00:00Z'),
		};
		expect(isWindowOpen(new Date('2026-12-10T16:59:59Z'), w)).toBe(false);
		expect(isWindowOpen(new Date('2026-12-10T17:00:00Z'), w)).toBe(true);
		expect(isWindowOpen(new Date('2026-12-10T18:00:00Z'), w)).toBe(false);
	});
});

describe('followUpScheduledFor', () => {
	it("schedules on the due date at the T1 window's time of day", () => {
		const at = followUpScheduledFor({
			track: 'ANIMAL_WELFARE',
			touch: 'FU1',
			previousSentAt: new Date('2026-12-09T17:05:00Z'), // Wed 9:05 AM
			windowStart: new Date('2026-12-09T17:30:00Z'), // 9:30 AM window
		});
		expect(at?.toISOString()).toBe('2026-12-16T17:30:00.000Z');
	});

	it('keeps the wall-clock slot across DST', () => {
		const at = followUpScheduledFor({
			track: 'ANIMAL_WELFARE',
			touch: 'FU1',
			previousSentAt: new Date('2026-10-28T16:00:00Z'), // 9 AM PDT
			windowStart: new Date('2026-10-28T16:00:00Z'),
		});
		expect(at?.toISOString()).toBe('2026-11-04T17:00:00.000Z'); // 9 AM PST
	});

	it('falls back to 9 AM without a window, and to null with no such touch', () => {
		expect(
			followUpScheduledFor({
				track: 'YOUTH',
				touch: 'FU1',
				previousSentAt: new Date('2026-12-07T19:00:00Z'),
				windowStart: null,
			})?.toISOString(),
		).toBe('2026-12-11T17:00:00.000Z');
		expect(
			followUpScheduledFor({
				track: 'YOUTH',
				touch: 'FU2',
				previousSentAt: new Date('2026-12-07T19:00:00Z'),
				windowStart: null,
			}),
		).toBeNull();
	});
});
