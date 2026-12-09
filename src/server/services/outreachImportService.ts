import type { ImportPlan } from '@/server/domain/outreach-import';
import { writeAuditLog } from '@/server/repositories/auditRepo';
import {
	ensureImportBatch,
	ensureImportedSuppression,
	type UpsertOutcome,
	upsertImportedInbound,
	upsertImportedMessage,
	upsertImportedProspect,
} from '@/server/repositories/outreachImportRepo';

/**
 * Writes an import plan from `buildOutreachImportPlan` (#324).
 *
 * No enclosing transaction, on purpose, as with the roster importer: every
 * write is keyed, so a run that dies halfway is finished by running it again,
 * and a single transaction over a few thousand rows would hold its locks for
 * the whole run. Order matters only in that prospects go first, since
 * everything else points at them.
 *
 * The caller refuses a plan with errors; this function doesn't re-check.
 */

export type ImportTally = Record<UpsertOutcome, number>;

export type ImportResult = {
	prospects: ImportTally;
	messages: ImportTally;
	suppressions: ImportTally;
	inbound: ImportTally;
	conflicts: string[];
};

function emptyTally(): ImportTally {
	return { created: 0, updated: 0, existing: 0, conflict: 0 };
}

export async function applyOutreachImportPlan(
	plan: ImportPlan,
	options: {
		now?: Date;
		onProgress?: (done: number, total: number) => void;
	} = {},
): Promise<ImportResult> {
	const now = options.now ?? new Date();
	const result: ImportResult = {
		prospects: emptyTally(),
		messages: emptyTally(),
		suppressions: emptyTally(),
		inbound: emptyTally(),
		conflicts: [],
	};
	const total =
		plan.prospects.length +
		plan.messages.length +
		plan.suppressions.length +
		plan.inbound.length;
	let done = 0;
	const tick = () => {
		done += 1;
		if (done % 250 === 0 || done === total) options.onProgress?.(done, total);
	};

	const prospectIds = new Map<string, string>();
	for (const p of plan.prospects) {
		const { id, outcome } = await upsertImportedProspect(p);
		result.prospects[outcome] += 1;
		if (outcome === 'conflict') {
			result.conflicts.push(
				`Prospect "${p.orgName}" (${p.orgKey}) is already in the database under another lead id; left as it was.`,
			);
		} else if (id) {
			prospectIds.set(p.orgKey, id);
		}
		tick();
	}

	const batchIds = new Map<string, string>();
	for (const m of plan.messages) {
		const prospectId = prospectIds.get(m.orgKey);
		if (!prospectId) {
			result.messages.conflict += 1;
			result.conflicts.push(
				`${m.idempotencyKey}: its prospect was not imported.`,
			);
			tick();
			continue;
		}
		let batchId = batchIds.get(m.track);
		if (!batchId) {
			batchId = await ensureImportBatch(m.track);
			batchIds.set(m.track, batchId);
		}
		const outcome = await upsertImportedMessage(m, { prospectId, batchId });
		result.messages[outcome] += 1;
		if (outcome === 'conflict') {
			result.conflicts.push(
				`${m.idempotencyKey}: that prospect already has a ${m.touch} the import didn't write.`,
			);
		}
		tick();
	}

	for (const s of plan.suppressions) {
		const prospectId = s.orgKey ? (prospectIds.get(s.orgKey) ?? null) : null;
		result.suppressions[await ensureImportedSuppression(s, prospectId, now)] +=
			1;
		tick();
	}

	for (const i of plan.inbound) {
		const prospectId = i.orgKey ? (prospectIds.get(i.orgKey) ?? null) : null;
		result.inbound[await upsertImportedInbound(i, prospectId)] += 1;
		tick();
	}

	await writeAuditLog({
		action: 'OUTREACH_IMPORT',
		entityType: 'OutreachImport',
		metadata: {
			prospects: result.prospects,
			messages: result.messages,
			suppressions: result.suppressions,
			inbound: result.inbound,
			conflicts: result.conflicts.length,
		},
	});

	return result;
}
