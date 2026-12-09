import { describe, expect, it } from 'vitest';
import {
	extractEmailAddress,
	isVolunteerReadyAddress,
	matchOutreachReply,
	type ProspectRef,
	parseMessageIds,
	type SentMessageRef,
} from './outreach-reply-matching';

const prospects: ProspectRef[] = [
	{
		id: 'p-cattown',
		email: 'quinn@cattownoakland.org',
		domain: 'cattownoakland.org',
	},
	{ id: 'p-cwob', email: 'info@cwob.org', domain: 'cwob.org' },
	{ id: 'p-gmail', email: 'k9rescue@gmail.com', domain: null },
	// A bad row whose domain slipped through as freemail must still not match.
	{ id: 'p-bad', email: 'someone@yahoo.com', domain: 'yahoo.com' },
];

const sent: SentMessageRef[] = [
	{
		id: 'm-cwob-t1',
		prospectId: 'p-cwob',
		messageIdHeader: '<outreach.m-cwob-t1@hello.volunteerready.org>',
		resendId: 'aaaa-1111',
	},
	{
		id: 'm-cattown-t1',
		prospectId: 'p-cattown',
		messageIdHeader: null,
		resendId: 'bbbb-2222',
	},
];

describe('matchOutreachReply', () => {
	it('matches on In-Reply-To before anything else', () => {
		// The sender is Cat Town's address, but the header names the CWOB send.
		expect(
			matchOutreachReply(
				{
					from: 'Quinn <quinn@cattownoakland.org>',
					inReplyTo: '<outreach.m-cwob-t1@hello.volunteerready.org>',
					references: [],
				},
				sent,
				prospects,
			),
		).toEqual({
			kind: 'HEADER',
			prospectIds: ['p-cwob'],
			messageId: 'm-cwob-t1',
		});
	});

	it('matches on References, and on a provider id in the local part', () => {
		expect(
			matchOutreachReply(
				{
					from: 'board@elsewhere.org',
					inReplyTo: '<unrelated@mail.elsewhere.org>',
					references: ['<x@y.org> <bbbb-2222@email.amazonses.com>'],
				},
				sent,
				prospects,
			),
		).toEqual({
			kind: 'HEADER',
			prospectIds: ['p-cattown'],
			messageId: 'm-cattown-t1',
		});
	});

	it('falls back to the sender address, case-insensitively', () => {
		expect(
			matchOutreachReply(
				{ from: 'K9Rescue@Gmail.com', inReplyTo: null, references: [] },
				sent,
				prospects,
			),
		).toEqual({ kind: 'ADDRESS', prospectIds: ['p-gmail'], messageId: null });
	});

	it('falls back to the sender domain, including subdomains', () => {
		expect(
			matchOutreachReply(
				{
					from: 'Director <director@cwob.org>',
					inReplyTo: null,
					references: [],
				},
				sent,
				prospects,
			),
		).toEqual({ kind: 'DOMAIN', prospectIds: ['p-cwob'], messageId: null });
		expect(
			matchOutreachReply(
				{
					from: 'staff@mail.cattownoakland.org',
					inReplyTo: null,
					references: [],
				},
				sent,
				prospects,
			)?.prospectIds,
		).toEqual(['p-cattown']);
	});

	it("matches the contact mailbox's domain when the website's differs", () => {
		// A city shelter: site on its own domain, mail on the city's.
		const shelter: ProspectRef = {
			id: 'p-hayward',
			email: 'shelter.volunteers@hayward-ca.gov',
			domain: 'haywardanimals.org',
		};
		expect(
			matchOutreachReply(
				{
					from: 'Anastasia.Peterson@hayward-ca.gov',
					inReplyTo: null,
					references: [],
				},
				[],
				[...prospects, shelter],
			),
		).toEqual({ kind: 'DOMAIN', prospectIds: ['p-hayward'], messageId: null });
	});

	it('never matches a freemail sender by domain', () => {
		for (const from of ['stranger@gmail.com', 'stranger@yahoo.com']) {
			expect(
				matchOutreachReply(
					{ from, inReplyTo: null, references: [] },
					sent,
					prospects,
				),
			).toBeNull();
		}
	});

	it('never matches our own domain, and returns every prospect a rule hits', () => {
		expect(
			matchOutreachReply(
				{ from: 'jason@volunteerready.org', inReplyTo: null, references: [] },
				sent,
				[
					...prospects,
					{ id: 'p-us', email: null, domain: 'volunteerready.org' },
				],
			),
		).toBeNull();
		const twins: ProspectRef[] = [
			{ id: 'p-2', email: 'info@shared.org', domain: 'shared.org' },
			{ id: 'p-1', email: 'info@shared.org', domain: 'shared.org' },
		];
		expect(
			matchOutreachReply(
				{ from: 'info@shared.org', inReplyTo: null, references: [] },
				[],
				twins,
			)?.prospectIds,
		).toEqual(['p-1', 'p-2']);
	});

	it('returns null when nothing matches', () => {
		expect(
			matchOutreachReply(
				{ from: 'nobody@unknown.org', inReplyTo: '<x@y>', references: [] },
				sent,
				prospects,
			),
		).toBeNull();
	});
});

describe('address helpers', () => {
	it('extracts the bare address', () => {
		expect(extractEmailAddress('"Doe, Jane" <Jane@X.org>')).toBe('jane@x.org');
		expect(extractEmailAddress(' jane@x.org ')).toBe('jane@x.org');
		expect(extractEmailAddress('Jane')).toBeNull();
	});

	it('recognizes volunteerready.org recipients only', () => {
		expect(isVolunteerReadyAddress('Jason <jason@volunteerready.org>')).toBe(
			true,
		);
		expect(isVolunteerReadyAddress('hello@hello.volunteerready.org')).toBe(
			true,
		);
		expect(
			isVolunteerReadyAddress('jason@volunteerready.org.evil.invalid'),
		).toBe(false);
		expect(isVolunteerReadyAddress('jason@thehashrocket.com')).toBe(false);
	});

	it('parses Message-ID lists', () => {
		expect(parseMessageIds('<a@b> <c@d>')).toEqual(['a@b', 'c@d']);
		expect(parseMessageIds('a@b')).toEqual(['a@b']);
		expect(parseMessageIds(null)).toEqual([]);
	});
});
