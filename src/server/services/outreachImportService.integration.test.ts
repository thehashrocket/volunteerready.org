/**
 * Integration tests for the Hermes outreach import writer (#324).
 *
 * Uses real Postgres. Run with: pnpm test:integration
 *
 * The importer will be re-run until cutover, because Hermes keeps sending until
 * then, so "a second run of the same files writes nothing new" is a property
 * the operator leans on. Only a real database proves it.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { buildOutreachImportPlan } from '@/server/domain/outreach-import';
import { prisma } from '@/server/repositories/prisma';
import { applyOutreachImportPlan } from '@/server/services/outreachImportService';
import { importInput, trackerRow } from '@/test/outreach-import-fixtures';

const ORG = '__outreach_import_integration__';
const LEAD = 'ZZ-INTEGRATION-1';

afterEach(async () => {
	await prisma.outreachInboundMessage.deleteMany({
		where: { resendReceivingId: { startsWith: ORG } },
	});
	await prisma.outreachMessage.deleteMany({
		where: { idempotencyKey: { startsWith: `import/${LEAD}` } },
	});
	await prisma.outreachSuppression.deleteMany({
		where: { email: { startsWith: 'integration-' } },
	});
	await prisma.outreachProspect.deleteMany({
		where: { orgName: { startsWith: ORG } },
	});
	await prisma.outreachBatch.deleteMany({
		where: { source: 'IMPORT', messages: { none: {} } },
	});
	await prisma.auditLog.deleteMany({ where: { action: 'OUTREACH_IMPORT' } });
});

function plan() {
	return buildOutreachImportPlan(
		importInput({
			trackers: {
				ANIMAL_WELFARE: [
					trackerRow({
						lead_id: LEAD,
						Organization: `${ORG} Rescue`,
						Email: 'integration-rescue@example.org',
						send_status: 'opted_out',
					}),
				],
			},
			replies: [
				{
					receivingIds: [`${ORG}-recv-1`, `${ORG}-recv-2`],
					rfcMessageId: `<${ORG}@mail.example>`,
					receivedAt: ['2026-11-13T21:08:15.865Z'],
					classification: 'human',
					organization: null,
					sender: 'integration-rescue@example.org',
					forwardStatus: 'verified',
					forwardProviderId: 'fwd',
					forwardSubject: 'Fwd: hi',
				},
			],
		}),
	);
}

describe('applyOutreachImportPlan', () => {
	it('writes the plan once and nothing new on a second run', async () => {
		const first = await applyOutreachImportPlan(plan());
		expect(first.prospects.created).toBe(1);
		expect(first.messages.created).toBe(3);
		expect(first.suppressions.created).toBe(1);
		expect(first.inbound.created).toBe(1);
		expect(first.conflicts).toEqual([]);

		const second = await applyOutreachImportPlan(plan());
		expect(second.prospects).toMatchObject({ created: 0, updated: 1 });
		expect(second.messages).toMatchObject({ created: 0, existing: 3 });
		expect(second.suppressions).toMatchObject({ created: 0, existing: 1 });
		expect(second.inbound).toMatchObject({ created: 0, existing: 1 });

		const messages = await prisma.outreachMessage.findMany({
			where: { idempotencyKey: { startsWith: `import/${LEAD}` } },
			include: { batch: true },
		});
		expect(messages).toHaveLength(3);
		expect(messages.every((m) => m.status === 'SENT')).toBe(true);
		expect(
			messages.every(
				(m) => m.batch.source === 'IMPORT' && m.batch.status === 'SENT',
			),
		).toBe(true);
		const inbound = await prisma.outreachInboundMessage.findFirstOrThrow({
			where: { resendReceivingId: `${ORG}-recv-1` },
		});
		expect(inbound.prospectId).toBe(messages[0].prospectId);
		expect(inbound.classification).toBe('HUMAN_REPLY');
	});

	it('finds a reply already stored under its alias receiving id', async () => {
		await applyOutreachImportPlan(plan());
		await prisma.outreachInboundMessage.updateMany({
			where: { resendReceivingId: `${ORG}-recv-1` },
			data: { resendReceivingId: `${ORG}-recv-2`, rfcMessageId: null },
		});
		const again = await applyOutreachImportPlan(plan());
		expect(again.inbound).toMatchObject({ created: 0, existing: 1 });
	});

	it('leaves a live prospect under another lead id alone and reports it', async () => {
		const p = plan();
		await prisma.outreachProspect.create({
			data: {
				track: 'ANIMAL_WELFARE',
				orgName: `${ORG} Rescue (other)`,
				orgKey: p.prospects[0].orgKey,
				state: 'CA',
				externalLeadId: 'ZZ-SOMEONE-ELSE',
			},
		});
		const result = await applyOutreachImportPlan(p);
		expect(result.prospects.conflict).toBe(1);
		expect(result.messages.created).toBe(0);
		expect(result.conflicts.length).toBeGreaterThan(0);
	});
});
