/**
 * Integration tests for the outreach schema's database-enforced rules (#323).
 *
 * Uses real Postgres. Run with: pnpm test:integration
 *
 * Two of the rules live in hand-written SQL Prisma can't see — the partial
 * unique index on a live prospect's org key and the suppression CHECK — so no
 * unit test or generated type can prove they exist. These assertions are the
 * only thing that notices if a future migration drops them.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { outreachOrgKey } from '@/server/domain/outreach';
import { isUniqueViolationOn } from '@/server/lib/prisma-errors';
import { prisma } from '@/server/repositories/prisma';

const PREFIX = '__outreach_schema_integration__';

afterEach(async () => {
	// Children first: messages restrict deletes of their prospect and batch.
	await prisma.outreachMessage.deleteMany({
		where: { idempotencyKey: { startsWith: PREFIX } },
	});
	await prisma.outreachSuppression.deleteMany({ where: { source: PREFIX } });
	await prisma.outreachBatch.deleteMany({ where: { reviewNote: PREFIX } });
	await prisma.outreachProspect.deleteMany({ where: { notes: PREFIX } });
});

function prospect(name: string, extra: { deletedAt?: Date } = {}) {
	return prisma.outreachProspect.create({
		data: {
			track: 'ANIMAL_WELFARE',
			orgName: name,
			orgKey: outreachOrgKey(`${PREFIX} ${name}`, 'CA'),
			state: 'CA',
			notes: PREFIX,
			...extra,
		},
	});
}

async function caught(promise: Promise<unknown>): Promise<unknown> {
	try {
		await promise;
	} catch (err) {
		return err;
	}
	throw new Error('expected the write to be refused');
}

describe('OutreachProspect org key', () => {
	it('allows one live prospect per org key, across tracks', async () => {
		await prospect('Cat Town');
		const err = await caught(
			prisma.outreachProspect.create({
				data: {
					track: 'YOUTH',
					orgName: 'CAT TOWN, Inc.',
					orgKey: outreachOrgKey(`${PREFIX} CAT TOWN, Inc.`, 'CA'),
					state: 'CA',
					notes: PREFIX,
				},
			}),
		);
		expect(isUniqueViolationOn(err, 'OutreachProspect_orgKey_live_key')).toBe(
			true,
		);
	});

	it('lets a soft-deleted prospect be re-added', async () => {
		await prospect('Second Chance', { deletedAt: new Date() });
		await expect(prospect('Second Chance')).resolves.toBeTruthy();
	});
});

describe('OutreachMessage', () => {
	async function batchAndProspect() {
		const [batch, p] = await Promise.all([
			prisma.outreachBatch.create({
				data: { track: 'ANIMAL_WELFARE', reviewNote: PREFIX },
			}),
			prospect('Paws'),
		]);
		return { batchId: batch.id, prospectId: p.id };
	}

	function message(
		ids: { batchId: string; prospectId: string },
		touch: 'T1' | 'FU1',
		key: string,
	) {
		return prisma.outreachMessage.create({
			data: {
				...ids,
				touch,
				toEmail: 'info@example.org',
				subject: 's',
				text: 't',
				html: '<p>t</p>',
				payloadHash: 'h',
				idempotencyKey: `${PREFIX}${key}`,
			},
		});
	}

	it('refuses a second first touch to the same prospect', async () => {
		const ids = await batchAndProspect();
		await message(ids, 'T1', 'a');
		const err = await caught(message(ids, 'T1', 'b'));
		expect(
			isUniqueViolationOn(err, 'OutreachMessage_prospectId_touch_key'),
		).toBe(true);
	});

	it('refuses a reused idempotency key', async () => {
		const ids = await batchAndProspect();
		await message(ids, 'T1', 'same');
		const err = await caught(message(ids, 'FU1', 'same'));
		expect(isUniqueViolationOn(err, 'OutreachMessage_idempotencyKey_key')).toBe(
			true,
		);
	});
});

describe('OutreachSuppression target', () => {
	it('refuses a suppression that names nothing', async () => {
		const err = await caught(
			prisma.outreachSuppression.create({
				data: { reason: 'MANUAL', source: PREFIX },
			}),
		);
		expect(String(err)).toMatch(/OutreachSuppression_target_check/);
	});

	it('accepts one that names an address', async () => {
		await expect(
			prisma.outreachSuppression.create({
				data: { reason: 'OPT_OUT', source: PREFIX, email: 'x@example.org' },
			}),
		).resolves.toBeTruthy();
	});
});
