import { describe, expect, it } from 'vitest';
import {
	type ApprovalHashMessage,
	canEditOutreachMessage,
	checkOutreachCopy,
	outreachApprovalHash,
	outreachMessageHash,
	outreachOrgKey,
	prospectDomain,
	TRACK_TOUCHES,
} from './outreach';

describe('outreachOrgKey', () => {
	it('ignores case, punctuation, "the", "&" and corporate suffixes', () => {
		const key = outreachOrgKey('Humane Society of Stanislaus County', 'CA');
		expect(
			outreachOrgKey('The Humane Society of Stanislaus County, Inc.', 'ca'),
		).toBe(key);
		expect(outreachOrgKey('HUMANE SOCIETY OF STANISLAUS COUNTY', 'CA')).toBe(
			key,
		);
		expect(outreachOrgKey('Cats & Dogs Rescue', 'CA')).toBe(
			outreachOrgKey('Cats and Dogs Rescue', 'CA'),
		);
		expect(outreachOrgKey("Toni's Kitty Rescue", 'CA')).toBe(
			'ca:tonis-kitty-rescue',
		);
		expect(outreachOrgKey('Café Pets', 'CA')).toBe('ca:cafe-pets');
	});

	it('keeps same-named orgs in different states apart', () => {
		expect(outreachOrgKey('Animal Rescue League', 'CA')).not.toBe(
			outreachOrgKey('Animal Rescue League', 'OR'),
		);
	});

	it('does not strip a suffix that is the whole name', () => {
		expect(outreachOrgKey('Inc', 'CA')).toBe('ca:inc');
	});

	it('refuses an unusable state or name', () => {
		expect(() => outreachOrgKey('Cat Town', 'California')).toThrow();
		expect(() => outreachOrgKey('—', 'CA')).toThrow();
	});
});

describe('prospectDomain', () => {
	it('prefers the website host without www', () => {
		expect(
			prospectDomain({
				website: 'https://www.CatTownOakland.org/adopt',
				email: 'x@gmail.com',
			}),
		).toBe('cattownoakland.org');
		expect(prospectDomain({ website: 'cwob.org' })).toBe('cwob.org');
	});

	it('falls back to the mailbox domain, but never a freemail one', () => {
		expect(prospectDomain({ website: null, email: 'Info@CWOB.org' })).toBe(
			'cwob.org',
		);
		expect(
			prospectDomain({ website: null, email: 'k9bff@hotmail.com' }),
		).toBeNull();
		expect(
			prospectDomain({ website: 'not a url at all', email: null }),
		).toBeNull();
	});
});

describe('TRACK_TOUCHES', () => {
	it('youth stops after FU1; the others send FU2', () => {
		expect(TRACK_TOUCHES.YOUTH).toEqual(['T1', 'FU1']);
		expect(TRACK_TOUCHES.ANIMAL_WELFARE).toEqual(['T1', 'FU1', 'FU2']);
		expect(TRACK_TOUCHES.FOOD_BANK).toEqual(['T1', 'FU1', 'FU2']);
	});
});

const base: ApprovalHashMessage[] = [
	{
		id: 'm1',
		touch: 'T1',
		toEmail: 'info@example.org',
		subject: 'Volunteer hours at Example',
		text: 'Hi there',
		html: '<p>Hi there</p>',
	},
	{
		id: 'm2',
		touch: 'FU1',
		toEmail: 'info@example.org',
		subject: 'Re: Volunteer hours at Example',
		text: 'Following up',
		html: '<p>Following up</p>',
	},
];

describe('approval hash', () => {
	const approved = outreachApprovalHash(base);

	it.each(['toEmail', 'subject', 'text', 'html'] as const)(
		'changes when %s changes on any message',
		(field) => {
			for (const index of [0, 1]) {
				const edited = base.map((m, i) =>
					i === index ? { ...m, [field]: `${m[field]}x` } : m,
				);
				expect(outreachApprovalHash(edited)).not.toBe(approved);
			}
		},
	);

	it('changes when a message is added or its touch changes', () => {
		expect(
			outreachApprovalHash([...base, { ...base[1], id: 'm3', touch: 'FU2' }]),
		).not.toBe(approved);
		expect(
			outreachApprovalHash([base[0], { ...base[1], touch: 'FU2' }]),
		).not.toBe(approved);
	});

	it('does not depend on row order or recipient case', () => {
		expect(outreachApprovalHash([base[1], base[0]])).toBe(approved);
		expect(
			outreachApprovalHash([
				{ ...base[0], toEmail: ' INFO@Example.org ' },
				base[1],
			]),
		).toBe(approved);
	});

	it('hashes subject and body byte for byte', () => {
		const m = base[0];
		expect(outreachMessageHash({ ...m, subject: `${m.subject} ` })).not.toBe(
			outreachMessageHash(m),
		);
		expect(outreachMessageHash({ ...m, text: 'Hi\r\nthere' })).not.toBe(
			outreachMessageHash({ ...m, text: 'Hi\nthere' }),
		);
	});
});

describe('canEditOutreachMessage', () => {
	it('allows edits until the message starts sending', () => {
		expect(canEditOutreachMessage('DRAFT')).toBe(true);
		expect(canEditOutreachMessage('APPROVED')).toBe(true);
		expect(canEditOutreachMessage('HELD')).toBe(true);
		expect(canEditOutreachMessage('SENDING')).toBe(false);
		expect(canEditOutreachMessage('SENT')).toBe(false);
		expect(canEditOutreachMessage('REPLIED')).toBe(false);
	});
});

describe('checkOutreachCopy', () => {
	const postalAddress = '100 Example Street, Exampletown, CA 90000';
	const link =
		'https://www.volunteerready.org/for/coordinators?utm_source=hermes&utm_medium=email&utm_campaign=youth-t1';
	const text = [
		'Hi Sam,',
		`Here's a look: ${link}.`,
		'Book a time: https://calendar.app.google/abc123',
		"If this isn't relevant, reply and I'll stop contacting you.",
		'',
		'VolunteerReady',
		'100 Example Street,',
		'Exampletown, CA 90000',
	].join('\n');
	const html = `<p>Hi Sam,</p><p>Here's a <a href="${link.replace(/&/g, '&amp;')}">look</a>.</p><p>If this isn't relevant, reply and I'll stop contacting you.</p><p>VolunteerReady<br>100 Example Street, Exampletown, CA 90000</p>`;

	it('passes copy that meets every rule', () => {
		expect(checkOutreachCopy({ text, html, postalAddress })).toEqual([]);
	});

	it('flags a missing postal footer in either part', () => {
		expect(
			checkOutreachCopy({
				text: text.replace('CA 90000', ''),
				html,
				postalAddress,
			}),
		).toEqual([{ code: 'MISSING_POSTAL_FOOTER', part: 'text' }]);
		expect(
			checkOutreachCopy({
				text,
				html: html.replace('CA 90000', ''),
				postalAddress,
			}),
		).toEqual([{ code: 'MISSING_POSTAL_FOOTER', part: 'html' }]);
	});

	it('flags a missing opt-out line', () => {
		const issues = checkOutreachCopy({
			text: text.replace("I'll stop contacting you", 'thanks'),
			html: html.replace("I'll stop contacting you", 'thanks'),
			postalAddress,
		});
		expect(issues).toEqual([
			{ code: 'MISSING_OPT_OUT', part: 'text' },
			{ code: 'MISSING_OPT_OUT', part: 'html' },
		]);
	});

	it('flags our links without UTM tags, but not third-party or unsubscribe links', () => {
		const bare = 'https://volunteerready.org/#walkthrough';
		const issues = checkOutreachCopy({
			text: `${text}\n${bare}\nhttps://volunteerready.org/api/unsubscribe/outreach?token=x`,
			html: `${html}<a href="https://app.volunteerready.org/?utm_source=outreach">x</a>`,
			postalAddress,
		});
		expect(issues).toEqual([
			{ code: 'LINK_WITHOUT_UTM', part: 'text', url: bare },
			{
				code: 'LINK_WITHOUT_UTM',
				part: 'html',
				url: 'https://app.volunteerready.org/?utm_source=outreach',
			},
		]);
	});

	it('refuses to run without an address to check against', () => {
		expect(() =>
			checkOutreachCopy({ text, html, postalAddress: '  ' }),
		).toThrow();
	});
});
