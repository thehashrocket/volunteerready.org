import { describe, expect, it } from 'vitest';
import {
	bearerTokenMatches,
	parseResendPayload,
	verifySvixSignature,
} from './resend-webhook';

// Published Svix test vector (docs.svix.com, "Verifying payloads manually").
// Pinning it proves the scheme matches Svix's, not just our own signer.
const VECTOR = {
	secret: 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw',
	id: 'msg_p5jXN8AQM9LWM0D4loKWxJek',
	timestamp: '1614265330',
	body: '{"test": 2432232314}',
	signature: 'v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=',
};

function check(overrides: Partial<typeof VECTOR> & { now?: number } = {}) {
	const v = { ...VECTOR, ...overrides };
	return verifySvixSignature({
		secret: v.secret,
		headers: { id: v.id, timestamp: v.timestamp, signature: v.signature },
		rawBody: Buffer.from(v.body),
		nowSeconds: overrides.now ?? Number(VECTOR.timestamp),
	});
}

describe('verifySvixSignature', () => {
	it('accepts the published Svix test vector', () => {
		expect(check()).toEqual({ ok: true });
	});

	it('fails closed without a secret', () => {
		expect(check({ secret: '' })).toEqual({
			ok: false,
			reason: 'missing_secret',
		});
	});

	it('rejects a changed body, id or timestamp', () => {
		expect(check({ body: '{"test": 2432232315}' }).ok).toBe(false);
		expect(check({ id: 'msg_other' }).ok).toBe(false);
		expect(check({ timestamp: '1614265331', now: 1614265331 }).ok).toBe(false);
	});

	it('enforces the five-minute freshness window both ways', () => {
		const ts = Number(VECTOR.timestamp);
		expect(check({ now: ts + 300 }).ok).toBe(true);
		expect(check({ now: ts + 301 })).toEqual({
			ok: false,
			reason: 'stale_timestamp',
		});
		expect(check({ now: ts - 301 })).toEqual({
			ok: false,
			reason: 'stale_timestamp',
		});
	});

	it('rejects non-numeric timestamps and missing headers', () => {
		expect(check({ timestamp: '1614265330.5' })).toEqual({
			ok: false,
			reason: 'bad_timestamp',
		});
		expect(check({ signature: '' })).toEqual({
			ok: false,
			reason: 'missing_headers',
		});
	});

	it('ignores non-v1 entries and accepts a matching v1 among several', () => {
		expect(check({ signature: `v2,abc ${VECTOR.signature}` }).ok).toBe(true);
		expect(
			check({ signature: 'v2,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=' })
				.ok,
		).toBe(false);
	});
});

describe('parseResendPayload', () => {
	it('returns null for non-JSON or a missing type', () => {
		expect(parseResendPayload(Buffer.from('nope'))).toBeNull();
		expect(parseResendPayload(Buffer.from('{"data":{}}'))).toBeNull();
	});

	it('defaults a missing data object to empty', () => {
		expect(parseResendPayload(Buffer.from('{"type":"email.sent"}'))).toEqual({
			type: 'email.sent',
			data: {},
		});
	});
});

describe('bearerTokenMatches', () => {
	it('matches only the exact bearer token', () => {
		expect(bearerTokenMatches('Bearer s3cret', 's3cret')).toBe(true);
		expect(bearerTokenMatches('Bearer s3cre', 's3cret')).toBe(false);
		expect(bearerTokenMatches('s3cret', 's3cret')).toBe(false);
		expect(bearerTokenMatches(null, 's3cret')).toBe(false);
	});

	it('never matches when no token is configured', () => {
		expect(bearerTokenMatches('Bearer ', undefined)).toBe(false);
		expect(bearerTokenMatches('Bearer anything', '')).toBe(false);
	});
});
