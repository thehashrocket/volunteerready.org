import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	batchEntry,
	goodCopy,
	POSTAL,
	prospectSubmission,
} from '@/test/outreach-agent-fixtures';

/**
 * Route tests for the agent API. The repository is mocked; the service and
 * domain run for real, so each refusal here is the one the agent would get.
 */

const repo = vi.hoisted(() => ({
	findLiveProspectBy: vi.fn(),
	findSuppressionsFor: vi.fn(),
	createAgentProspect: vi.fn(),
	updateProspectResearch: vi.fn(),
	findBatchProspects: vi.fn(),
	createAgentBatch: vi.fn(),
	findInboundForClassification: vi.fn(),
	applyInboundClassification: vi.fn(),
	feedProspects: vi.fn(),
	feedBatches: vi.fn(),
	feedMessages: vi.fn(),
	feedSuppressions: vi.fn(),
	feedInbound: vi.fn(),
}));

vi.mock('@/server/repositories/outreachAgentRepo', () => repo);

import { POST as postBatch } from '@/app/api/outreach/batches/route';
import { POST as postClassify } from '@/app/api/outreach/inbound/[id]/classify/route';
import { POST as postProspects } from '@/app/api/outreach/prospects/route';
import { GET as getStatus } from '@/app/api/outreach/status/route';
import { ProspectMovedError } from '@/server/domain/outreach-agent';

const TOKEN = 'outreach-agent-token';

function req(
	path: string,
	init: { method?: string; body?: unknown; auth?: string | null } = {},
): Request {
	const auth = init.auth === undefined ? `Bearer ${TOKEN}` : init.auth;
	return new Request(`http://localhost${path}`, {
		method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
		headers: {
			'content-type': 'application/json',
			...(auth ? { authorization: auth } : {}),
		},
		body:
			init.body === undefined
				? undefined
				: typeof init.body === 'string'
					? init.body
					: JSON.stringify(init.body),
	});
}

const classifyCtx = (id: string) => ({ params: Promise.resolve({ id }) });

function batchRow(overrides: Record<string, unknown> = {}) {
	return {
		id: 'p1',
		track: 'ANIMAL_WELFARE',
		orgKey: 'ca:example-rescue',
		email: 'info@examplerescue.org',
		domain: 'examplerescue.org',
		status: 'NEW',
		messages: [],
		...overrides,
	};
}

beforeEach(() => {
	vi.clearAllMocks();
	process.env.OUTREACH_AGENT_TOKEN = TOKEN;
	process.env.OUTREACH_POSTAL_ADDRESS = POSTAL;
	delete process.env.OUTREACH_NEW_BATCH_TRACKS;
	repo.findLiveProspectBy.mockResolvedValue(null);
	repo.findSuppressionsFor.mockResolvedValue([]);
	repo.createAgentProspect.mockResolvedValue({ id: 'new-1' });
	repo.updateProspectResearch.mockResolvedValue(true);
	repo.findBatchProspects.mockResolvedValue([batchRow()]);
	repo.createAgentBatch.mockResolvedValue({ id: 'batch-1' });
	for (const f of [
		repo.feedProspects,
		repo.feedBatches,
		repo.feedMessages,
		repo.feedSuppressions,
		repo.feedInbound,
	]) {
		f.mockResolvedValue([]);
	}
});

afterEach(() => {
	delete process.env.OUTREACH_AGENT_TOKEN;
	delete process.env.OUTREACH_POSTAL_ADDRESS;
	delete process.env.OUTREACH_NEW_BATCH_TRACKS;
});

const anyRepoCalled = () =>
	Object.values(repo).some((f) => f.mock.calls.length > 0);

describe('auth, on every route', () => {
	const calls: [
		string,
		(auth: string | null, query?: string) => Promise<Response>,
	][] = [
		[
			'prospects',
			(auth, query = '') =>
				postProspects(
					req(`/api/outreach/prospects${query}`, {
						body: { prospects: [prospectSubmission()] },
						auth,
					}),
				),
		],
		[
			'batches',
			(auth, query = '') =>
				postBatch(
					req(`/api/outreach/batches${query}`, {
						body: {
							track: 'ANIMAL_WELFARE',
							entries: [batchEntry('p1', 'ANIMAL_WELFARE')],
						},
						auth,
					}),
				),
		],
		[
			'classify',
			(auth, query = '') =>
				postClassify(
					req(`/api/outreach/inbound/in-1/classify${query}`, {
						body: { classification: 'SPAM' },
						auth,
					}),
					classifyCtx('in-1'),
				),
		],
		[
			'status',
			(auth, query = '?since=2026-12-01T00:00:00Z') =>
				getStatus(req(`/api/outreach/status${query}`, { auth })),
		],
	];

	for (const [name, call] of calls) {
		it(`${name}: 503 when the token is not configured`, async () => {
			delete process.env.OUTREACH_AGENT_TOKEN;
			expect((await call(`Bearer ${TOKEN}`)).status).toBe(503);
			expect(anyRepoCalled()).toBe(false);
		});

		it(`${name}: 401 without the right bearer token`, async () => {
			expect((await call(null)).status).toBe(401);
			expect((await call('Bearer wrong')).status).toBe(401);
			expect((await call(TOKEN)).status).toBe(401);
			expect(anyRepoCalled()).toBe(false);
		});

		it(`${name}: never accepts the token in the query string`, async () => {
			const since = name === 'status' ? '&since=2026-12-01T00:00:00Z' : '';
			for (const key of ['token', 'access_token', 'Authorization']) {
				const query = `?${key}=${TOKEN}${since}`;
				const alone = await call(null, query);
				expect(alone.status, key).toBe(401);
				// Even beside a valid header: the URL already leaked it.
				const both = await call(`Bearer ${TOKEN}`, query);
				expect(both.status, key).toBe(401);
			}
			expect(anyRepoCalled()).toBe(false);
		});
	}

	it('answers no-store', async () => {
		const res = await getStatus(
			req('/api/outreach/status?since=2026-12-01T00:00:00Z'),
		);
		expect(res.status).toBe(200);
		expect(res.headers.get('cache-control')).toBe('no-store');
	});
});

describe('POST /api/outreach/prospects', () => {
	it('rejects a body that is not a valid request', async () => {
		for (const body of [
			'not json',
			{},
			{ prospects: [] },
			{ prospects: [prospectSubmission({ evidence: [] })] },
		]) {
			expect(
				(await postProspects(req('/api/outreach/prospects', { body }))).status,
			).toBe(400);
		}
		expect(anyRepoCalled()).toBe(false);
	});

	it('creates a new prospect as NEW, or NEEDS_CONTACT without an address', async () => {
		const res = await postProspects(
			req('/api/outreach/prospects', {
				body: {
					prospects: [
						prospectSubmission(),
						prospectSubmission({
							orgName: 'Other Rescue',
							email: undefined,
							website: undefined,
						}),
					],
				},
			}),
		);
		expect(res.status).toBe(200);
		const { results } = await res.json();
		expect(
			results.map((r: { outcome: string; status: string }) => [
				r.outcome,
				r.status,
			]),
		).toEqual([
			['created', 'NEW'],
			['created', 'NEEDS_CONTACT'],
		]);
		expect(repo.createAgentProspect.mock.calls[0][0]).toMatchObject({
			orgKey: 'ca:example-rescue',
			state: 'CA',
			research: {
				email: 'info@examplerescue.org',
				domain: 'examplerescue.org',
			},
		});
	});

	it('refreshes research on a match without touching status, and leaves a queued prospect alone', async () => {
		repo.findLiveProspectBy.mockResolvedValueOnce({
			id: 'p1',
			track: 'FOOD_BANK',
			status: 'NEW',
			orgKey: 'ca:example-rescue',
			email: null,
			domain: null,
		});
		let { results } = await (
			await postProspects(
				req('/api/outreach/prospects', {
					body: { prospects: [prospectSubmission()] },
				}),
			)
		).json();
		expect(results[0]).toMatchObject({
			id: 'p1',
			outcome: 'updated',
			matchedBy: 'orgKey',
			track: 'FOOD_BANK',
		});
		expect(repo.updateProspectResearch.mock.calls[0][1]).toBe('NEW');
		expect(repo.updateProspectResearch.mock.calls[0][2]).not.toHaveProperty(
			'status',
		);

		repo.findLiveProspectBy.mockResolvedValueOnce({
			id: 'p1',
			track: 'ANIMAL_WELFARE',
			status: 'QUEUED',
			orgKey: 'ca:example-rescue',
			email: null,
			domain: null,
		});
		({ results } = await (
			await postProspects(
				req('/api/outreach/prospects', {
					body: { prospects: [prospectSubmission()] },
				}),
			)
		).json());
		expect(results[0].outcome).toBe('locked');
		expect(repo.updateProspectResearch).toHaveBeenCalledTimes(1);
	});

	it('dedupes by domain, then address, across tracks', async () => {
		repo.findLiveProspectBy.mockImplementation(
			async (where: Record<string, unknown>) =>
				'domain' in where
					? {
							id: 'p9',
							track: 'YOUTH',
							status: 'NEW',
							orgKey: 'ca:other-name',
							email: null,
							domain: 'examplerescue.org',
						}
					: null,
		);
		const { results } = await (
			await postProspects(
				req('/api/outreach/prospects', {
					body: { prospects: [prospectSubmission()] },
				}),
			)
		).json();
		expect(results[0]).toMatchObject({
			id: 'p9',
			matchedBy: 'domain',
			outcome: 'updated',
		});
		expect(repo.createAgentProspect).not.toHaveBeenCalled();
	});

	it('refuses a suppressed prospect and writes nothing', async () => {
		repo.findSuppressionsFor.mockResolvedValue([
			{
				orgKey: null,
				email: 'info@examplerescue.org',
				domain: null,
				reason: 'OPT_OUT',
			},
		]);
		const { results } = await (
			await postProspects(
				req('/api/outreach/prospects', {
					body: { prospects: [prospectSubmission()] },
				}),
			)
		).json();
		expect(results[0]).toMatchObject({ outcome: 'suppressed', id: null });
		expect(repo.createAgentProspect).not.toHaveBeenCalled();
	});
});

describe('POST /api/outreach/batches', () => {
	const post = (body: unknown) =>
		postBatch(req('/api/outreach/batches', { body }));
	const aw = (entries = [batchEntry('p1', 'ANIMAL_WELFARE')]) => ({
		track: 'ANIMAL_WELFARE',
		entries,
	});

	async function refusals(body: unknown) {
		const res = await post(body);
		expect(res.status).toBe(422);
		expect(repo.createAgentBatch).not.toHaveBeenCalled();
		return (await res.json()).refusals as { code: string }[];
	}

	it('503 without the postal address the copy check needs', async () => {
		delete process.env.OUTREACH_POSTAL_ADDRESS;
		expect((await post(aw())).status).toBe(503);
	});

	it('400 on a malformed request, including a window or status it may not set', async () => {
		for (const body of [
			'nope',
			{ track: 'ANIMAL_WELFARE', entries: [] },
			{ track: 'X', entries: [batchEntry('p1', 'ANIMAL_WELFARE')] },
		]) {
			expect((await post(body)).status).toBe(400);
		}
	});

	it('creates a PENDING_APPROVAL batch of DRAFT messages and queues the prospects', async () => {
		const res = await post({
			...aw(),
			status: 'APPROVED',
			windowStart: '2026-12-10T17:00:00Z',
		});
		expect(res.status).toBe(201);
		expect(await res.json()).toEqual({
			batchId: 'batch-1',
			status: 'PENDING_APPROVAL',
			messageCount: 3,
		});
		const input = repo.createAgentBatch.mock.calls[0][0];
		expect(input.prospects).toEqual([{ id: 'p1', status: 'NEW' }]);
		expect(input.messages.map((m: { touch: string }) => m.touch)).toEqual([
			'T1',
			'FU1',
			'FU2',
		]);
		for (const m of input.messages) {
			expect(m.toEmail).toBe('info@examplerescue.org');
			expect(m.idempotencyKey).toBe(`outreach-message/${m.id}`);
			expect(m.payloadHash).toMatch(/^[0-9a-f]{64}$/);
		}
		expect(input).not.toHaveProperty('windowStart');
	});

	it('refuses a paused track (food bank by default)', async () => {
		repo.findBatchProspects.mockResolvedValue([
			batchRow({ track: 'FOOD_BANK' }),
		]);
		expect(
			await refusals({
				track: 'FOOD_BANK',
				entries: [batchEntry('p1', 'FOOD_BANK')],
			}),
		).toEqual([{ prospectId: null, code: 'TRACK_PAUSED', track: 'FOOD_BANK' }]);
		process.env.OUTREACH_NEW_BATCH_TRACKS = 'FOOD_BANK';
		expect(
			(
				await post({
					track: 'FOOD_BANK',
					entries: [batchEntry('p1', 'FOOD_BANK')],
				})
			).status,
		).toBe(201);
	});

	it('refuses an unknown prospect', async () => {
		repo.findBatchProspects.mockResolvedValue([]);
		expect(await refusals(aw())).toEqual([
			{ prospectId: 'p1', code: 'UNKNOWN_PROSPECT' },
		]);
	});

	it('refuses the same prospect twice in one batch', async () => {
		expect(
			await refusals(
				aw([
					batchEntry('p1', 'ANIMAL_WELFARE'),
					batchEntry('p1', 'ANIMAL_WELFARE'),
				]),
			),
		).toEqual([{ prospectId: 'p1', code: 'DUPLICATE_IN_BATCH' }]);
	});

	it('refuses a prospect on another track', async () => {
		repo.findBatchProspects.mockResolvedValue([batchRow({ track: 'YOUTH' })]);
		expect((await refusals(aw())).map((r) => r.code)).toEqual(['WRONG_TRACK']);
	});

	it('refuses a prospect with no address', async () => {
		repo.findBatchProspects.mockResolvedValue([batchRow({ email: null })]);
		expect((await refusals(aw())).map((r) => r.code)).toEqual(['NO_EMAIL']);
	});

	it('refuses an org that already had a first touch', async () => {
		repo.findBatchProspects.mockResolvedValue([
			batchRow({
				status: 'CONTACTED',
				messages: [
					{ id: 'm1', touch: 'T1', status: 'SENT', batch: { status: 'SENT' } },
				],
			}),
		]);
		expect((await refusals(aw())).map((r) => r.code)).toEqual([
			'PRIOR_FIRST_TOUCH',
		]);
	});

	it('refuses a prospect already queued in another batch', async () => {
		repo.findBatchProspects.mockResolvedValue([batchRow({ status: 'QUEUED' })]);
		expect(await refusals(aw())).toEqual([
			{ prospectId: 'p1', code: 'NOT_DRAFTABLE', status: 'QUEUED' },
		]);
	});

	it('refuses a suppressed prospect', async () => {
		repo.findSuppressionsFor.mockResolvedValue([
			{
				orgKey: 'ca:example-rescue',
				email: null,
				domain: null,
				reason: 'COMPLAINT',
			},
		]);
		expect(await refusals(aw())).toEqual([
			{ prospectId: 'p1', code: 'SUPPRESSED', reason: 'COMPLAINT' },
		]);
	});

	it('refuses the wrong touches for the track', async () => {
		expect(
			await refusals(
				aw([{ prospectId: 'p1', touches: [goodCopy('T1'), goodCopy('FU1')] }]),
			),
		).toEqual([
			{
				prospectId: 'p1',
				code: 'WRONG_TOUCHES',
				expected: ['T1', 'FU1', 'FU2'],
			},
		]);
	});

	it('refuses copy that fails the copy check', async () => {
		const entry = batchEntry('p1', 'ANIMAL_WELFARE');
		entry.touches[0] = goodCopy('T1', {
			html: '<p>No footer, no way out.</p>',
		});
		expect(await refusals(aw([entry]))).toEqual([
			{
				prospectId: 'p1',
				code: 'COPY',
				touch: 'T1',
				issue: { code: 'MISSING_POSTAL_FOOTER', part: 'html' },
			},
			{
				prospectId: 'p1',
				code: 'COPY',
				touch: 'T1',
				issue: { code: 'MISSING_OPT_OUT', part: 'html' },
			},
		]);
	});

	it('redrafts a prospect whose last batch was rejected, clearing the rejected drafts', async () => {
		repo.findBatchProspects.mockResolvedValue([
			batchRow({
				messages: [
					{
						id: 'old-t1',
						touch: 'T1',
						status: 'DRAFT',
						batch: { status: 'REJECTED' },
					},
				],
			}),
		]);
		expect((await post(aw())).status).toBe(201);
		expect(repo.createAgentBatch.mock.calls[0][0].replaceMessageIds).toEqual([
			'old-t1',
		]);
	});

	it('409 when a prospect moves while the batch is created', async () => {
		repo.createAgentBatch.mockRejectedValue(new ProspectMovedError('p1'));
		const res = await post(aw());
		expect(res.status).toBe(409);
		expect((await res.json()).prospectId).toBe('p1');
	});
});

describe('POST /api/outreach/inbound/:id/classify', () => {
	const classify = (id: string, body: unknown) =>
		postClassify(
			req(`/api/outreach/inbound/${id}/classify`, { body }),
			classifyCtx(id),
		);
	const inbound = (overrides: Record<string, unknown> = {}) => ({
		id: 'in-1',
		fromEmail: 'director@examplerescue.org',
		classification: null,
		prospect: {
			id: 'p1',
			orgKey: 'ca:example-rescue',
			email: 'info@examplerescue.org',
			status: 'CONTACTED',
			deletedAt: null,
		},
		...overrides,
	});

	beforeEach(() => {
		repo.findInboundForClassification.mockResolvedValue(inbound());
		repo.applyInboundClassification.mockResolvedValue({
			classified: true,
			skipped: 2,
			released: 0,
		});
	});

	it('400 on an unknown classification, 404 on an unknown message', async () => {
		expect(
			(await classify('in-1', { classification: 'INTERESTED' })).status,
		).toBe(400);
		repo.findInboundForClassification.mockResolvedValue(null);
		expect((await classify('in-1', { classification: 'SPAM' })).status).toBe(
			404,
		);
		expect((await classify('bad id!', { classification: 'SPAM' })).status).toBe(
			404,
		);
	});

	it('an opt-out suppresses the org and the sender, opts the prospect out, skips follow-ups', async () => {
		const res = await classify('in-1', { classification: 'OPT_OUT' });
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({
			changed: true,
			suppressed: true,
			followUpsSkipped: 2,
		});
		const input = repo.applyInboundClassification.mock.calls[0][0];
		expect(input.suppression).toMatchObject({
			reason: 'OPT_OUT',
			orgKey: 'ca:example-rescue',
			email: 'director@examplerescue.org',
		});
		expect(input.prospectStatus).toEqual({
			id: 'p1',
			from: 'CONTACTED',
			to: 'OPTED_OUT',
		});
		expect(input.skipFollowUps.statuses).toEqual([
			'DRAFT',
			'APPROVED',
			'SCHEDULED',
			'HELD',
		]);
	});

	it('an auto-reply releases only the follow-ups this message paused', async () => {
		repo.applyInboundClassification.mockResolvedValue({
			classified: true,
			skipped: 0,
			released: 1,
		});
		const body = await (
			await classify('in-1', { classification: 'AUTO_REPLY' })
		).json();
		expect(body).toMatchObject({ suppressed: false, followUpsReleased: 1 });
		const input = repo.applyInboundClassification.mock.calls[0][0];
		expect(input.suppression).toBeNull();
		expect(input.releaseFollowUps).toEqual({
			prospectId: 'p1',
			pauseReason: 'PAUSED_BY_REPLY:in-1',
		});
	});

	it('the same classification again is a no-op; a different one is refused', async () => {
		repo.findInboundForClassification.mockResolvedValue(
			inbound({ classification: 'OPT_OUT' }),
		);
		const same = await classify('in-1', { classification: 'OPT_OUT' });
		expect(same.status).toBe(200);
		expect((await same.json()).changed).toBe(false);
		const other = await classify('in-1', { classification: 'AUTO_REPLY' });
		expect(other.status).toBe(409);
		expect(repo.applyInboundClassification).not.toHaveBeenCalled();
	});

	it('an unmatched opt-out still suppresses the sender', async () => {
		repo.findInboundForClassification.mockResolvedValue(
			inbound({ prospect: null }),
		);
		await classify('in-1', { classification: 'OPT_OUT' });
		const input = repo.applyInboundClassification.mock.calls[0][0];
		expect(input.suppression).toMatchObject({
			prospectId: null,
			orgKey: null,
			email: 'director@examplerescue.org',
		});
		expect(input.prospectStatus).toBeNull();
		expect(input.skipFollowUps).toBeNull();
	});
});

describe('GET /api/outreach/status', () => {
	it('400 on a malformed query', async () => {
		for (const q of [
			'',
			'?since=x',
			'?since=2026-12-01T00:00:00Z&afterId=abc',
			'?since=2026-12-01T00:00:00Z&limit=9999',
		]) {
			expect((await getStatus(req(`/api/outreach/status${q}`))).status, q).toBe(
				400,
			);
		}
	});

	it('returns every list with a cursor for the truncated ones', async () => {
		const t = new Date('2026-12-09T10:00:00Z');
		repo.feedMessages.mockResolvedValue([
			{ id: 'm1', updatedAt: t },
			{ id: 'm2', updatedAt: t },
			{ id: 'm3', updatedAt: t },
		]);
		repo.feedInbound.mockResolvedValue([
			{ id: 'i1', updatedAt: t, text: null, html: '<p>Out of office</p>' },
		]);
		const body = await (
			await getStatus(
				req('/api/outreach/status?since=2026-12-09T00:00:00Z&limit=2'),
			)
		).json();
		expect(body.messages.map((m: { id: string }) => m.id)).toEqual([
			'm1',
			'm2',
		]);
		expect(body.nextCursors).toEqual({
			messages: { since: t.toISOString(), afterId: 'm2' },
		});
		expect(body.inbound[0].text.trim()).toBe('Out of office');
		expect(body.inbound[0]).not.toHaveProperty('html');
		expect(typeof body.serverTime).toBe('string');
	});

	it('pages one list with kind and afterId', async () => {
		await getStatus(
			req(
				'/api/outreach/status?since=2026-12-09T10:00:00Z&kind=messages&afterId=m2&limit=2',
			),
		);
		expect(repo.feedMessages).toHaveBeenCalledWith({
			since: new Date('2026-12-09T10:00:00Z'),
			afterId: 'm2',
			limit: 2,
		});
		expect(repo.feedBatches).not.toHaveBeenCalled();
	});
});
