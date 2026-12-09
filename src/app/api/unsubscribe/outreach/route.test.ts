import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { outreachUnsubscribeToken } from '@/server/lib/outreach-unsubscribe-token';

const mockFind = vi.fn();
const mockRecord = vi.fn();

vi.mock('@/server/repositories/outreachSenderRepo', () => ({
	findMessageForUnsubscribe: (...args: unknown[]) => mockFind(...args),
	recordOutreachUnsubscribe: (...args: unknown[]) => mockRecord(...args),
}));

import { GET, POST } from './route';

const SECRET = 'route-test-secret';

function req(method: string, params: Record<string, string>): Request {
	const url = new URL('http://localhost/api/unsubscribe/outreach');
	for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
	return new Request(url.toString(), { method });
}

const valid = () => ({
	m: 'msg_1',
	token: outreachUnsubscribeToken(SECRET, 'msg_1'),
});

describe('/api/unsubscribe/outreach', () => {
	beforeEach(() => {
		mockFind.mockReset();
		mockRecord.mockReset();
		vi.stubEnv('OUTREACH_UNSUBSCRIBE_SECRET', SECRET);
		mockFind.mockResolvedValue({
			toEmail: 'Director@Shelter.org',
			prospect: { id: 'p_1', orgKey: 'shelter|CA' },
		});
		mockRecord.mockResolvedValue({ created: true });
	});
	afterEach(() => vi.unstubAllEnvs());

	it('GET shows a confirmation form and writes nothing (prefetchers)', async () => {
		const res = await GET(req('GET', valid()));
		expect(res.status).toBe(200);
		const body = await res.text();
		expect(body).toContain('method="POST"');
		expect(mockFind).not.toHaveBeenCalled();
		expect(mockRecord).not.toHaveBeenCalled();
	});

	it('GET refuses a forged or missing token', async () => {
		expect(
			(await GET(req('GET', { m: 'msg_1', token: 'f'.repeat(64) }))).status,
		).toBe(400);
		expect((await GET(req('GET', { m: 'msg_1' }))).status).toBe(400);
	});

	it('POST unsubscribes the org with a normalized address', async () => {
		const res = await POST(req('POST', valid()));
		expect(res.status).toBe(200);
		expect(mockRecord).toHaveBeenCalledTimes(1);
		expect(mockRecord.mock.calls[0][0]).toMatchObject({
			messageId: 'msg_1',
			prospectId: 'p_1',
			email: 'director@shelter.org',
			orgKey: 'shelter|CA',
		});
	});

	it('POST refuses a token signed for another message', async () => {
		const res = await POST(
			req('POST', {
				m: 'msg_2',
				token: outreachUnsubscribeToken(SECRET, 'msg_1'),
			}),
		);
		expect(res.status).toBe(400);
		expect(mockRecord).not.toHaveBeenCalled();
	});

	it('POST with a valid link to a deleted message still succeeds', async () => {
		mockFind.mockResolvedValue(null);
		const res = await POST(req('POST', valid()));
		expect(res.status).toBe(200);
		expect(mockRecord).not.toHaveBeenCalled();
	});

	it('answers 503 when the secret is unset, on both methods', async () => {
		vi.stubEnv('OUTREACH_UNSUBSCRIBE_SECRET', '');
		expect((await GET(req('GET', valid()))).status).toBe(503);
		expect((await POST(req('POST', valid()))).status).toBe(503);
	});

	it('answers 500 when the write fails', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		mockRecord.mockRejectedValue(new Error('db down'));
		const res = await POST(req('POST', valid()));
		expect(res.status).toBe(500);
		expect(await res.text()).not.toContain('db down');
	});
});
