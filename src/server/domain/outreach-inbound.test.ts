import { describe, expect, it } from 'vitest';
import {
	forwardConfig,
	headerValue,
	inboundRecordFrom,
	isAddressedToUs,
	type ReceivedEmail,
	referencedMessageIds,
	replyPauseReason,
	senderDomainCandidates,
} from './outreach-inbound';

function email(overrides: Partial<ReceivedEmail> = {}): ReceivedEmail {
	return {
		id: 'rcv-1',
		from: 'Jane Doe <Jane@Hayward-CA.gov>',
		to: ['jason@volunteerready.org'],
		cc: null,
		received_for: null,
		subject: 'Re: Volunteer hours',
		text: 'Sounds good',
		html: null,
		headers: {
			'In-Reply-To': '<abc@hello.volunteerready.org>',
			References: '<root@x.org> <abc@hello.volunteerready.org>',
		},
		message_id: '<reply-1@hayward-ca.gov>',
		created_at: '2026-12-09T17:00:00.000Z',
		...overrides,
	};
}

describe('isAddressedToUs', () => {
	it('takes mail to volunteerready.org or a subdomain', () => {
		expect(isAddressedToUs(email())).toBe(true);
		expect(
			isAddressedToUs(email({ to: ['Hello <hi@hello.volunteerready.org>'] })),
		).toBe(true);
	});

	it('takes mail where only cc or received_for is ours', () => {
		expect(
			isAddressedToUs(
				email({
					to: ['a@other.org'],
					received_for: ['jason@volunteerready.org'],
				}),
			),
		).toBe(true);
		expect(
			isAddressedToUs(
				email({ to: ['a@other.org'], cc: ['j@volunteerready.org'] }),
			),
		).toBe(true);
	});

	it('ignores other domains, including look-alikes', () => {
		expect(isAddressedToUs(email({ to: ['x@lelander.com'] }))).toBe(false);
		expect(isAddressedToUs(email({ to: ['x@notvolunteerready.org'] }))).toBe(
			false,
		);
		expect(
			isAddressedToUs(email({ to: ['x@volunteerready.org.evil.com'] })),
		).toBe(false);
		expect(isAddressedToUs(email({ to: null }))).toBe(false);
	});
});

describe('headerValue', () => {
	it('reads headers case-insensitively', () => {
		expect(headerValue({ 'IN-REPLY-TO': '<a@b>' }, 'in-reply-to')).toBe(
			'<a@b>',
		);
		expect(headerValue({ x: '  ' }, 'x')).toBeNull();
		expect(headerValue(null, 'x')).toBeNull();
	});
});

describe('inboundRecordFrom', () => {
	it('normalizes the sender and strips Message-ID brackets', () => {
		const r = inboundRecordFrom(email());
		expect(r.fromEmail).toBe('jane@hayward-ca.gov');
		expect(r.rfcMessageId).toBe('reply-1@hayward-ca.gov');
		expect(r.inReplyTo).toBe('<abc@hello.volunteerready.org>');
		expect(r.references).toEqual([
			'root@x.org',
			'abc@hello.volunteerready.org',
		]);
		expect(r.receivedAt.toISOString()).toBe('2026-12-09T17:00:00.000Z');
		expect(r.toEmails).toEqual(['jason@volunteerready.org']);
	});

	it('falls back to the Message-ID header and an empty subject', () => {
		const r = inboundRecordFrom(
			email({
				message_id: null,
				subject: null,
				headers: { 'Message-ID': '<m@x.org>' },
			}),
		);
		expect(r.rfcMessageId).toBe('m@x.org');
		expect(r.subject).toBe('');
		expect(r.inReplyTo).toBeNull();
		expect(r.references).toEqual([]);
	});

	it('lists every referenced id once, In-Reply-To first', () => {
		expect(referencedMessageIds(inboundRecordFrom(email()))).toEqual([
			'abc@hello.volunteerready.org',
			'root@x.org',
		]);
	});
});

describe('senderDomainCandidates', () => {
	it('lists the domain and each parent with two labels or more', () => {
		expect(senderDomainCandidates('a@mail.hayward-ca.gov')).toEqual([
			'mail.hayward-ca.gov',
			'hayward-ca.gov',
		]);
		expect(senderDomainCandidates('not an address')).toEqual([]);
	});
});

describe('forwardConfig', () => {
	it('is off unless enabled with a valid address', () => {
		expect(forwardConfig({})).toEqual({ enabled: false });
		expect(forwardConfig({ OUTREACH_FORWARD_TO: 'ops@x.org' })).toEqual({
			enabled: false,
		});
		expect(forwardConfig({ OUTREACH_FORWARD_ENABLED: 'true' })).toEqual({
			enabled: false,
		});
		expect(
			forwardConfig({
				OUTREACH_FORWARD_ENABLED: 'TRUE',
				OUTREACH_FORWARD_TO: 'ops@x.org',
			}),
		).toEqual({ enabled: true, to: 'ops@x.org' });
	});
});

it('names the inbound row in the pause reason', () => {
	expect(replyPauseReason('in-1')).toBe('PAUSED_BY_REPLY:in-1');
});
