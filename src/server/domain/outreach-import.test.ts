import { describe, expect, it } from 'vitest';
import {
	importInput,
	prospectRow,
	REAL_TRACKER_HEADER,
	trackerRow,
} from '@/test/outreach-import-fixtures';
import { outreachOrgKey } from './outreach';
import {
	buildOutreachImportPlan,
	countImportPlan,
	IMPORTED_COPY_UNAVAILABLE,
	OutreachImportFormatError,
	parseHermesTimestamp,
	readComplaintBaseline,
	readCsvRows,
	readReplyActions,
	stateFromAddress,
	TRACKER_COLUMNS,
} from './outreach-import';

const errors = (plan: ReturnType<typeof buildOutreachImportPlan>) =>
	plan.problems.filter((p) => p.severity === 'error');

describe('readCsvRows', () => {
	it('reads the real tracker header', () => {
		const rows = readCsvRows(
			`${REAL_TRACKER_HEADER}\nAW-9,email,sent`,
			TRACKER_COLUMNS,
			't',
		);
		expect(rows[0].get('lead_id')).toBe('AW-9');
		expect(rows[0].get('send_status')).toBe('sent');
	});

	it('refuses a file missing a column it reads', () => {
		const header = REAL_TRACKER_HEADER.replace(
			'resend_email_id,',
			'resend_id,',
		);
		expect(() => readCsvRows(header, TRACKER_COLUMNS, 'tracker.csv')).toThrow(
			OutreachImportFormatError,
		);
		expect(() => readCsvRows('', TRACKER_COLUMNS, 'tracker.csv')).toThrow(
			/empty/,
		);
	});
});

describe('field parsing', () => {
	it("reads Hermes's zone-less timestamps as Pacific time", () => {
		expect(parseHermesTimestamp('2026-06-18T08:16:37')?.toISOString()).toBe(
			'2026-06-18T15:16:37.000Z',
		);
		expect(parseHermesTimestamp('2026-12-07T10:00:00')?.toISOString()).toBe(
			'2026-12-07T18:00:00.000Z',
		);
		expect(parseHermesTimestamp('soon')).toBeNull();
	});

	it('takes the state from an address, defaulting to California', () => {
		expect(stateFromAddress('9 Elm St, Reno, NV 89501')).toBe('NV');
		expect(stateFromAddress('Modesto')).toBe('CA');
	});
});

describe('sent history', () => {
	it('imports each sent touch with its Resend id and Pacific send time', () => {
		const plan = buildOutreachImportPlan(
			importInput({ trackers: { ANIMAL_WELFARE: [trackerRow({})] } }),
		);
		expect(errors(plan)).toEqual([]);
		expect(
			plan.messages.map((m) => [m.touch, m.resendId, m.idempotencyKey]),
		).toEqual([
			['T1', 'resend-t1', 'import/AW-001/T1'],
			['FU1', 'resend-fu1', 'import/AW-001/FU1'],
			['FU2', 'resend-fu2', 'import/AW-001/FU2'],
		]);
		const [t1, fu1] = plan.messages;
		expect(t1.sentAt.toISOString()).toBe('2026-06-18T15:16:37.000Z');
		expect(t1.subject).toBe('Volunteer hours at Example Rescue');
		expect(t1.html).toBe(
			'<p>Hi there,</p><p>A short note.</p><p>VolunteerReady</p>',
		);
		expect(fu1.text).toBe(IMPORTED_COPY_UNAVAILABLE);
		expect(plan.prospects[0]).toMatchObject({
			externalLeadId: 'AW-001',
			status: 'COMPLETED',
			domain: 'examplerescue.org',
		});
	});

	it('leaves scheduled-but-unsent follow-ups to Hermes and counts them', () => {
		const plan = buildOutreachImportPlan(
			importInput({
				trackers: {
					YOUTH: [
						trackerRow({
							lead_id: 'YS-001',
							send_status: 'sent',
							followup_1_due: '2026-12-14',
							followup_1_sent_at: '',
							followup_1_resend_email_id: '',
							followup_2_due: '',
							followup_2_sent_at: '',
							followup_2_resend_email_id: '',
						}),
					],
				},
			}),
		);
		expect(plan.messages.map((m) => m.touch)).toEqual(['T1']);
		expect(plan.pendingFollowUps).toEqual([
			{
				orgKey: 'ca:example-rescue',
				track: 'YOUTH',
				touch: 'FU1',
				due: '2026-12-14',
			},
		]);
	});

	it('does not count a due date once the sequence has ended', () => {
		const plan = buildOutreachImportPlan(
			importInput({
				trackers: {
					ANIMAL_WELFARE: [
						trackerRow({
							send_status: 'opted_out',
							followup_1_sent_at: '',
							followup_1_resend_email_id: '',
							followup_2_sent_at: '',
							followup_2_resend_email_id: '',
						}),
					],
				},
			}),
		);
		expect(plan.pendingFollowUps).toEqual([]);
	});

	it('refuses two tracker rows for one organization, in any track', () => {
		const plan = buildOutreachImportPlan(
			importInput({
				trackers: {
					ANIMAL_WELFARE: [trackerRow({})],
					FOOD_BANK: [
						trackerRow({
							lead_id: 'FB-001',
							Organization: 'The Example Rescue, Inc.',
						}),
					],
				},
			}),
		);
		expect(errors(plan)).toHaveLength(1);
		expect(errors(plan)[0].message).toMatch(/two sequences/);
		expect(
			plan.messages.every((m) => m.idempotencyKey.startsWith('import/AW-001/')),
		).toBe(true);
	});

	it('refuses a follow-up sent without the touch before it', () => {
		const plan = buildOutreachImportPlan(
			importInput({
				trackers: {
					ANIMAL_WELFARE: [trackerRow({ sent_at: '', resend_email_id: '' })],
				},
			}),
		);
		expect(errors(plan).map((p) => p.message)).toEqual([
			'FU1 was sent but the touch before it was not.',
			'FU2 was sent but the touch before it was not.',
		]);
	});

	it('refuses a Resend id with no send time, and an unreadable time', () => {
		const plan = buildOutreachImportPlan(
			importInput({
				trackers: {
					ANIMAL_WELFARE: [
						trackerRow({ followup_2_sent_at: '' }),
						trackerRow({
							lead_id: 'AW-002',
							Organization: 'Other',
							sent_at: 'yesterday',
						}),
					],
				},
			}),
		);
		expect(errors(plan).map((p) => p.message)).toEqual([
			'FU2 has a Resend id but no followup_2_sent_at.',
			'Unreadable sent_at "yesterday".',
			'FU1 was sent but the touch before it was not.',
			'FU2 was sent but the touch before it was not.',
		]);
	});

	it('keeps the first of several addresses and notes the rest', () => {
		const plan = buildOutreachImportPlan(
			importInput({
				trackers: {
					FOOD_BANK: [
						trackerRow({ lead_id: 'FB-1', Email: 'A@x.org; b@x.org' }),
					],
				},
			}),
		);
		expect(errors(plan)).toEqual([]);
		expect(plan.prospects[0].email).toBe('a@x.org');
		expect(plan.prospects[0].notes).toBe('Also on file: b@x.org');
		expect(plan.messages[0].toEmail).toBe('a@x.org');
	});
});

describe('prospects from the research files', () => {
	it('merges into the tracker row, adding evidence', () => {
		const plan = buildOutreachImportPlan(
			importInput({
				trackers: { ANIMAL_WELFARE: [trackerRow({})] },
				prospects: { ANIMAL_WELFARE: [prospectRow({})] },
			}),
		);
		expect(plan.prospects).toHaveLength(1);
		expect(plan.prospects[0].evidence).toEqual([
			{ url: 'https://examplerescue.org/contact', observedAt: '2026-06-10' },
		]);
	});

	it('adds untracked prospects as NEW, or DISQUALIFIED when Hermes ruled them out', () => {
		const plan = buildOutreachImportPlan(
			importInput({
				prospects: {
					ANIMAL_WELFARE: [
						prospectRow({
							Organization: 'Fresh Rescue',
							outreach_status: 'new_prospect',
						}),
						prospectRow({
							Organization: 'Far Rescue',
							outreach_status: 'out_of_footprint',
						}),
						prospectRow({
							Organization: 'Fresh Rescue',
							outreach_status: 'new_prospect',
						}),
					],
				},
			}),
		);
		expect(plan.prospects.map((p) => [p.orgName, p.status])).toEqual([
			['Fresh Rescue', 'NEW'],
			['Far Rescue', 'DISQUALIFIED'],
		]);
		expect(plan.problems).toEqual([
			expect.objectContaining({
				severity: 'warning',
				message: expect.stringMatching(/merged/),
			}),
		]);
	});

	it('keys an out-of-state research row by its own state', () => {
		const plan = buildOutreachImportPlan(
			importInput({
				prospects: {
					ANIMAL_WELFARE: [
						prospectRow({ Address: '9 Elm St, Reno, NV 89501' }),
					],
				},
			}),
		);
		expect(plan.prospects[0].orgKey).toBe(
			outreachOrgKey('Example Rescue', 'NV'),
		);
	});
});

describe('suppressions', () => {
	it('imports do-not-contact rows by reason, complaints acknowledged', () => {
		const plan = buildOutreachImportPlan(
			importInput({
				trackers: { ANIMAL_WELFARE: [trackerRow({})] },
				doNotContact: [
					{
						lead_id: 'AW-001',
						organization: 'Example Rescue',
						email: 'info@examplerescue.org',
						reason: 'opt_out_request',
						source: 'reply',
					},
					{
						lead_id: '',
						organization: 'K9 Friends',
						email: 'k9@hotmail.com',
						reason: 'Provider complaint suppression',
						source: 'Resend',
					},
					{
						lead_id: '',
						organization: 'Quiet Org',
						domain: 'quiet.org',
						email: '',
						reason: 'not_interested',
						source: 'User report',
					},
				],
				complaints: [
					{
						recipient: 'K9@hotmail.com',
						leadId: null,
						providerId: 'p1',
						organization: null,
					},
				],
			}),
		);
		expect(
			plan.suppressions.map((s) => [
				s.reason,
				s.email,
				s.orgKey,
				s.domain,
				s.acknowledged,
			]),
		).toEqual([
			['OPT_OUT', 'info@examplerescue.org', 'ca:example-rescue', null, false],
			['COMPLAINT', 'k9@hotmail.com', 'ca:k9-friends', null, true],
			['DNC', null, 'ca:quiet-org', 'quiet.org', false],
		]);
	});

	it('suppresses tracker rows that opted out, bounced or are in conversation', () => {
		const plan = buildOutreachImportPlan(
			importInput({
				trackers: {
					ANIMAL_WELFARE: [
						trackerRow({ send_status: 'in_conversation' }),
						trackerRow({
							lead_id: 'AW-2',
							Organization: 'B',
							Email: 'b@b.org',
							send_status: 'bounced',
						}),
						trackerRow({
							lead_id: 'AW-3',
							Organization: 'C',
							Email: 'c@c.org',
							send_status: 'completed',
						}),
					],
				},
			}),
		);
		expect(plan.suppressions.map((s) => [s.reason, s.email])).toEqual([
			['REPLY', 'info@examplerescue.org'],
			['BOUNCE', 'b@b.org'],
		]);
	});
});

describe('handled replies', () => {
	const reply = {
		receivingIds: ['recv-1', 'recv-2'],
		rfcMessageId: '<abc@mail.example>',
		receivedAt: ['2026-11-13T21:08:15.865Z', '2026-11-13T21:08:15.430Z'],
		classification: 'human',
		organization: 'Example Rescue',
		sender: 'Director <director@examplerescue.org>',
		forwardStatus: 'verified',
		forwardProviderId: 'fwd-1',
		forwardSubject: 'Fwd: Re: Volunteer hours',
	};

	it('stores one row per message, matched, classified and marked forwarded', () => {
		const plan = buildOutreachImportPlan(
			importInput({
				trackers: { ANIMAL_WELFARE: [trackerRow({})] },
				replies: [reply, { ...reply, receivingIds: ['recv-3'] }],
			}),
		);
		expect(plan.inbound).toEqual([
			{
				resendReceivingId: 'recv-1',
				aliasReceivingIds: ['recv-2'],
				rfcMessageId: '<abc@mail.example>',
				fromEmail: 'director@examplerescue.org',
				subject: 'Re: Volunteer hours',
				receivedAt: new Date('2026-11-13T21:08:15.865Z'),
				orgKey: 'ca:example-rescue',
				classification: 'HUMAN_REPLY',
				forwardedAt: new Date('2026-11-13T21:08:15.865Z'),
				forwardResendId: 'fwd-1',
			},
		]);
	});

	it('imports an unmatched reply unmatched, with a warning', () => {
		const plan = buildOutreachImportPlan(importInput({ replies: [reply] }));
		expect(plan.inbound[0].orgKey).toBeNull();
		expect(plan.problems[0].severity).toBe('warning');
	});

	it('matches a reply from a colleague at the contact mailbox domain', () => {
		const plan = buildOutreachImportPlan(
			importInput({
				trackers: {
					ANIMAL_WELFARE: [
						trackerRow({
							lead_id: 'AW-124',
							send_status: 'in_conversation',
							Organization: 'Hayward Animal Shelter',
							Email:
								'Shelter.volunteers@hayward-ca.gov; animal.services@Hayward-ca.gov',
							Website: 'https://www.haywardanimals.org/',
						}),
					],
				},
				// Two separate replies from the same person, weeks apart.
				replies: [
					{
						...reply,
						receivingIds: ['recv-nov'],
						rfcMessageId: '<nov@outlook.com>',
						organization: 'Hayward Animal Services',
						sender: 'Anastasia.Peterson@hayward-ca.gov',
					},
					{
						...reply,
						receivingIds: ['recv-dec'],
						rfcMessageId: '<dec@outlook.com>',
						organization: 'Hayward Animal Services',
						sender: 'Anastasia.Peterson@hayward-ca.gov',
					},
				],
			}),
		);
		expect(plan.inbound.map((i) => [i.resendReceivingId, i.orgKey])).toEqual([
			['recv-nov', 'ca:hayward-animal-shelter'],
			['recv-dec', 'ca:hayward-animal-shelter'],
		]);
		expect(
			plan.problems.filter((p) => p.source === 'reply_handling_actions.json'),
		).toEqual([]);
	});

	it("reads Hermes's JSON shapes", () => {
		expect(
			readReplyActions({
				replies: [
					{
						receiving_ids: ['r'],
						original_rfc_message_id: '<m@x>',
						received_at: ['2026-12-01T21:15:25.554Z'],
						classification: 'human',
						sender: 'a@b.org',
						forwarding: {
							status: 'verified',
							provider_id: 'f',
							payload: { subject: 'Fwd: hi' },
						},
					},
				],
			}),
		).toEqual([
			{
				receivingIds: ['r'],
				rfcMessageId: '<m@x>',
				receivedAt: ['2026-12-01T21:15:25.554Z'],
				classification: 'human',
				organization: null,
				sender: 'a@b.org',
				forwardStatus: 'verified',
				forwardProviderId: 'f',
				forwardSubject: 'Fwd: hi',
			},
		]);
		expect(
			readComplaintBaseline({
				complaint_reconciliation: {
					reconciled_complaints: [
						{ recipient: 'a@b.org', lead_id: 'YS-001', provider_id: 'p' },
					],
				},
			}),
		).toEqual([
			{
				recipient: 'a@b.org',
				leadId: 'YS-001',
				providerId: 'p',
				organization: null,
			},
		]);
		expect(() => readComplaintBaseline({})).toThrow(OutreachImportFormatError);
		expect(() => readReplyActions({})).toThrow(OutreachImportFormatError);
	});
});

describe('countImportPlan', () => {
	it('tallies per track and status, touch and reason', () => {
		const counts = countImportPlan(
			buildOutreachImportPlan(
				importInput({ trackers: { ANIMAL_WELFARE: [trackerRow({})] } }),
			),
		);
		expect(counts.prospectsByTrackAndStatus).toEqual({
			'ANIMAL_WELFARE COMPLETED': 1,
		});
		expect(counts.messagesByTrackAndTouch).toEqual({
			'ANIMAL_WELFARE FU1': 1,
			'ANIMAL_WELFARE FU2': 1,
			'ANIMAL_WELFARE T1': 1,
		});
		expect(counts.errors).toBe(0);
	});
});
