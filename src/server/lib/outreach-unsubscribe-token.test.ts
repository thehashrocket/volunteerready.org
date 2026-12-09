import { describe, expect, it } from 'vitest';
import {
	outreachUnsubscribeToken,
	outreachUnsubscribeUrl,
	validateOutreachUnsubscribeToken,
} from './outreach-unsubscribe-token';

const SECRET = 'test-secret';

describe('outreach unsubscribe token', () => {
	it('validates its own token', () => {
		const token = outreachUnsubscribeToken(SECRET, 'msg_1');
		expect(validateOutreachUnsubscribeToken(SECRET, 'msg_1', token)).toBe(true);
	});

	it("refuses another message's token, another secret's and junk", () => {
		const token = outreachUnsubscribeToken(SECRET, 'msg_1');
		expect(validateOutreachUnsubscribeToken(SECRET, 'msg_2', token)).toBe(
			false,
		);
		expect(validateOutreachUnsubscribeToken('other', 'msg_1', token)).toBe(
			false,
		);
		expect(validateOutreachUnsubscribeToken(SECRET, 'msg_1', 'abc')).toBe(
			false,
		);
		expect(
			validateOutreachUnsubscribeToken(SECRET, 'msg_1', 'z'.repeat(64)),
		).toBe(false);
		expect(validateOutreachUnsubscribeToken(SECRET, 'msg_1', '')).toBe(false);
	});

	it('builds an https link carrying the message id and token', () => {
		const url = new URL(
			outreachUnsubscribeUrl(SECRET, 'msg_1', 'https://example.org'),
		);
		expect(url.origin + url.pathname).toBe(
			'https://example.org/api/unsubscribe/outreach',
		);
		expect(url.searchParams.get('m')).toBe('msg_1');
		expect(
			validateOutreachUnsubscribeToken(
				SECRET,
				'msg_1',
				url.searchParams.get('token') ?? '',
			),
		).toBe(true);
	});
});
