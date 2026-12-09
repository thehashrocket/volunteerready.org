import { describe, expect, it } from 'vitest';
import type { OutreachTrack } from '@/prisma/generated/client';
import {
	batchEntry,
	goodCopy,
	POSTAL,
	prospectSubmission,
} from '@/test/outreach-agent-fixtures';
import {
	type BatchProspect,
	batchRefusals,
	batchRequestSchema,
	classificationEffect,
	classificationSuppressionTarget,
	findBlockingSuppression,
	nextProspectStatus,
	parseAcceptingTracks,
	parseStatusQuery,
	prospectSubmissionSchema,
	type SuppressionRef,
} from './outreach-agent';

const ALL_TRACKS = new Set<OutreachTrack>([
	'YOUTH',
	'ANIMAL_WELFARE',
	'FOOD_BANK',
]);

function prospect(overrides: Partial<BatchProspect> = {}): BatchProspect {
	return {
		id: 'p1',
		track: 'ANIMAL_WELFARE',
		orgKey: 'ca:example-rescue',
		email: 'info@examplerescue.org',
		domain: 'examplerescue.org',
		status: 'NEW',
		existingTouches: [],
		...overrides,
	};
}

function refuse(
	entries = [batchEntry('p1', 'ANIMAL_WELFARE')],
	opts: {
		prospects?: BatchProspect[];
		suppressions?: SuppressionRef[];
		accepting?: Set<OutreachTrack>;
		track?: OutreachTrack;
	} = {},
) {
	return batchRefusals({
		request: { track: opts.track ?? 'ANIMAL_WELFARE', entries },
		prospects: new Map((opts.prospects ?? [prospect()]).map((p) => [p.id, p])),
		suppressions: opts.suppressions ?? [],
		postalAddress: POSTAL,
		acceptingTracks: opts.accepting ?? ALL_TRACKS,
	});
}

describe('prospectSubmissionSchema', () => {
	it('normalizes the address and state, defaulting to CA', () => {
		const parsed = prospectSubmissionSchema.parse(
			prospectSubmission({ state: undefined }),
		);
		expect(parsed.email).toBe('info@examplerescue.org');
		expect(parsed.state).toBe('CA');
		expect(
			prospectSubmissionSchema.parse(prospectSubmission({ state: 'nv' })).state,
		).toBe('NV');
	});

	it('requires evidence, and carries no status', () => {
		expect(
			prospectSubmissionSchema.safeParse(prospectSubmission({ evidence: [] }))
				.success,
		).toBe(false);
		const parsed = prospectSubmissionSchema.parse(
			prospectSubmission({ status: 'CONTACTED' }),
		);
		expect(parsed).not.toHaveProperty('status');
	});
});

describe('batchRequestSchema', () => {
	it('caps a batch at a day of first touches and carries no window or approval', () => {
		const entries = Array.from({ length: 26 }, (_, i) =>
			batchEntry(`p${i}`, 'ANIMAL_WELFARE'),
		);
		expect(
			batchRequestSchema.safeParse({ track: 'ANIMAL_WELFARE', entries })
				.success,
		).toBe(false);
		const parsed = batchRequestSchema.parse({
			track: 'ANIMAL_WELFARE',
			entries: entries.slice(0, 1),
			status: 'APPROVED',
			windowStart: '2026-12-10T17:00:00Z',
		});
		expect(Object.keys(parsed).sort()).toEqual(['entries', 'track']);
	});
});

describe('batchRefusals', () => {
	it('accepts a clean batch', () => {
		expect(refuse()).toEqual([]);
	});

	it('refuses a paused track', () => {
		expect(refuse(undefined, { accepting: new Set(['YOUTH']) })).toContainEqual(
			{
				prospectId: null,
				code: 'TRACK_PAUSED',
				track: 'ANIMAL_WELFARE',
			},
		);
	});

	it('refuses unknown and repeated prospects', () => {
		const r = refuse([
			batchEntry('p1', 'ANIMAL_WELFARE'),
			batchEntry('p1', 'ANIMAL_WELFARE'),
			batchEntry('ghost', 'ANIMAL_WELFARE'),
		]);
		expect(r).toEqual([
			{ prospectId: 'p1', code: 'DUPLICATE_IN_BATCH' },
			{ prospectId: 'ghost', code: 'UNKNOWN_PROSPECT' },
		]);
	});

	it('refuses a prospect on another track, or with no address', () => {
		expect(
			refuse(undefined, { prospects: [prospect({ track: 'FOOD_BANK' })] }),
		).toContainEqual({
			prospectId: 'p1',
			code: 'WRONG_TRACK',
			track: 'FOOD_BANK',
		});
		expect(
			refuse(undefined, { prospects: [prospect({ email: null })] }),
		).toContainEqual({
			prospectId: 'p1',
			code: 'NO_EMAIL',
		});
	});

	it('refuses an org that already had a first touch, and one not open to drafting', () => {
		expect(
			refuse(undefined, {
				prospects: [prospect({ existingTouches: ['T1'], status: 'COMPLETED' })],
			}),
		).toEqual([{ prospectId: 'p1', code: 'PRIOR_FIRST_TOUCH' }]);
		for (const status of [
			'QUEUED',
			'MANUAL_REVIEW',
			'OPTED_OUT',
			'IN_CONVERSATION',
		] as const) {
			expect(
				refuse(undefined, { prospects: [prospect({ status })] }),
				status,
			).toEqual([{ prospectId: 'p1', code: 'NOT_DRAFTABLE', status }]);
		}
		expect(
			refuse(undefined, { prospects: [prospect({ status: 'NEEDS_CONTACT' })] }),
		).toEqual([]);
	});

	it('refuses a suppressed prospect by address, org key or domain', () => {
		for (const s of [
			{ orgKey: null, email: 'INFO@examplerescue.org', domain: null },
			{ orgKey: 'ca:example-rescue', email: null, domain: null },
			{ orgKey: null, email: null, domain: 'examplerescue.org' },
		]) {
			expect(
				refuse(undefined, { suppressions: [{ ...s, reason: 'DNC' }] }),
			).toEqual([{ prospectId: 'p1', code: 'SUPPRESSED', reason: 'DNC' }]);
		}
	});

	it('refuses touches that are not exactly the track sequence', () => {
		const expected = ['T1', 'FU1', 'FU2'];
		for (const touches of [
			['T1', 'FU1'],
			['FU1', 'T1', 'FU2'],
			['T1', 'FU1', 'FU2', 'FU2'],
		] as const) {
			expect(
				refuse([
					{ prospectId: 'p1', touches: touches.map((t) => goodCopy(t)) },
				]),
				touches.join(','),
			).toEqual([{ prospectId: 'p1', code: 'WRONG_TOUCHES', expected }]);
		}
		// Youth sends no FU2.
		expect(
			refuse(
				[
					{
						prospectId: 'p1',
						touches: ['T1', 'FU1', 'FU2'].map((t) => goodCopy(t as 'T1')),
					},
				],
				{
					track: 'YOUTH',
					prospects: [prospect({ track: 'YOUTH' })],
				},
			),
		).toEqual([
			{ prospectId: 'p1', code: 'WRONG_TOUCHES', expected: ['T1', 'FU1'] },
		]);
	});

	it('refuses copy without the footer, the opt-out line or UTM tags, per touch', () => {
		const entry = batchEntry('p1', 'ANIMAL_WELFARE');
		entry.touches[1] = goodCopy('FU1', {
			text: 'See https://volunteerready.org/pricing',
			html: `<p>If this isn't relevant, reply and I'll stop contacting you.</p><p>${POSTAL}</p>`,
		});
		expect(refuse([entry])).toEqual([
			{
				prospectId: 'p1',
				code: 'COPY',
				touch: 'FU1',
				issue: { code: 'MISSING_POSTAL_FOOTER', part: 'text' },
			},
			{
				prospectId: 'p1',
				code: 'COPY',
				touch: 'FU1',
				issue: { code: 'MISSING_OPT_OUT', part: 'text' },
			},
			{
				prospectId: 'p1',
				code: 'COPY',
				touch: 'FU1',
				issue: {
					code: 'LINK_WITHOUT_UTM',
					part: 'text',
					url: 'https://volunteerready.org/pricing',
				},
			},
		]);
	});

	it('reports every problem in one pass', () => {
		const r = refuse([batchEntry('p1', 'ANIMAL_WELFARE')], {
			prospects: [prospect({ email: null, track: 'FOOD_BANK' })],
			accepting: new Set(),
		});
		expect(r.map((x) => x.code)).toEqual([
			'TRACK_PAUSED',
			'WRONG_TRACK',
			'NO_EMAIL',
		]);
	});
});

describe('findBlockingSuppression', () => {
	it('never blocks on a freemail domain', () => {
		const target = {
			orgKey: 'ca:k9',
			email: 'k9@gmail.com',
			domain: 'gmail.com',
		};
		expect(
			findBlockingSuppression(target, [
				{ orgKey: null, email: null, domain: 'gmail.com', reason: 'MANUAL' },
			]),
		).toBeNull();
	});
});

describe('classification', () => {
	it('maps each classification to its effect', () => {
		expect(classificationEffect('HUMAN_REPLY')).toEqual({
			suppression: 'REPLY',
			prospectStatus: 'IN_CONVERSATION',
			followUps: 'SKIP',
		});
		expect(classificationEffect('OPT_OUT').suppression).toBe('OPT_OUT');
		expect(classificationEffect('BOUNCE_NOTICE').prospectStatus).toBe(
			'BOUNCED',
		);
		expect(classificationEffect('AUTO_REPLY')).toEqual({
			suppression: null,
			prospectStatus: null,
			followUps: 'RELEASE',
		});
		expect(classificationEffect('SPAM').followUps).toBe('STAY_PAUSED');
	});

	it('lets an opt-out override anything, and nothing else move a settled prospect', () => {
		expect(nextProspectStatus('COMPLETED', 'OPTED_OUT')).toBe('OPTED_OUT');
		expect(nextProspectStatus('OPTED_OUT', 'OPTED_OUT')).toBeNull();
		expect(nextProspectStatus('OPTED_OUT', 'IN_CONVERSATION')).toBeNull();
		expect(nextProspectStatus('DISQUALIFIED', 'BOUNCED')).toBeNull();
		expect(nextProspectStatus('CONTACTED', 'IN_CONVERSATION')).toBe(
			'IN_CONVERSATION',
		);
		expect(nextProspectStatus('CONTACTED', null)).toBeNull();
	});

	it('suppresses the org on a reply, the sender on an unmatched opt-out, the bounced address on a bounce', () => {
		const p = { id: 'p1', orgKey: 'ca:x', email: 'Info@x.org' };
		expect(
			classificationSuppressionTarget({
				reason: 'REPLY',
				fromEmail: 'a@x.org',
				prospect: p,
			}),
		).toEqual({
			prospectId: 'p1',
			orgKey: 'ca:x',
			email: null,
		});
		expect(
			classificationSuppressionTarget({
				reason: 'REPLY',
				fromEmail: 'a@x.org',
				prospect: null,
			}),
		).toBeNull();
		expect(
			classificationSuppressionTarget({
				reason: 'OPT_OUT',
				fromEmail: ' A@Y.org ',
				prospect: null,
			}),
		).toEqual({
			prospectId: null,
			orgKey: null,
			email: 'a@y.org',
		});
		expect(
			classificationSuppressionTarget({
				reason: 'OPT_OUT',
				fromEmail: 'a@x.org',
				prospect: p,
			}),
		).toEqual({
			prospectId: 'p1',
			orgKey: 'ca:x',
			email: 'a@x.org',
		});
		expect(
			classificationSuppressionTarget({
				reason: 'BOUNCE',
				fromEmail: 'mailer-daemon@google.com',
				prospect: p,
			}),
		).toEqual({ prospectId: 'p1', orgKey: null, email: 'info@x.org' });
		expect(
			classificationSuppressionTarget({
				reason: 'BOUNCE',
				fromEmail: 'mailer-daemon@x',
				prospect: null,
			}),
		).toBeNull();
	});
});

describe('parseStatusQuery', () => {
	const q = (s: string) => parseStatusQuery(new URLSearchParams(s));

	it('parses the cursor', () => {
		expect(q('since=2026-12-01T00:00:00Z')).toEqual({
			since: new Date('2026-12-01T00:00:00Z'),
			afterId: null,
			kind: null,
			limit: 200,
		});
		expect(
			q('since=2026-12-01T00:00:00Z&kind=messages&afterId=abc_1-2&limit=500')
				?.afterId,
		).toBe('abc_1-2');
	});

	it('refuses what it cannot read', () => {
		for (const s of [
			'',
			'since=nope',
			'since=2026-12-01T00:00:00Z&kind=users',
			'since=2026-12-01T00:00:00Z&afterId=abc',
			'since=2026-12-01T00:00:00Z&kind=messages&afterId=a b',
			'since=2026-12-01T00:00:00Z&limit=0',
			'since=2026-12-01T00:00:00Z&limit=501',
		]) {
			expect(q(s), s).toBeNull();
		}
	});
});

describe('parseAcceptingTracks', () => {
	it('defaults to youth and animal welfare, food bank paused', () => {
		expect([...parseAcceptingTracks(undefined)].sort()).toEqual([
			'ANIMAL_WELFARE',
			'YOUTH',
		]);
		expect([...parseAcceptingTracks(' food_bank , bogus')]).toEqual([
			'FOOD_BANK',
		]);
		expect(parseAcceptingTracks('').size).toBe(0);
	});
});
