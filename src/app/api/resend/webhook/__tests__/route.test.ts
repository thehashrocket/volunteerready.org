import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mock Prisma
// ---------------------------------------------------------------------------

const mockCreate = vi.fn();
const mockFindFirst = vi.fn();
const mockUpsert = vi.fn();
const mockFindUnique = vi.fn();
const mockUpdate = vi.fn();

vi.mock('@/server/repositories/prisma', () => ({
	prisma: {
		emailEvent: {
			create: (...args: unknown[]) => mockCreate(...args),
			findFirst: (...args: unknown[]) => mockFindFirst(...args),
		},
		emailBounceStatus: {
			upsert: (...args: unknown[]) => mockUpsert(...args),
			findUnique: (...args: unknown[]) => mockFindUnique(...args),
			update: (...args: unknown[]) => mockUpdate(...args),
		},
	},
}));

import { POST } from '@/app/api/resend/webhook/route';

// ---------------------------------------------------------------------------
// Real Svix signing — the format Resend actually sends. The previous suite
// signed with a body-only hex HMAC, which no real delivery ever carries, and
// ran most cases with verification switched off by an unset secret.
// ---------------------------------------------------------------------------

const SECRET_KEY = Buffer.from('volunteerready-test-signing-key!');
const SECRET = `whsec_${SECRET_KEY.toString('base64')}`;

function svixHeaders(
	raw: Buffer,
	opts: { id?: string; timestamp?: number; key?: Buffer } = {},
): Record<string, string> {
	const id = opts.id ?? `msg_${crypto.randomUUID()}`;
	const ts = String(opts.timestamp ?? Math.floor(Date.now() / 1000));
	const sig = crypto
		.createHmac('sha256', opts.key ?? SECRET_KEY)
		.update(Buffer.concat([Buffer.from(`${id}.${ts}.`), raw]))
		.digest('base64');
	return {
		'svix-id': id,
		'svix-timestamp': ts,
		'svix-signature': `v1,${sig}`,
	};
}

function postRaw(raw: Buffer, headers: Record<string, string>): Request {
	return new Request('http://localhost/api/resend/webhook', {
		method: 'POST',
		body: new Uint8Array(raw),
		headers,
	});
}

function signedRequest(body: unknown): Request {
	const raw = Buffer.from(JSON.stringify(body));
	return postRaw(raw, svixHeaders(raw));
}

describe('Resend webhook handler', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockCreate.mockResolvedValue({});
		mockFindFirst.mockResolvedValue(null);
		mockUpsert.mockResolvedValue({});
		mockFindUnique.mockResolvedValue(null);
		mockUpdate.mockResolvedValue({});
		process.env.RESEND_WEBHOOK_SECRET = SECRET;
	});

	afterEach(() => {
		delete process.env.RESEND_WEBHOOK_SECRET;
	});

	// -- Verification: fails closed --------------------------------------------

	it('refuses everything with 503 when the secret is unset', async () => {
		delete process.env.RESEND_WEBHOOK_SECRET;
		const consoleError = vi
			.spyOn(console, 'error')
			.mockImplementation(() => {});

		const res = await POST(
			signedRequest({
				type: 'email.complained',
				data: { email_id: 'msg-x', to: ['victim@test.com'] },
			}),
		);

		expect(res.status).toBe(503);
		expect(mockCreate).not.toHaveBeenCalled();
		expect(mockUpsert).not.toHaveBeenCalled();
		consoleError.mockRestore();
	});

	it('rejects an unsigned complaint and suppresses nobody', async () => {
		const raw = Buffer.from(
			JSON.stringify({
				type: 'email.complained',
				data: { email_id: 'msg-forged', to: ['victim@test.com'] },
			}),
		);

		const res = await POST(postRaw(raw, {}));

		expect(res.status).toBe(400);
		expect(mockUpsert).not.toHaveBeenCalled();
	});

	it('rejects a signature made with a different key', async () => {
		const raw = Buffer.from(JSON.stringify({ type: 'email.delivered' }));
		const res = await POST(
			postRaw(raw, svixHeaders(raw, { key: Buffer.from('wrong-key') })),
		);
		expect(res.status).toBe(400);
	});

	it('rejects a stale timestamp (replay)', async () => {
		const raw = Buffer.from(JSON.stringify({ type: 'email.delivered' }));
		const old = Math.floor(Date.now() / 1000) - 10 * 60;
		const res = await POST(postRaw(raw, svixHeaders(raw, { timestamp: old })));
		expect(res.status).toBe(400);
	});

	it('rejects a body whose bytes changed after signing', async () => {
		const raw = Buffer.from(JSON.stringify({ type: 'email.delivered' }));
		const tampered = Buffer.from(JSON.stringify({ type: 'email.bounced' }));
		const res = await POST(postRaw(tampered, svixHeaders(raw)));
		expect(res.status).toBe(400);
		expect(await res.json()).toEqual({ error: 'Invalid request' });
	});

	it('verifies a body containing invalid UTF-8 without corrupting it', async () => {
		// 0xFF/0xFE are not legal UTF-8. A route that round-trips the body
		// through a string would change these bytes and reject every real
		// delivery as forged; signed over the true bytes, this passes only if
		// the raw buffer reaches the HMAC untouched.
		const raw = Buffer.concat([
			Buffer.from('{"type":"email.delivered","data":{"subject":"'),
			Buffer.from([0xff, 0xfe]),
			Buffer.from('","email_id":"msg-utf8","to":["a@b.com"]}}'),
		]);
		const res = await POST(postRaw(raw, svixHeaders(raw)));
		expect(res.status).toBe(200);
	});

	it('accepts a rotation header where only the second signature matches', async () => {
		const raw = Buffer.from(
			JSON.stringify({
				type: 'email.delivered',
				data: { email_id: 'msg-rot', to: ['a@b.com'] },
			}),
		);
		const headers = svixHeaders(raw);
		headers['svix-signature'] = `v1,AAAA ${headers['svix-signature']}`;
		const res = await POST(postRaw(raw, headers));
		expect(res.status).toBe(200);
	});

	it('returns 400 for a signed body that is not JSON', async () => {
		const raw = Buffer.from('not json{{{');
		const res = await POST(postRaw(raw, svixHeaders(raw)));
		expect(res.status).toBe(400);
	});

	// -- Recording ---------------------------------------------------------------

	it('logs DELIVERED event and returns 200', async () => {
		const res = await POST(
			signedRequest({
				type: 'email.delivered',
				data: { email_id: 'msg-1', to: ['User@Example.com'], subject: 'Hello' },
			}),
		);

		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ received: true });
		expect(mockCreate).toHaveBeenCalledWith({
			data: expect.objectContaining({
				resendId: 'msg-1',
				to: 'user@example.com',
				subject: 'Hello',
				eventType: 'DELIVERED',
			}),
		});
	});

	it('skips unknown event types with 200', async () => {
		const res = await POST(
			signedRequest({
				type: 'email.opened',
				data: { email_id: 'msg-2', to: ['a@b.com'] },
			}),
		);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ received: true, skipped: true });
		expect(mockCreate).not.toHaveBeenCalled();
	});

	it('does not record a retried event twice', async () => {
		mockFindFirst.mockResolvedValueOnce({ id: 'existing' });
		const res = await POST(
			signedRequest({
				type: 'email.bounced',
				data: { email_id: 'msg-dup', to: ['a@b.com'] },
			}),
		);
		expect(res.status).toBe(200);
		expect(mockCreate).not.toHaveBeenCalled();
		expect(mockUpsert).not.toHaveBeenCalled();
	});

	it('counts a bounce without suppressing below the cap', async () => {
		mockFindUnique.mockResolvedValueOnce({
			bounceCount: 1,
			suppressedAt: null,
		});

		await POST(
			signedRequest({
				type: 'email.bounced',
				data: { email_id: 'msg-3', to: ['Bounce@Test.com'], subject: 'Test' },
			}),
		);

		expect(mockUpsert).toHaveBeenCalledWith(
			expect.objectContaining({
				where: { email: 'bounce@test.com' },
				create: expect.objectContaining({ bounceCount: 1, suppressedAt: null }),
				update: expect.objectContaining({ bounceCount: { increment: 1 } }),
			}),
		);
		expect(mockUpdate).not.toHaveBeenCalled();
	});

	it('suppresses an address when bounces reach the cap', async () => {
		mockFindUnique.mockResolvedValueOnce({
			bounceCount: 3,
			suppressedAt: null,
		});

		await POST(
			signedRequest({
				type: 'email.bounced',
				data: { email_id: 'msg-4', to: ['bad@test.com'] },
			}),
		);

		expect(mockUpdate).toHaveBeenCalledWith({
			where: { email: 'bad@test.com' },
			data: { suppressedAt: expect.any(Date) },
		});
	});

	it('does not re-suppress an already-suppressed address', async () => {
		mockFindUnique.mockResolvedValueOnce({
			bounceCount: 5,
			suppressedAt: new Date('2026-01-01'),
		});
		await POST(
			signedRequest({
				type: 'email.bounced',
				data: { email_id: 'msg-5', to: ['already@test.com'] },
			}),
		);
		expect(mockUpdate).not.toHaveBeenCalled();
	});

	it('suppresses immediately on the first complaint', async () => {
		mockFindUnique.mockResolvedValueOnce(null);

		await POST(
			signedRequest({
				type: 'email.complained',
				data: { email_id: 'msg-6', to: ['Spam@Test.com'] },
			}),
		);

		expect(mockCreate).toHaveBeenCalledWith({
			data: expect.objectContaining({ eventType: 'COMPLAINED' }),
		});
		expect(mockUpsert).toHaveBeenCalledWith({
			where: { email: 'spam@test.com' },
			create: expect.objectContaining({
				bounceCount: 3,
				suppressedAt: expect.any(Date),
			}),
			update: expect.objectContaining({
				bounceCount: 3,
				suppressedAt: expect.any(Date),
			}),
		});
	});

	it('keeps a higher bounce count and the original suppression date on complaint', async () => {
		const original = new Date('2026-01-01');
		mockFindUnique.mockResolvedValueOnce({
			bounceCount: 7,
			suppressedAt: original,
		});

		await POST(
			signedRequest({
				type: 'email.complained',
				data: { email_id: 'msg-7', to: ['x@test.com'] },
			}),
		);

		expect(mockUpsert).toHaveBeenCalledWith(
			expect.objectContaining({
				update: expect.objectContaining({
					bounceCount: 7,
					suppressedAt: original,
				}),
			}),
		);
	});

	it('returns 500 on DB error so Resend retries', async () => {
		const consoleError = vi
			.spyOn(console, 'error')
			.mockImplementation(() => {});
		mockCreate.mockRejectedValueOnce(new Error('DB connection failed'));

		const res = await POST(
			signedRequest({
				type: 'email.sent',
				data: { email_id: 'msg-8', to: ['user@test.com'] },
			}),
		);

		expect(res.status).toBe(500);
		consoleError.mockRestore();
	});
});
