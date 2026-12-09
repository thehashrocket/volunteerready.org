import { describe, expect, it } from 'vitest';
import {
	batchGate,
	capRemaining,
	countsAsReply,
	inSendHours,
	type MessageGateInput,
	messageSkipReason,
	missingSenderConfig,
	nextTouch,
	PLAN_LINES_MAX,
	parseGateResults,
	planDetail,
	planLine,
	senderConfigFrom,
	t1WindowState,
	touchesFrom,
} from './outreach-sender';

describe('senderConfigFrom', () => {
	it('is a dry run unless OUTREACH_SENDING_ENABLED is exactly true', () => {
		expect(senderConfigFrom({}).sendingEnabled).toBe(false);
		expect(
			senderConfigFrom({ OUTREACH_SENDING_ENABLED: '1' }).sendingEnabled,
		).toBe(false);
		expect(
			senderConfigFrom({ OUTREACH_SENDING_ENABLED: ' TRUE ' }).sendingEnabled,
		).toBe(true);
	});

	it('names every missing env var', () => {
		const config = senderConfigFrom({ OUTREACH_FROM_EMAIL: '  ' });
		expect(missingSenderConfig(config)).toEqual([
			'OUTREACH_FROM_EMAIL',
			'OUTREACH_REPLY_TO',
			'OUTREACH_UNSUBSCRIBE_SECRET',
		]);
		expect(
			missingSenderConfig(
				senderConfigFrom({
					OUTREACH_FROM_EMAIL: 'a@b.c',
					OUTREACH_REPLY_TO: 'r@b.c',
					OUTREACH_UNSUBSCRIBE_SECRET: 's',
				}),
			),
		).toEqual([]);
	});
});

describe('inSendHours', () => {
	// 2026-12-09 is a Wednesday; PST is UTC-8.
	it('opens at 8:00 and closes at 16:00 Pacific on weekdays', () => {
		expect(inSendHours(new Date('2026-12-09T15:59:00Z'))).toBe(false);
		expect(inSendHours(new Date('2026-12-09T16:00:00Z'))).toBe(true);
		expect(inSendHours(new Date('2026-12-09T23:59:00Z'))).toBe(true);
		expect(inSendHours(new Date('2026-12-10T00:00:00Z'))).toBe(false);
	});

	it('follows daylight time (PDT is UTC-7)', () => {
		// Wednesday 2026-07-08, 8:00 PDT = 15:00 UTC.
		expect(inSendHours(new Date('2026-07-08T14:59:00Z'))).toBe(false);
		expect(inSendHours(new Date('2026-07-08T15:00:00Z'))).toBe(true);
	});

	it('never sends on a weekend', () => {
		expect(inSendHours(new Date('2026-12-12T18:00:00Z'))).toBe(false); // Sat
		expect(inSendHours(new Date('2026-12-13T18:00:00Z'))).toBe(false); // Sun
	});
});

describe('capRemaining', () => {
	it('never goes negative', () => {
		expect(capRemaining(0, 25)).toBe(25);
		expect(capRemaining(25, 25)).toBe(0);
		expect(capRemaining(30, 25)).toBe(0);
	});
});

describe('batchGate', () => {
	it('passes an approved batch whose hash still matches', () => {
		for (const status of ['APPROVED', 'SENDING', 'SENT'] as const) {
			expect(
				batchGate({ status, approvalHash: 'h', currentHash: 'h' }),
			).toEqual({ ok: true });
		}
	});

	it('skips a batch that is not approved without calling it a mismatch', () => {
		for (const status of [
			'DRAFT',
			'PENDING_APPROVAL',
			'HELD',
			'REJECTED',
		] as const) {
			expect(
				batchGate({ status, approvalHash: 'h', currentHash: 'h' }),
			).toEqual({
				ok: false,
				reason: 'NOT_APPROVED',
			});
		}
	});

	it('refuses an approved batch whose copy changed, or that has no hash', () => {
		expect(
			batchGate({ status: 'APPROVED', approvalHash: 'a', currentHash: 'b' }),
		).toEqual({
			ok: false,
			reason: 'APPROVAL_HASH_MISMATCH',
		});
		expect(
			batchGate({ status: 'APPROVED', approvalHash: null, currentHash: 'b' }),
		).toEqual({
			ok: false,
			reason: 'APPROVAL_HASH_MISMATCH',
		});
	});
});

describe('t1WindowState', () => {
	const start = new Date('2026-12-09T17:00:00Z');
	const end = new Date('2026-12-09T20:00:00Z');
	it('is BEFORE, OPEN or EXPIRED, with the end exclusive', () => {
		expect(
			t1WindowState(new Date('2026-12-09T16:59:59Z'), { start, end }),
		).toBe('BEFORE');
		expect(t1WindowState(start, { start, end })).toBe('OPEN');
		expect(t1WindowState(end, { start, end })).toBe('EXPIRED');
	});
	it('treats a missing window as expired, never as open', () => {
		expect(t1WindowState(start, { start: null, end })).toBe('EXPIRED');
	});
});

describe('countsAsReply', () => {
	it('counts unclassified mail and real replies, not auto-replies', () => {
		expect(countsAsReply(null)).toBe(true);
		expect(countsAsReply('HUMAN_REPLY')).toBe(true);
		expect(countsAsReply('AUTO_REPLY')).toBe(false);
		expect(countsAsReply('BOUNCE_NOTICE')).toBe(false);
		expect(countsAsReply('SPAM')).toBe(false);
	});
});

describe('messageSkipReason', () => {
	const clean: MessageGateInput = {
		touch: 'T1',
		track: 'ANIMAL_WELFARE',
		prospectStatus: 'QUEUED',
		suppressions: [],
		bounceSuppressed: false,
		inboundClassifications: [],
		orgHadEarlierT1: false,
	};

	it('lets a clean message go', () => {
		expect(messageSkipReason(clean)).toBeNull();
	});

	it('skips youth FU2, which the track never sends', () => {
		expect(messageSkipReason({ ...clean, track: 'YOUTH', touch: 'FU2' })).toBe(
			'TRACK_SKIPS_TOUCH',
		);
	});

	it('skips on suppression, bounce, reply, closed prospect and prior T1', () => {
		expect(
			messageSkipReason({ ...clean, suppressions: [{ reason: 'OPT_OUT' }] }),
		).toBe('SUPPRESSED:OPT_OUT');
		expect(messageSkipReason({ ...clean, bounceSuppressed: true })).toBe(
			'BOUNCE_SUPPRESSED',
		);
		expect(
			messageSkipReason({ ...clean, inboundClassifications: [null] }),
		).toBe('ORG_REPLIED');
		expect(messageSkipReason({ ...clean, prospectStatus: 'OPTED_OUT' })).toBe(
			'PROSPECT_OPTED_OUT',
		);
		expect(messageSkipReason({ ...clean, orgHadEarlierT1: true })).toBe(
			'PRIOR_T1_TO_ORG',
		);
	});

	it('ignores an auto-reply', () => {
		expect(
			messageSkipReason({ ...clean, inboundClassifications: ['AUTO_REPLY'] }),
		).toBeNull();
	});

	it('only applies the prior-T1 rule to a T1: a follow-up follows its own T1', () => {
		expect(
			messageSkipReason({
				...clean,
				touch: 'FU1',
				prospectStatus: 'CONTACTED',
				orgHadEarlierT1: true,
			}),
		).toBeNull();
	});
});

describe('nextTouch and touchesFrom', () => {
	it('schedules FU1 after T1 and FU2 after FU1, but no FU2 for youth', () => {
		expect(nextTouch('ANIMAL_WELFARE', 'T1')).toBe('FU1');
		expect(nextTouch('ANIMAL_WELFARE', 'FU1')).toBe('FU2');
		expect(nextTouch('ANIMAL_WELFARE', 'FU2')).toBeNull();
		expect(nextTouch('YOUTH', 'T1')).toBe('FU1');
		expect(nextTouch('YOUTH', 'FU1')).toBeNull();
	});

	it('lists a touch and the ones after it', () => {
		expect(touchesFrom('T1')).toEqual(['T1', 'FU1', 'FU2']);
		expect(touchesFrom('FU1')).toEqual(['FU1', 'FU2']);
		expect(touchesFrom('FU2')).toEqual(['FU2']);
	});
});

describe('dry-run plan', () => {
	it('writes one readable line per message, with a skip reason', () => {
		expect(planLine({ touch: 'T1', toEmail: 'a@b.org', messageId: 'm1' })).toBe(
			'T1 a@b.org (m1)',
		);
		expect(
			planLine({
				touch: 'FU1',
				toEmail: 'a@b.org',
				messageId: 'm2',
				reason: 'ORG_REPLIED',
			}),
		).toBe('FU1 a@b.org (m2) — ORG_REPLIED');
	});

	it('caps the list and says how many it left out', () => {
		const lines = Array.from({ length: PLAN_LINES_MAX + 3 }, (_, i) => `l${i}`);
		const detail = planDetail(lines).split('\n');
		expect(detail).toHaveLength(PLAN_LINES_MAX + 1);
		expect(detail.at(-1)).toBe('…and 3 more');
		expect(planDetail(['a', 'b'])).toBe('a\nb');
	});

	it('reads stored gate results defensively', () => {
		expect(parseGateResults(null)).toEqual([]);
		expect(
			parseGateResults([
				{ gate: 'SEND_HOURS', ok: true },
				{ gate: 'WOULD_SEND', ok: true, detail: 'T1 a@b.org (m1)' },
				{ gate: 3, ok: true },
				'junk',
				{ gate: 'CAP', ok: 'yes' },
			]),
		).toEqual([
			{ gate: 'SEND_HOURS', ok: true },
			{ gate: 'WOULD_SEND', ok: true, detail: 'T1 a@b.org (m1)' },
		]);
	});
});
