import { describe, expect, it } from 'vitest';
import {
	batchActionAllowed,
	canEditFromApprovalPage,
	messagesToRemove,
	projectedSendDates,
	windowFromPacific,
	windowProblem,
	windowToPacific,
} from './outreach-approval';

// Wed Dec 9 2026, 8:00 AM Pacific.
const NOW = new Date('2026-12-09T16:00:00Z');

describe('windowFromPacific / windowToPacific', () => {
	it('reads the form as Pacific wall time, across the DST boundary too', () => {
		expect(
			windowFromPacific({ date: '2026-12-10', start: '09:00', end: '10:00' }),
		).toEqual({
			start: new Date('2026-12-10T17:00:00Z'),
			end: new Date('2026-12-10T18:00:00Z'),
		});
		expect(
			windowFromPacific({ date: '2026-07-10', start: '09:00', end: '10:00' })
				.start,
		).toEqual(new Date('2026-07-10T16:00:00Z'));
		expect(
			windowToPacific({
				start: new Date('2026-12-10T17:00:00Z'),
				end: new Date('2026-12-10T18:30:00Z'),
			}),
		).toEqual({ date: '2026-12-10', start: '09:00', end: '10:30' });
	});
});

describe('windowProblem', () => {
	const w = (date: string, start: string, end: string) =>
		windowFromPacific({ date, start, end });

	it('accepts a weekday window in send hours, including one already open', () => {
		expect(windowProblem(w('2026-12-10', '09:00', '10:00'), NOW)).toBeNull();
		expect(windowProblem(w('2026-12-09', '07:30', '09:00'), NOW)).toBeNull();
	});

	it('refuses what the sender would never run inside', () => {
		expect(windowProblem(w('2026-12-10', '10:00', '09:00'), NOW)).toBe(
			'END_BEFORE_START',
		);
		expect(windowProblem(w('2026-12-10', '07:00', '16:00'), NOW)).toBe(
			'TOO_LONG',
		);
		expect(windowProblem(w('2026-12-09', '06:00', '07:00'), NOW)).toBe(
			'ENDS_IN_PAST',
		);
		expect(windowProblem(w('2027-01-05', '09:00', '10:00'), NOW)).toBe(
			'TOO_FAR_AHEAD',
		);
		// Saturday, and a weekday evening.
		expect(windowProblem(w('2026-12-12', '09:00', '10:00'), NOW)).toBe(
			'OUTSIDE_SEND_HOURS',
		);
		expect(windowProblem(w('2026-12-10', '17:00', '19:00'), NOW)).toBe(
			'OUTSIDE_SEND_HOURS',
		);
		expect(windowProblem(w('2026-12-10', '06:00', '08:00'), NOW)).toBe(
			'OUTSIDE_SEND_HOURS',
		);
	});
});

describe('batchActionAllowed', () => {
	const batch = (
		status: string,
		messageStatuses: string[],
		source: 'AGENT' | 'IMPORT' = 'AGENT',
	) =>
		({ status, source, messageStatuses }) as Parameters<
			typeof batchActionAllowed
		>[1];

	it('approves pending and held batches with something left to send', () => {
		expect(
			batchActionAllowed('APPROVE', batch('PENDING_APPROVAL', ['DRAFT'])),
		).toBe(true);
		expect(
			batchActionAllowed('APPROVE', batch('HELD', ['SENT', 'APPROVED'])),
		).toBe(true);
		expect(batchActionAllowed('APPROVE', batch('APPROVED', ['APPROVED']))).toBe(
			false,
		);
		expect(
			batchActionAllowed('APPROVE', batch('PENDING_APPROVAL', ['SKIPPED'])),
		).toBe(false);
	});

	it('rejects only while nothing has gone out', () => {
		expect(batchActionAllowed('REJECT', batch('APPROVED', ['APPROVED']))).toBe(
			true,
		);
		expect(
			batchActionAllowed('REJECT', batch('HELD', ['SENT', 'APPROVED'])),
		).toBe(false);
		expect(batchActionAllowed('REJECT', batch('REJECTED', ['DRAFT']))).toBe(
			false,
		);
	});

	it('holds an approved or sending batch with something pending', () => {
		expect(
			batchActionAllowed('HOLD', batch('SENT', ['SENT', 'SCHEDULED'])),
		).toBe(true);
		expect(batchActionAllowed('HOLD', batch('SENT', ['SENT', 'SKIPPED']))).toBe(
			false,
		);
		expect(
			batchActionAllowed('HOLD', batch('PENDING_APPROVAL', ['DRAFT'])),
		).toBe(false);
	});

	it('never acts on imported history', () => {
		for (const action of [
			'APPROVE',
			'REJECT',
			'HOLD',
			'EDIT',
			'REMOVE',
		] as const) {
			expect(
				batchActionAllowed(
					action,
					batch('PENDING_APPROVAL', ['DRAFT'], 'IMPORT'),
				),
			).toBe(false);
		}
	});

	it('edits nothing that has left or was removed', () => {
		expect(canEditFromApprovalPage('SCHEDULED')).toBe(true);
		for (const s of ['SENDING', 'SENT', 'SKIPPED', 'REPLIED'] as const) {
			expect(canEditFromApprovalPage(s), s).toBe(false);
		}
	});
});

describe('messagesToRemove', () => {
	const msgs = [
		{ id: 't1', touch: 'T1' as const, status: 'APPROVED' as const },
		{ id: 'fu1', touch: 'FU1' as const, status: 'APPROVED' as const },
		{ id: 'fu2', touch: 'FU2' as const, status: 'APPROVED' as const },
	];

	it('takes later touches with it', () => {
		expect(messagesToRemove(msgs[0], msgs, 'ANIMAL_WELFARE')).toEqual([
			't1',
			'fu1',
			'fu2',
		]);
		expect(messagesToRemove(msgs[1], msgs, 'ANIMAL_WELFARE')).toEqual([
			'fu1',
			'fu2',
		]);
		expect(messagesToRemove(msgs[2], msgs, 'ANIMAL_WELFARE')).toEqual(['fu2']);
	});

	it('leaves what has gone out, and removes nothing for a sent message', () => {
		const sent = [{ ...msgs[0], status: 'SENT' as const }, msgs[1], msgs[2]];
		expect(messagesToRemove(sent[1], sent, 'ANIMAL_WELFARE')).toEqual([
			'fu1',
			'fu2',
		]);
		expect(messagesToRemove(sent[0], sent, 'ANIMAL_WELFARE')).toEqual([]);
	});
});

describe('projectedSendDates', () => {
	it('dates each follow-up from the one before, at the window time', () => {
		const start = new Date('2026-12-10T17:00:00Z'); // Thu 9 AM PT
		const aw = projectedSendDates('ANIMAL_WELFARE', start);
		expect(aw.FU1).toEqual(new Date('2026-12-17T17:00:00Z'));
		expect(aw.FU2).toEqual(new Date('2026-12-24T17:00:00Z'));
		const youth = projectedSendDates('YOUTH', start);
		expect(youth.FU1).toEqual(new Date('2026-12-14T17:00:00Z')); // +4 = Mon
		expect(youth.FU2).toBeUndefined();
	});
});
