import { describe, expect, it } from 'vitest';
import {
	buildShiftMessageHtml,
	SHIFT_MESSAGE_BODY_MAX,
	shiftMessageSchema,
} from './shift-message';

describe('shiftMessageSchema', () => {
	it('trims subject and body', () => {
		expect(
			shiftMessageSchema.parse({ shiftId: 's', subject: ' Hi ', body: ' x ' }),
		).toEqual({ shiftId: 's', subject: 'Hi', body: 'x' });
	});

	it('refuses a whitespace-only body', () => {
		expect(
			shiftMessageSchema.safeParse({ shiftId: 's', subject: 'Hi', body: '  ' })
				.success,
		).toBe(false);
	});

	it('refuses a body over the limit', () => {
		expect(
			shiftMessageSchema.safeParse({
				shiftId: 's',
				subject: 'Hi',
				body: 'x'.repeat(SHIFT_MESSAGE_BODY_MAX + 1),
			}).success,
		).toBe(false);
	});
});

describe('buildShiftMessageHtml', () => {
	const base = {
		orgName: 'Rescue & Co',
		shiftTitle: 'Leg <1>',
		shiftWhen: 'Sun, Dec 20, 8:00 AM PST',
	};

	it('SECURITY: escapes staff-typed text', () => {
		const html = buildShiftMessageHtml({
			...base,
			body: '<script>alert(1)</script>',
		});
		expect(html).not.toContain('<script>');
		expect(html).toContain('&lt;script&gt;');
		expect(html).toContain('Rescue &amp; Co');
		expect(html).toContain('Leg &lt;1&gt;');
	});

	it('keeps line breaks', () => {
		const html = buildShiftMessageHtml({ ...base, body: 'a\nb\r\nc' });
		expect(html).toContain('a<br>b<br>c');
	});
});
