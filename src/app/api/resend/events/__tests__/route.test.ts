import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockFindMany = vi.fn();
const mockFindFirst = vi.fn();

vi.mock('@/server/repositories/prisma', () => ({
	prisma: {
		emailEvent: {
			findMany: (...args: unknown[]) => mockFindMany(...args),
			findFirst: (...args: unknown[]) => mockFindFirst(...args),
		},
	},
}));

import { GET } from '@/app/api/resend/events/route';

const TOKEN = 'outreach-feed-token';

function get(query: string, auth: string | null = `Bearer ${TOKEN}`): Request {
	return new Request(`http://localhost/api/resend/events?${query}`, {
		headers: auth ? { authorization: auth } : {},
	});
}

describe('outreach events feed', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		process.env.OUTREACH_EVENTS_TOKEN = TOKEN;
		mockFindMany.mockResolvedValue([]);
		mockFindFirst.mockResolvedValue(null);
	});

	afterEach(() => {
		delete process.env.OUTREACH_EVENTS_TOKEN;
	});

	it('returns 503 when the token is not configured', async () => {
		delete process.env.OUTREACH_EVENTS_TOKEN;
		const res = await GET(get('since=2026-12-01T00:00:00Z'));
		expect(res.status).toBe(503);
		expect(mockFindMany).not.toHaveBeenCalled();
	});

	it('returns 401 without the right bearer token', async () => {
		expect((await GET(get('since=2026-12-01T00:00:00Z', null))).status).toBe(
			401,
		);
		expect(
			(await GET(get('since=2026-12-01T00:00:00Z', 'Bearer wrong'))).status,
		).toBe(401);
		expect(mockFindMany).not.toHaveBeenCalled();
	});

	it('rejects malformed queries rather than guessing', async () => {
		for (const q of [
			'',
			'since=not-a-date',
			'since=2026-12-01T00:00:00Z&types=SENT',
			'since=2026-12-01T00:00:00Z&types=',
			'since=2026-12-01T00:00:00Z&limit=0',
			'since=2026-12-01T00:00:00Z&limit=501',
			'since=2026-12-01T00:00:00Z&afterId=bad id',
		]) {
			expect((await GET(get(q))).status, q).toBe(400);
		}
	});

	it('queries webhook-only types after the cursor, oldest first', async () => {
		const res = await GET(
			get(
				'since=2026-12-07T20:00:00Z&afterId=abc123&types=complained,bounced&limit=2',
			),
		);
		expect(res.status).toBe(200);
		expect(res.headers.get('cache-control')).toBe('no-store');

		const args = mockFindMany.mock.calls[0][0];
		expect(args.where.eventType).toEqual({ in: ['COMPLAINED', 'BOUNCED'] });
		expect(args.where.OR).toEqual([
			{ createdAt: { gt: new Date('2026-12-07T20:00:00Z') } },
			{ createdAt: new Date('2026-12-07T20:00:00Z'), id: { gt: 'abc123' } },
		]);
		expect(args.orderBy).toEqual([{ createdAt: 'asc' }, { id: 'asc' }]);
		expect(args.take).toBe(2);
	});

	it('returns a next cursor only when the page is full, plus liveness', async () => {
		const t1 = new Date('2026-12-07T20:31:00Z');
		const t2 = new Date('2026-12-07T20:32:00Z');
		mockFindMany.mockResolvedValueOnce([
			{
				id: 'a1',
				resendId: 'r1',
				to: 'x@y.org',
				eventType: 'DELIVERED',
				createdAt: t1,
			},
			{
				id: 'a2',
				resendId: 'r2',
				to: 'z@y.org',
				eventType: 'COMPLAINED',
				createdAt: t2,
			},
		]);
		mockFindFirst.mockResolvedValueOnce({ createdAt: t2 });

		const body = await (
			await GET(get('since=2026-12-07T00:00:00Z&limit=2'))
		).json();

		expect(body.events).toHaveLength(2);
		expect(body.events[1]).toEqual({
			id: 'a2',
			resendId: 'r2',
			to: 'z@y.org',
			eventType: 'COMPLAINED',
			createdAt: t2.toISOString(),
		});
		expect(body.nextCursor).toEqual({ since: t2.toISOString(), afterId: 'a2' });
		expect(body.latestEventAt).toBe(t2.toISOString());
	});

	it('returns no cursor on a short page', async () => {
		const body = await (await GET(get('since=2026-12-07T00:00:00Z'))).json();
		expect(body).toEqual({ events: [], nextCursor: null, latestEventAt: null });
	});
});
