/**
 * import-outreach.ts — one-time import of Hermes's outreach records (#324).
 *
 *   pnpm import:outreach --dir ~/VolunteerReady/outreach --dry-run
 *   pnpm import:outreach --dir ~/VolunteerReady/outreach --yes
 *
 * Reads, from --dir:
 *   {animal_welfare,food_bank,youth_serving}_new_prospects.csv
 *   {animal_welfare,food_bank,youth_serving}_outreach_tracker.csv
 *   do_not_contact.csv
 *   reply_handling_policy.json          (the approved complaint baseline)
 *   archive/reply_handling_actions.json (replies already handled)
 *
 * What comes over and what deliberately doesn't is in the header of
 * src/server/domain/outreach-import.ts. The short version: history only. No
 * email is sent by this script or because of it.
 *
 * SAFETY
 * ------
 * Built like `import:roster`: `--dry-run` writes nothing and is the intended
 * first step; a write needs `--yes`; the two together are refused; unknown and
 * repeated flags are refused; a switch with a value is refused. Against a
 * non-local DATABASE_URL a write also asks for the database host typed back.
 *
 * A plan with any ERROR is refused outright, dry run or not — the report lists
 * them by file and line. Warnings are printed and don't block.
 *
 * Re-running is safe and expected (Hermes keeps sending until cutover, so the
 * import is re-run to catch up): every write is keyed, and a second run of the
 * same files creates nothing new.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { config } from 'dotenv';
import type { OutreachTrack } from '@/prisma/generated/client';
import {
	countImportPlan,
	DNC_COLUMNS,
	IMPORT_TRACKS,
	type ImportCounts,
	type ImportInput,
	type ImportPlan,
	PROSPECT_COLUMNS,
	readComplaintBaseline,
	readCsvRows,
	readReplyActions,
	TRACK_FILE_STEM,
	TRACKER_COLUMNS,
} from '@/server/domain/outreach-import';
import {
	ArgError,
	describeDatabase,
	isLocalDatabaseUrl,
	requireProductionConfirmation,
} from './import-roster';

config({ path: '.env.local' });

export type OutreachImportArgs = { dir: string; dryRun: boolean };

export const USAGE = `Usage:
  pnpm import:outreach --dir <hermes outreach folder> (--dry-run | --yes)

  --dir      Folder holding Hermes's outreach CSVs and JSON. Required.
  --dry-run  Build the plan and print the reconciliation report. Writes nothing.
  --yes      Required to write. Cannot be combined with --dry-run.

  Switches take no value, and no flag may be given twice. Against a non-local
  DATABASE_URL a write also asks you to type the database host.

Exit codes:
  0  plan has no errors (and, without --dry-run, was written)
  1  any error in the files or the plan, or a bad argument`;

const SWITCHES = ['dry-run', 'yes'] as const;
const KNOWN = new Set(['dir', ...SWITCHES]);

export function parseArgs(argv: readonly string[]): OutreachImportArgs {
	const flags = new Map<string, string | true>();
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i];
		if (arg === undefined) continue;
		if (!arg.startsWith('--'))
			throw new ArgError(`Unexpected argument: ${arg}`);
		const eq = arg.indexOf('=');
		let key: string;
		let value: string | true;
		if (eq !== -1) {
			key = arg.slice(2, eq);
			value = arg.slice(eq + 1);
		} else {
			key = arg.slice(2);
			const next = argv[i + 1];
			if (next !== undefined && !next.startsWith('--')) {
				value = next;
				i++;
			} else {
				value = true;
			}
		}
		if (!KNOWN.has(key)) throw new ArgError(`Unknown flag: --${key}`);
		if (flags.has(key)) {
			throw new ArgError(
				`--${key} was given more than once. Repeated flags are refused rather than resolved.`,
			);
		}
		flags.set(key, value);
	}
	for (const key of SWITCHES) {
		if (typeof flags.get(key) === 'string') {
			throw new ArgError(`--${key} is a switch and takes no value.`);
		}
	}
	const dir = flags.get('dir');
	if (typeof dir !== 'string' || dir.trim() === '') {
		throw new ArgError('--dir is required.');
	}
	const dryRun = flags.get('dry-run') === true;
	const yes = flags.get('yes') === true;
	if (dryRun && yes)
		throw new ArgError('--dry-run and --yes are mutually exclusive.');
	if (!dryRun && !yes) {
		throw new ArgError('Pass --dry-run to rehearse, or --yes to write.');
	}
	return { dir, dryRun };
}

/** Reads every input file. `read` is a parameter so tests need no disk. */
export function loadImportInput(
	dir: string,
	read: (path: string) => string = (p) => readFileSync(p, 'utf8'),
): ImportInput {
	const byTrack = (suffix: string, columns: readonly string[]) =>
		Object.fromEntries(
			IMPORT_TRACKS.map((track) => {
				const name = `${TRACK_FILE_STEM[track]}_${suffix}`;
				return [track, readCsvRows(read(join(dir, name)), columns, name)];
			}),
		) as ImportInput['prospects'];
	return {
		prospects: byTrack('new_prospects.csv', PROSPECT_COLUMNS),
		trackers: byTrack('outreach_tracker.csv', TRACKER_COLUMNS),
		doNotContact: readCsvRows(
			read(join(dir, 'do_not_contact.csv')),
			DNC_COLUMNS,
			'do_not_contact.csv',
		),
		complaints: readComplaintBaseline(
			JSON.parse(read(join(dir, 'reply_handling_policy.json'))),
		),
		replies: readReplyActions(
			JSON.parse(read(join(dir, 'archive', 'reply_handling_actions.json'))),
		),
	};
}

function block(title: string, counts: Record<string, number>): string[] {
	const entries = Object.entries(counts);
	if (entries.length === 0) return [`  ${title}: none`];
	const width = Math.max(...entries.map(([k]) => k.length));
	return [
		`  ${title}:`,
		...entries.map(([k, n]) => `    ${k.padEnd(width)}  ${n}`),
	];
}

/** The reconciliation report: counts to check against the CSVs by hand. */
export function formatReport(counts: ImportCounts): string {
	const perTrack = (by: Record<string, number>) => {
		const out: Record<string, number> = {};
		for (const [k, n] of Object.entries(by)) {
			const track = k.split(' ')[0] as OutreachTrack;
			out[track] = (out[track] ?? 0) + n;
		}
		return out;
	};
	return [
		...block('Prospects per track', perTrack(counts.prospectsByTrackAndStatus)),
		...block(
			'Prospects per track and status',
			counts.prospectsByTrackAndStatus,
		),
		...block(
			'Sent messages per track and touch',
			counts.messagesByTrackAndTouch,
		),
		...block('Suppressions per reason', counts.suppressionsByReason),
		`  Handled replies:  ${counts.inbound}`,
		`  Follow-ups still scheduled in Hermes (not imported):  ${counts.pendingFollowUps}`,
		`  Errors: ${counts.errors}   Warnings: ${counts.warnings}`,
	].join('\n');
}

export function formatProblems(plan: ImportPlan): string {
	return plan.problems
		.map(
			(p) =>
				`  ${p.severity === 'error' ? 'ERROR' : 'warn '}  ${p.source}  ${p.message}`,
		)
		.join('\n');
}

/**
 * Why this checkout or database can't take the import, or null. Two ways it
 * fails, each with its fix:
 *   - The generated Prisma client predates the outreach schema (it is
 *     gitignored and regenerated by `pnpm install`), so the models are simply
 *     absent: `prisma.outreachProspect` is undefined.
 *   - The database hasn't had the outreach migration applied (P2021).
 */
export async function outreachSchemaProblem(
	client: unknown,
): Promise<string | null> {
	const model = (client as { outreachProspect?: { findFirst?: unknown } })
		.outreachProspect;
	if (typeof model?.findFirst !== 'function') {
		return [
			"This checkout's generated Prisma client has no outreach models.",
			'Regenerate it, then run this again:',
			'',
			'  pnpm install          # runs `prisma generate`',
		].join('\n');
	}
	try {
		await (model.findFirst as (a: unknown) => Promise<unknown>)({
			select: { id: true },
		});
		return null;
	} catch (err) {
		const code = (err as { code?: unknown }).code;
		const message = err instanceof Error ? err.message : String(err);
		if (code === 'P2021' || /does not exist/i.test(message)) {
			return [
				'This database has no outreach tables: the outreach migration is not applied.',
				'Check with `pnpm prisma migrate status` against the same database.',
			].join('\n');
		}
		throw err;
	}
}

async function promptLine(question: string): Promise<string> {
	const { createInterface } = await import('node:readline/promises');
	const rl = createInterface({ input: process.stdin, output: process.stdout });
	try {
		return await rl.question(question);
	} finally {
		rl.close();
	}
}

async function main() {
	const args = parseArgs(process.argv.slice(2));
	const { buildOutreachImportPlan, OutreachImportFormatError } = await import(
		'@/server/domain/outreach-import'
	);

	let plan: ImportPlan;
	try {
		plan = buildOutreachImportPlan(loadImportInput(args.dir));
	} catch (err) {
		if (
			err instanceof OutreachImportFormatError ||
			err instanceof SyntaxError
		) {
			console.error(`Cannot read ${args.dir}: ${err.message}`);
			process.exitCode = 1;
			return;
		}
		throw err;
	}

	const counts = countImportPlan(plan);
	const databaseLabel = describeDatabase(process.env.DATABASE_URL);
	console.log(
		[
			'',
			`  database:  ${databaseLabel}`,
			`  folder:    ${args.dir}`,
			`  mode:      ${args.dryRun ? 'DRY RUN (nothing is written)' : 'WRITE'}`,
			'',
			formatReport(counts),
			'',
		].join('\n'),
	);
	if (plan.problems.length > 0) console.log(`${formatProblems(plan)}\n`);

	if (counts.errors > 0) {
		console.error(
			`Refusing to import: ${counts.errors} error(s) above. Fix the files and run it again.`,
		);
		process.exitCode = 1;
		return;
	}
	const { prisma } = await import('@/server/repositories/prisma');
	try {
		// Before the host prompt and before the dry run says all is well: a
		// client or database without the outreach tables fails here, not on the
		// first write.
		const problem = await outreachSchemaProblem(prisma);
		if (problem) {
			console.error(problem);
			process.exitCode = 1;
			return;
		}
		if (args.dryRun) return;

		if (!isLocalDatabaseUrl(process.env.DATABASE_URL)) {
			const host = (() => {
				try {
					return new URL(process.env.DATABASE_URL ?? '').hostname;
				} catch {
					return '';
				}
			})();
			console.log(`  ${databaseLabel} is not a local database.\n`);
			await requireProductionConfirmation({
				orgSlug: host || '(unparseable)',
				databaseLabel,
				isTTY: process.stdin.isTTY === true && host !== '',
				readAnswer: () => promptLine(`  Type "${host}" to continue: `),
			});
		}

		const { applyOutreachImportPlan } = await import(
			'@/server/services/outreachImportService'
		);
		const result = await applyOutreachImportPlan(plan, {
			onProgress: (done, total) => console.log(`  … ${done}/${total}`),
		});
		console.log(
			[
				'',
				...block('Prospects', result.prospects),
				...block('Messages', result.messages),
				...block('Suppressions', result.suppressions),
				...block('Handled replies', result.inbound),
				'',
				...result.conflicts.map((c) => `  CONFLICT  ${c}`),
			].join('\n'),
		);
		if (result.conflicts.length > 0) process.exitCode = 1;
	} finally {
		await prisma.$disconnect();
	}
}

const isDirectRun =
	process.argv[1] !== undefined &&
	import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
	main().catch((err) => {
		if (err instanceof ArgError) {
			console.error(`${err.message}\n\n${USAGE}`);
		} else {
			console.error(err);
		}
		process.exitCode = 1;
	});
}
