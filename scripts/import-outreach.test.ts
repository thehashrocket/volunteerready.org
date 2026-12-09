import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	buildOutreachImportPlan,
	countImportPlan,
	OutreachImportFormatError,
} from '@/server/domain/outreach-import';
import {
	csvText,
	REAL_DNC_HEADER,
	REAL_PROSPECT_HEADER,
	REAL_TRACKER_HEADER,
	trackerRow,
} from '@/test/outreach-import-fixtures';
import {
	formatReport,
	loadImportInput,
	outreachSchemaProblem,
	parseArgs,
} from './import-outreach';
import { ArgError } from './import-roster';

describe('parseArgs', () => {
	it('accepts a dry run or a write', () => {
		expect(parseArgs(['--dir', '/x', '--dry-run'])).toEqual({
			dir: '/x',
			dryRun: true,
		});
		expect(parseArgs(['--dir=/x', '--yes'])).toEqual({
			dir: '/x',
			dryRun: false,
		});
	});

	it.each([
		[['--dry-run'], /--dir is required/],
		[['--dir', '/x'], /--dry-run to rehearse, or --yes/],
		[['--dir', '/x', '--dry-run', '--yes'], /mutually exclusive/],
		[['--dir', '/x', '--dry-run=false', '--yes'], /switch and takes no value/],
		[['--dir', '/x', '--dry-run', 'false'], /switch and takes no value/],
		[['--dir', '/x', '--dir', '/y', '--dry-run'], /more than once/],
		[['--dir', '/x', '--dryrun'], /Unknown flag: --dryrun/],
		[['/x', '--dry-run'], /Unexpected argument/],
	])('refuses %j', (argv, message) => {
		expect(() => parseArgs(argv)).toThrow(ArgError);
		expect(() => parseArgs(argv)).toThrow(message);
	});
});

/** An in-memory copy of Hermes's folder, with the real header lines. */
function folder(
	overrides: Record<string, string> = {},
): Record<string, string> {
	const files: Record<string, string> = {
		'do_not_contact.csv': REAL_DNC_HEADER,
		'reply_handling_policy.json': JSON.stringify({
			complaint_reconciliation: { reconciled_complaints: [] },
		}),
		[join('archive', 'reply_handling_actions.json')]: JSON.stringify({
			replies: [],
		}),
	};
	for (const stem of ['animal_welfare', 'food_bank', 'youth_serving']) {
		files[`${stem}_new_prospects.csv`] = REAL_PROSPECT_HEADER;
		files[`${stem}_outreach_tracker.csv`] = REAL_TRACKER_HEADER;
	}
	return { ...files, ...overrides };
}

function reader(files: Record<string, string>) {
	return (path: string) => {
		const name = path.replace(/^\/hermes\//, '');
		const text = files[name];
		if (text === undefined) throw new Error(`ENOENT: ${name}`);
		return text;
	};
}

describe('loadImportInput', () => {
	it('round-trips the real headers into a plan', () => {
		const files = folder({
			'youth_serving_outreach_tracker.csv': csvText(REAL_TRACKER_HEADER, [
				trackerRow({
					lead_id: 'YS-001',
					body_text: 'Line one, with a comma\n"quoted"',
				}),
			]),
		});
		const plan = buildOutreachImportPlan(
			loadImportInput('/hermes', reader(files)),
		);
		expect(plan.problems).toEqual([]);
		expect(plan.prospects.map((p) => [p.track, p.externalLeadId])).toEqual([
			['YOUTH', 'YS-001'],
		]);
		expect(plan.messages[0].text).toBe('Line one, with a comma\n"quoted"');
	});

	it('refuses a tracker whose columns were renamed', () => {
		const files = folder({
			'food_bank_outreach_tracker.csv': REAL_TRACKER_HEADER.replace(
				'sent_at,',
				'sent,',
			),
		});
		expect(() => loadImportInput('/hermes', reader(files))).toThrow(
			OutreachImportFormatError,
		);
	});

	it('fails on a missing file rather than importing nothing from it', () => {
		const files = folder();
		delete files['do_not_contact.csv'];
		expect(() => loadImportInput('/hermes', reader(files))).toThrow(/ENOENT/);
	});
});

describe('formatReport', () => {
	it('prints totals per track, the breakdowns and the pending follow-ups', () => {
		const plan = buildOutreachImportPlan(
			loadImportInput(
				'/hermes',
				reader(
					folder({
						'animal_welfare_outreach_tracker.csv': csvText(
							REAL_TRACKER_HEADER,
							[trackerRow({})],
						),
					}),
				),
			),
		);
		const report = formatReport(countImportPlan(plan));
		expect(report).toContain('Prospects per track:\n    ANIMAL_WELFARE  1');
		expect(report).toContain('ANIMAL_WELFARE T1   1');
		expect(report).toContain(
			'Follow-ups still scheduled in Hermes (not imported):  0',
		);
		expect(report).toContain('Errors: 0');
	});
});

describe('outreachSchemaProblem', () => {
	it('names a stale generated client, the crash Jason hit on the first write', async () => {
		// What a client generated before the outreach schema looks like.
		expect(await outreachSchemaProblem({ user: {} })).toMatch(/pnpm install/);
	});

	it('names a database without the outreach migration', async () => {
		const missing = Object.assign(
			new Error(
				'The table `public.OutreachProspect` does not exist in the current database.',
			),
			{ code: 'P2021' },
		);
		const client = {
			outreachProspect: { findFirst: async () => Promise.reject(missing) },
		};
		expect(await outreachSchemaProblem(client)).toMatch(/migrate status/);
	});

	it('passes a ready database, and rethrows anything else', async () => {
		expect(
			await outreachSchemaProblem({
				outreachProspect: { findFirst: async () => null },
			}),
		).toBeNull();
		const down = {
			outreachProspect: {
				findFirst: async () =>
					Promise.reject(new Error('connect ECONNREFUSED')),
			},
		};
		await expect(outreachSchemaProblem(down)).rejects.toThrow('ECONNREFUSED');
	});
});
