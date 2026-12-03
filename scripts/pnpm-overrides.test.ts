import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Guards `overrides` in pnpm-workspace.yaml against the ways it rots.
 * (They lived under `pnpm.overrides` in package.json until the pnpm 12
 * upgrade; pnpm 11+ ignores that key.)
 *
 * An override is a standing instruction to resolve some transitive package at a
 * version other than the one its parent asked for. Nothing in the toolchain
 * checks that the instruction still refers to anything, or that it is doing
 * what its author intended — `pnpm install` is equally happy either way, and
 * both failure modes below were live in this repo when this file was written.
 *
 * 1. DEAD OVERRIDES. `hono` and `@hono/node-server` were overridden because
 *    `@prisma/dev` depended on them. Prisma 7.9.1 swapped that library out for
 *    `find-my-way`, so both packages left the tree and the two overrides became
 *    instructions about nothing — still read as active policy, still surviving
 *    every review, and quietly misleading anyone auditing which packages the
 *    project constrains.
 *
 * 2. OVERRIDES THAT CAP BELOW THE FIX — the one that did real harm.
 *    `@hono/node-server` was pinned `^1.19.13`. Its advisory's first patched
 *    version was **2.0.5**, which a `^1` range can never reach. So an override
 *    written to keep a package safe was the exact reason it could not be
 *    patched, and nothing about reading `"^1.19.13"` suggests that. This test
 *    cannot know advisory data, but it CAN prove each override actually binds
 *    the installed version — which is what makes the range visible as policy
 *    rather than decoration, so a human reviewing it is reviewing the truth.
 *
 * Deliberately NOT asserted: that an override is still *necessary*. A package
 * can legitimately be overridden to a version its parent would have chosen
 * anyway, as belt-and-braces against a future parent bump. Requiring divergence
 * would fail on correct configuration.
 *
 * Sits in `scripts/` beside `lint-gate.test.ts` and `docs-nav-links.test.ts` —
 * the established home for guarding root config the tooling cannot check
 * itself.
 *
 * 3. UNJUSTIFIED OVERRIDES. Coherence is not enough: an override can bind
 *    perfectly and still be unchangeable, because nobody recorded what it was
 *    defending against. `docs/dependency-overrides.md` carries that rationale
 *    and the block below requires a section per override, so the doc cannot
 *    drift out of sync with `package.json` in either direction.
 */

const repoRoot = path.resolve(__dirname, '..');

const pkg = JSON.parse(
	readFileSync(path.join(repoRoot, 'package.json'), 'utf8'),
) as {
	dependencies?: Record<string, string>;
	packageManager?: string;
	pnpm?: unknown;
};

/**
 * pnpm 11+ reads settings ONLY from `pnpm-workspace.yaml`. The `pnpm` key in
 * package.json is ignored without a warning, which is how Dependabot (pnpm 11)
 * produced #269/#270: lockfiles resolved as if no override existed, with
 * vite 5.4.21, esbuild 0.21.5 and zod 4.1.11 back in the tree.
 */
const workspaceYaml = readFileSync(
	path.join(repoRoot, 'pnpm-workspace.yaml'),
	'utf8',
);

/**
 * The `key: value` pairs nested directly under a top-level `section:` of a
 * simple YAML document, with quotes stripped. Hand-rolled for the same reason
 * as `installedVersions` below: `yaml` is not a top-level dependency, and both
 * files this reads (pnpm-workspace.yaml and the lockfile header) only ever
 * hold flat string maps at indent 2. Comment lines and blank lines are
 * skipped; the section ends at the next line that is not indented.
 */
function yamlMap(section: string, source: string): Record<string, string> {
	const out: Record<string, string> = {};
	let inSection = false;
	for (const line of source.split('\n')) {
		if (/^\s*(#|$)/.test(line)) continue;
		if (!line.startsWith(' ')) {
			inSection = line.replace(/\s+#.*$/, '').trim() === `${section}:`;
			continue;
		}
		if (!inSection) continue;
		const m = /^ {2}('?)([^'\s:]+)\1:\s*(.+?)\s*$/.exec(line);
		if (m) out[m[2]] = m[3].replace(/^'(.*)'$/, '$1');
	}
	return out;
}

/** Items of a list nested at `parent:` → `  child:` → `    - item`. */
function yamlNestedList(
	parent: string,
	child: string,
	source: string,
): string[] {
	const out: string[] = [];
	let inParent = false;
	let inChild = false;
	for (const line of source.split('\n')) {
		if (/^\s*(#|$)/.test(line)) continue;
		if (!line.startsWith(' ')) {
			inParent = line.trim() === `${parent}:`;
			inChild = false;
			continue;
		}
		if (!inParent) continue;
		if (/^ {2}\S/.test(line)) {
			inChild = line.trim() === `${child}:`;
			continue;
		}
		const item = /^ {4}-\s*'?([^'\s]+)'?/.exec(line);
		if (inChild && item) out.push(item[1]);
	}
	return out;
}

const overrides = yamlMap('overrides', workspaceYaml);

const lockfile = readFileSync(path.join(repoRoot, 'pnpm-lock.yaml'), 'utf8');

/**
 * pnpm 11+ writes a multi-document lockfile: a first document locking pnpm
 * itself (`packageManagerDependencies`), then the project's. `overrides:`
 * lives in the project document, the only one with a `settings:` block.
 * Falls back to the whole file for a single-document (pnpm <= 10) lockfile.
 */
const projectLockDocument =
	lockfile.split(/^---$/m).find((doc) => /^settings:$/m.test(doc)) ?? lockfile;

/**
 * Every version of `name` present in the lockfile's `packages:` section.
 *
 * Entries look like `  '@scope/name@1.2.3':` or `  name@1.2.3:`, and a version
 * may carry a peer-resolution suffix in parentheses, which is stripped. Parsing
 * by hand because neither `yaml` nor `semver` is a top-level dependency and
 * neither is worth adding for one guard test.
 *
 * `source` defaults to the real lockfile; the self-check passes a SYNTHETIC one.
 * That parameter is the only thing making the self-check an independent oracle:
 * against the real lockfile every positive assertion is satisfiable by a
 * degenerate implementation that hardcodes the answer and never parses anything,
 * because the hardcoded answer is by construction a version the lockfile holds.
 */
function installedVersions(name: string, source: string = lockfile): string[] {
	const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const re = new RegExp(`^ {2}'?${escaped}@([^'():\\s]+)`, 'gm');
	const found = new Set<string>();
	for (const m of source.matchAll(re)) found.add(m[1]);
	return [...found];
}

/**
 * Package names whose lockfile snapshot declares `name` as a dependency —
 * i.e. WHO the override is acting on, which `installedVersions` cannot say.
 *
 * Needed because every other assertion in this file answers "is the installed
 * version acceptable", and none answers "is it still the same package asking".
 * For an override that sits INSIDE a range its dependents already permit, that
 * gap is harmless: a new consumer inherits a version it would have accepted
 * anyway. `deepmerge-ts` was the entry that did NOT (it forced a major past
 * `@prisma/config`'s exact `7.1.5` pin, until Prisma 7.10.1 pinned 8.0.2
 * itself): had Prisma stopped pulling it and something unrelated started, the
 * override would have forced an unasked-for major on a package nobody
 * evaluated, with every other test here still green.
 *
 * Snapshot headers sit at indent 2 (`  '@scope/name@1.2.3':` or `  name@1.2.3:`),
 * the block kind at indent 4 (`    dependencies:`), and the edges themselves at
 * indent 6 (`      dep: 1.2.3`). So the owner of a dependency line is the nearest
 * preceding indent-2 header.
 *
 * **The indent-4 block kind is load-bearing, not decoration.** `peerDependencies:`
 * entries sit at the SAME indent 6 as real dependency edges, so matching on indent
 * alone counts a package that merely DECLARES a peer as though it consumed one —
 * which would fail this guard against a lockfile where nothing actually changed.
 * Only `dependencies` and `optionalDependencies` are real edges.
 *
 * `source` defaults to the real lockfile; the self-check passes a SYNTHETIC one,
 * for the same reason spelled out on `installedVersions` — against the real
 * lockfile a hardcoded answer would pass.
 */
function dependentsOf(name: string, source: string = lockfile): string[] {
	const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const depLine = new RegExp(`^ {6}'?${escaped}'?:`);
	const header = /^ {2}'?([^'\s:]+?)@[^'\s:]*'?:/;
	const edgeBlock = /^ {4}(dependencies|optionalDependencies):/;
	const anyBlock = /^ {4}\S/;
	const found = new Set<string>();
	let owner: string | null = null;
	let inEdgeBlock = false;
	for (const line of source.split('\n')) {
		const h = header.exec(line);
		if (h) {
			owner = h[1];
			inEdgeBlock = false;
			continue;
		}
		if (anyBlock.test(line)) {
			inEdgeBlock = edgeBlock.test(line);
			continue;
		}
		if (owner && inEdgeBlock && depLine.test(line)) found.add(owner);
	}
	return [...found];
}

/** -1 / 0 / 1, comparing dotted numeric versions left to right. */
function compareVersions(a: string, b: string): number {
	const pa = parseVersion(a);
	const pb = parseVersion(b);
	for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
		const x = pa[i] ?? 0;
		const y = pb[i] ?? 0;
		if (Number.isNaN(x) || Number.isNaN(y)) return Number.NaN;
		if (x !== y) return x < y ? -1 : 1;
	}
	return 0;
}

/**
 * Strictly numeric `major.minor.patch`. A segment that is not all digits yields
 * NaN rather than a lenient prefix — `Number.parseInt('0-alpha', 10)` returns
 * 0, which would silently read the pre-release `8.0.0-alpha.1` as the stable
 * `8.0.0` and let it pass a range it does not really satisfy. Every caller
 * treats NaN as "does not satisfy", so an unparseable version SURFACES as
 * escaping rather than being quietly accepted.
 */
function parseVersion(v: string): number[] {
	return v
		.split('.')
		.map((n) => (/^\d+$/.test(n) ? Number.parseInt(n, 10) : Number.NaN));
}

/**
 * Minimal `^`/`~`/exact check. Ranges in this file are simple by convention.
 *
 * CARET IS NOT "SAME MAJOR". For a 0.x major, npm bounds `^` by MINOR
 * (`^0.28.1` is `>=0.28.1 <0.29.0`) and for 0.0.x by PATCH (`^0.0.3` is exactly
 * 0.0.3), because a 0.x minor bump is allowed to break. Treating `^0.28.1` as
 * "any 0.x" was the first version of this function and it mattered: `esbuild`
 * is overridden `^0.28.1` and is the only 0.x entry in the map, so a second
 * peer-duplicated resolution at 0.30.0 would have been waved through as
 * in-range instead of surfacing as a new escape — the exact silent regression
 * this file exists to catch.
 */
function satisfies(version: string, range: string): boolean {
	const [vMaj, vMin, vPat] = parseVersion(version);
	if ([vMaj, vMin, vPat].some(Number.isNaN)) return false;

	const operator = range.startsWith('^')
		? '^'
		: range.startsWith('~')
			? '~'
			: '';
	const [rMaj, rMin, rPat] = parseVersion(range.slice(operator.length));
	if ([rMaj, rMin, rPat].some(Number.isNaN)) return false;

	const atLeastFloor =
		vMaj > rMaj ||
		(vMaj === rMaj && vMin > rMin) ||
		(vMaj === rMaj && vMin === rMin && vPat >= rPat);
	if (!atLeastFloor) return false;

	if (operator === '^') {
		if (rMaj > 0) return vMaj === rMaj;
		if (rMin > 0) return vMaj === 0 && vMin === rMin;
		return vMaj === 0 && vMin === 0 && vPat === rPat;
	}
	if (operator === '~') return vMaj === rMaj && vMin === rMin;
	return vMaj === rMaj && vMin === rMin && vPat === rPat;
}

describe('pnpm overrides', () => {
	it('declares at least one override (the guard is not scanning an empty set)', () => {
		// Without this, deleting the whole block turns every test below green.
		expect(Object.keys(overrides).length).toBeGreaterThan(0);
	});

	// -------------------------------------------------------------------------
	// Config location and lockfile sync.
	//
	// #269/#270 (Dependabot, 2026-10-28) shipped lockfiles with NO overrides at
	// all. The installed-version checks below would have caught the result, but
	// only by listing every escaped version; these three name the cause.
	// -------------------------------------------------------------------------
	describe('where pnpm reads them', () => {
		it('package.json has no "pnpm" key (pnpm 11+ silently ignores it)', () => {
			expect(
				pkg.pnpm,
				'Settings under package.json "pnpm" are invisible to pnpm 11+ (including ' +
					"Dependabot's). Move them to pnpm-workspace.yaml.",
			).toBeUndefined();
		});

		it('pins an exact pnpm version in packageManager', () => {
			// Vercel, Corepack, pnpm/action-setup and Dependabot all read this. Without
			// it each one guesses, and they guessed differently: Vercel picked pnpm 10
			// "based on project creation date" while Dependabot ran 11.
			expect(pkg.packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+$/);
		});

		it("the lockfile's overrides match pnpm-workspace.yaml exactly", () => {
			// A frozen install fails on a mismatch, but only at install time, on
			// whichever machine gets there first (Vercel, last time). This fails at
			// the PR, with the diff in the message.
			expect(
				yamlMap('overrides', projectLockDocument),
				'pnpm-lock.yaml was generated with different overrides than ' +
					'pnpm-workspace.yaml declares. Run `pnpm install` with the pinned ' +
					'pnpm and commit the lockfile; if a bot produced it, close the PR.',
			).toEqual(overrides);
		});

		it('yamlMap reads the shapes it is used on (self-check)', () => {
			// Synthetic source, so a parser that returned {} would not pass by
			// comparing two empty maps above.
			const fixture = [
				'# comment',
				'allowBuilds:',
				'  esbuild: false',
				'overrides:',
				'  fast-uri: ^3.1.8',
				"  '@babel/core': '^7.29.6'",
				'  # inner comment',
				'',
				'  zod: ^4.6.6',
				'importers:',
				'  .:',
			].join('\n');
			expect(yamlMap('overrides', fixture)).toEqual({
				'fast-uri': '^3.1.8',
				'@babel/core': '^7.29.6',
				zod: '^4.6.6',
			});
			expect(yamlMap('absent', fixture)).toEqual({});
			expect(
				yamlNestedList(
					'auditConfig',
					'ignoreGhsas',
					"auditConfig:\n  ignoreGhsas:\n    - GHSA-aaaa-bbbb-cccc\n    - 'GHSA-dddd-eeee-ffff'\nother: 1\n",
				),
			).toEqual(['GHSA-aaaa-bbbb-cccc', 'GHSA-dddd-eeee-ffff']);
		});
	});

	it.each(Object.keys(overrides))(
		'%s is still present in the dependency tree',
		(name) => {
			// A dead override reads as active policy while constraining nothing.
			expect(installedVersions(name)).not.toHaveLength(0);
		},
	);

	// -------------------------------------------------------------------------
	// Every override must have a recorded rationale.
	//
	// This is the half the coherence checks cannot supply. An override with no
	// written reason can be neither safely changed nor safely deleted: you
	// cannot tell a load-bearing workaround from a fossil. `@hono/node-server`
	// is the worked example — pinned `^1.19.13` against one advisory while a
	// second one fixed only in 2.0.5, so the pin was the reason it could not be
	// patched, and nothing in `package.json` could have told you.
	//
	// Matching is on the `### \`name\`` heading rather than a mere mention, so
	// naming a package in passing elsewhere in the doc does not satisfy it.
	// -------------------------------------------------------------------------
	describe('docs/dependency-overrides.md', () => {
		const docPath = path.join(repoRoot, 'docs', 'dependency-overrides.md');

		it('exists', () => {
			expect(existsSync(docPath)).toBe(true);
		});

		const doc = existsSync(docPath) ? readFileSync(docPath, 'utf8') : '';

		/** Package names carrying their own `### \`name\`` section. */
		const documented = new Set(
			[...doc.matchAll(/^###\s+`([^`]+)`/gm)].map((m) => m[1]),
		);

		it.each(Object.keys(overrides))('documents %s', (name) => {
			expect(
				documented.has(name),
				`No "### \`${name}\`" section in docs/dependency-overrides.md. ` +
					'An override without a recorded reason cannot be safely changed or deleted.',
			).toBe(true);
		});

		it('documents nothing that is no longer overridden', () => {
			// The reverse direction: a section left behind after its override was
			// deleted describes policy that is not in force. GHSA sections are a
			// different population, checked against ignoreGhsas below.
			const stale = [...documented].filter(
				(name) => !name.startsWith('GHSA-') && !(name in overrides),
			);
			expect(
				stale,
				`Documented but not overridden: ${stale.join(', ')}`,
			).toEqual([]);
		});

		// Same rule for ignored advisories. `auditConfig.ignoreGhsas` in
		// pnpm-workspace.yaml is the
		// list the CI gate deliberately does not fail on, so each entry is a
		// standing decision not to act on a real advisory — the one place a
		// written reason matters most.
		const ignored = yamlNestedList('auditConfig', 'ignoreGhsas', workspaceYaml);

		it.each(ignored)('documents ignored advisory %s', (ghsa) => {
			expect(
				documented.has(ghsa),
				`No "### \`${ghsa}\`" section in docs/dependency-overrides.md. ` +
					'An ignored advisory without a recorded reason is an undocumented ' +
					'decision not to fix a real vulnerability.',
			).toBe(true);
		});

		it('documents no advisory that is no longer ignored', () => {
			const ghsaSections = [...documented].filter((n) => n.startsWith('GHSA-'));
			const stale = ghsaSections.filter((g) => !ignored.includes(g));
			expect(stale, `Documented but not ignored: ${stale.join(', ')}`).toEqual(
				[],
			);
		});

		it('finds sections at all (the heading regex still matches)', () => {
			// Self-check. If the heading format changes, `documented` silently
			// empties and every per-package assertion above would fail — but a
			// future refactor that made it match EVERYTHING would pass them all
			// vacuously, so pin the count against the override list.
			expect(documented.size).toBe(
				Object.keys(overrides).length + ignored.length,
			);
		});
	});

	/**
	 * Overrides that are KNOWN not to fully bind, with the extra versions each
	 * one currently lets through.
	 *
	 * This is a budget, not a mute: the exact set of escaping versions is
	 * listed, so a NEW escape under the same package still fails. Same shape as
	 * the per-file counts in `error-disclosure.guard.test.ts`, and for the same
	 * reason — a blanket exemption would hide the next instance.
	 *
	 * `vite` is PRE-EXISTING. Verified physically present under
	 * `node_modules/.pnpm/` with real contents, so this is not a stale lockfile
	 * record — the override genuinely does not cover it. It arrives as a peer
	 * dependency resolution (`@storybook/react-vite@...(vite@8.1.0...)`) rather
	 * than as an ordinary dependency edge; `@storybook/react-vite` accepts
	 * `^5 || ^6 || ^7 || ^8` and pnpm took 8.
	 *
	 * THIS WAS A DELIBERATE CHOICE, not an oversight — a correction to how it
	 * was first written up here. PR #124 pinned it inside its current major
	 * precisely to avoid dragging the build onto Vite 8 for no security
	 * benefit, and verified at the time that the lingering 8.x peer copy is
	 * itself ABOVE the patched threshold. The tree is safe; the override text
	 * just describes less than the whole picture.
	 *
	 * `@babel/core` carried the same entry (`8.0.1`, via
	 * `next@16.2.12(@babel/core@8.0.1)`) until a lockfile relock during a
	 * routine dependency bump resolved the peer edge onto the same 7.29.7 copy
	 * the override already pins — it now binds cleanly, so it was removed here
	 * per the instruction below.
	 *
	 * `vite` carried `8.1.0` the same way until GHSA-587h-7wmj-h5pm (fixed in
	 * 7.3.7 / 8.1.6) put that peer copy below its patched threshold. A direct
	 * `vite` devDependency now gives every peer edge a copy in the override's
	 * major to resolve to, so it binds cleanly and was removed here too. (Vite
	 * has since moved to 8 deliberately, in #276; override and devDependency
	 * move together.) The budget is empty, but the mechanism stays so a future
	 * escape fails loudly.
	 *
	 * Do NOT "fix" an escape by widening an override across a major — that
	 * abandons the within-major policy; a major move is its own decision. See
	 * docs/dependency-overrides.md § Partially bound.
	 */
	const PARTIALLY_BOUND: Record<string, string[]> = {};

	it.each(Object.entries(overrides))(
		'%s resolves to a version satisfying its own range (%s)',
		(name, range) => {
			// Proves the override actually binds, so the range a reviewer reads is
			// the range in force — the property that would have made the
			// `@hono/node-server` cap visible for what it was.
			const tolerated = PARTIALLY_BOUND[name] ?? [];
			const escaping = installedVersions(name).filter(
				(v) => !satisfies(v, range),
			);

			expect(
				escaping.sort(),
				`${name} override "${range}" does not cover: ${escaping.join(', ')}`,
			).toEqual([...tolerated].sort());
		},
	);

	it('every PARTIALLY_BOUND entry is still overridden and still escaping', () => {
		// Keeps the budget honest in both directions: an entry whose override was
		// deleted, or which now binds cleanly, must be removed from the list
		// rather than left as permanent noise.
		for (const [name, versions] of Object.entries(PARTIALLY_BOUND)) {
			expect(
				overrides,
				`${name} is listed but no longer overridden`,
			).toHaveProperty(name);
			const escaping = installedVersions(name).filter(
				(v) => !satisfies(v, overrides[name]),
			);
			expect(
				escaping.sort(),
				`${name} now binds cleanly — delete it from PARTIALLY_BOUND`,
			).toEqual([...versions].sort());
		}
	});

	/**
	 * Overrides that exist SPECIFICALLY to close a Dependabot advisory, with the
	 * advisory's own first-patched version and Dependabot alert number (or GHSA
	 * id, when `pnpm audit` surfaced the advisory before Dependabot did).
	 *
	 * The range check above cannot see this class of regression: lowering
	 * `fast-uri` from `^3.1.8` back to `^3.1.6` leaves 3.1.8 installed and
	 * satisfying its range, so the installed-version and range-binding checks
	 * stay green while the floor that guarantees the fix is gone. The next
	 * lockfile churn is then free to resolve back to a vulnerable version. So
	 * each entry checks BOTH the override range's own lower bound and every
	 * installed version against `minimum`.
	 *
	 * This is deliberately a small hand-maintained list, not a live advisory
	 * feed: it records the reason these overrides were written, which is
	 * the thing that was missing when `@hono/node-server` was capped below its
	 * own fix. A real API-backed gate is a separate, larger piece of work.
	 */
	const SECURITY_FLOORS: Record<string, { minimum: string; alerts: string }> = {
		'fast-uri': {
			minimum: '3.1.9',
			alerts:
				'#97, #98, #118, #122, #123, #125, #126, GHSA-hrr3-gc8f-f4qj, GHSA-w74x-v6f9-j3xg, GHSA-wjr9-j795-jxcr, GHSA-xhq7-xmqj-769h, GHSA-333x-w4r6-6crp',
		},
		postcss: { minimum: '8.5.23', alerts: '#113, #117' },
		'brace-expansion': {
			minimum: '5.0.12',
			alerts:
				'#115, #116, GHSA-6j4f-fj2g-mc7p, GHSA-qhr7-859c-m2p7, GHSA-q2hr-2g5m-vwhr',
		},
		// glob ^14.0.3 also carries minimatch ^11.0.2 (GHSA-g3hv-75wg-m249, #156).
		glob: {
			minimum: '14.0.2',
			alerts: '#155, #156, GHSA-3g3m-2fjr-6pw4, GHSA-g3hv-75wg-m249',
		},
		ws: { minimum: '8.23.0', alerts: 'GHSA-37g9-w4hg-h9qr' },
	};

	it.each(Object.entries(SECURITY_FLOORS))(
		'%s stays at or above its advisory floor',
		(name, { minimum, alerts }) => {
			expect(overrides, `${name} override was removed`).toHaveProperty(name);

			// The range's own lower bound — see the docblock above for why the
			// installed-version loop below cannot catch a lowered range on its own.
			// Only `^x.y.z`, `~x.y.z` and exact pins have a single readable floor.
			expect(
				overrides[name],
				`${name} override must be ^x.y.z, ~x.y.z or an exact version for its floor to be checked`,
			).toMatch(/^[~^]?\d+\.\d+\.\d+$/);
			const rangeFloor = overrides[name].replace(/^[~^]/, '');
			expect(
				compareVersions(rangeFloor, minimum) >= 0,
				`${name} override "${overrides[name]}" no longer guarantees the fix for ${alerts} (needs a floor >= ${minimum})`,
			).toBe(true);

			for (const version of installedVersions(name)) {
				expect(
					satisfies(version, minimum) || compareVersions(version, minimum) >= 0,
					`${name}@${version} is below the fix for ${alerts} (needs >= ${minimum})`,
				).toBe(true);
			}
		},
	);

	/**
	 * Advisory floors that UPSTREAM now holds, so the override was retired.
	 *
	 * Each of these was an override until the dependent that pulled the package
	 * started declaring a patched version itself (Prisma 7.10.1 pins
	 * `deepmerge-ts: "8.0.2"` and `mysql2: "3.24.4"`; next-auth 4.24.15 declares
	 * `uuid: ^11.1.1`). That is the retirement rule in
	 * docs/dependency-overrides.md: the reason expired, not "the resolve came
	 * back unchanged".
	 *
	 * Retiring the override hands the floor to someone else's package.json, so
	 * this keeps the floor itself under test. If an upstream release ever drops
	 * back below the fix, this goes red and the override comes back. A package
	 * that leaves the tree entirely passes (nothing installed, nothing below).
	 */
	const RETIRED_FLOORS: Record<string, { minimum: string; alerts: string }> = {
		'deepmerge-ts': { minimum: '8.0.0', alerts: '#120 (GHSA-ggr8-5vv4-36mx)' },
		mysql2: { minimum: '3.22.0', alerts: '#121 (GHSA-3f6p-5ww8-9rcr)' },
		uuid: { minimum: '11.1.1', alerts: '#74 (GHSA-w5hq-g745-h8pq)' },
	};

	it.each(Object.entries(RETIRED_FLOORS))(
		'%s (override retired) still resolves at or above its advisory floor',
		(name, { minimum, alerts }) => {
			for (const version of installedVersions(name)) {
				expect(
					compareVersions(version, minimum) >= 0,
					`${name}@${version} is below the fix for ${alerts} (needs >= ${minimum}). ` +
						'Upstream stopped holding this floor; restore the override.',
				).toBe(true);
			}
		},
	);

	/**
	 * Overrides that force a version their dependent did NOT ask for, pinned to
	 * the dependent they were evaluated against.
	 *
	 * Every other assertion in this file asks "is the installed version
	 * acceptable?". None asks "is it still the same package asking?" — and for
	 * an override that widens within a permitted range, nobody needs to: a new
	 * consumer inherits something it would have accepted anyway.
	 *
	 * `deepmerge-ts` was the exception until Prisma 7.10.1 (history, kept as
	 * the worked example). `@prisma/config` pinned it to exactly
	 * `7.1.5`, so `^8.0.1` was a major forced past a hard pin, justified ONLY by
	 * having read @prisma/config's single call site (c12's `merger`) and
	 * confirmed v8's breaking changes miss it. That justification is about ONE
	 * consumer. If Prisma stops pulling `deepmerge-ts` (prisma@8.0.0-rc.3 drops
	 * `@prisma/config` entirely) and something unrelated starts, this override
	 * keeps forcing an unasked-for major onto a package nobody evaluated — and
	 * `installedVersions`-based checks stay green throughout, because the
	 * package is still present and still above the floor.
	 *
	 * So: assert the CONSUMER, not just the version. A change here is not a
	 * failure to paper over — it means the reason written in
	 * docs/dependency-overrides.md no longer describes reality, and the entry
	 * needs re-justifying against its new dependent or deleting.
	 */
	// Empty since the pnpm 12 upgrade: both entries (deepmerge-ts, mysql2) were
	// retired once Prisma 7.10.1 started pinning patched versions itself. Kept,
	// with dependentsOf() and its self-check, for the next override that has to
	// force a version past an exact pin.
	const PINNED_DEPENDENTS: Record<string, string[]> = {};

	it
		.skipIf(Object.keys(PINNED_DEPENDENTS).length === 0)
		.each(Object.entries(PINNED_DEPENDENTS))(
		'%s is still consumed only by the dependent it was evaluated against',
		(name, expected) => {
			expect(overrides, `${name} override was removed`).toHaveProperty(name);
			expect(
				dependentsOf(name).sort(),
				`${name} is now pulled by a different dependent. This override forces ` +
					'a version its dependent never asked for, and that was justified ' +
					'against the OLD consumer only. Re-read docs/dependency-overrides.md ' +
					'and either re-justify against the new dependent or delete the entry.',
			).toEqual([...expected].sort());
		},
	);

	it('no longer overrides the packages Prisma 7.9.1 removed', () => {
		// Explicit regression pin for the two deleted in v0.41.5.0. Re-adding
		// either without a dependent puts back an instruction about nothing —
		// and, in @hono/node-server's case, one that capped below its own fix.
		expect(overrides).not.toHaveProperty('hono');
		expect(overrides).not.toHaveProperty('@hono/node-server');
	});

	// -------------------------------------------------------------------------
	// Self-check: the version matcher is hand-rolled, so a bug in it would make
	// every assertion above pass vacuously.
	// -------------------------------------------------------------------------
	describe('satisfies() self-check', () => {
		it.each([
			['8.5.25', '^8.5.23', true],
			['8.5.22', '^8.5.23', false],
			['9.0.0', '^8.5.23', false],
			['16.2.12', '~16.2.12', true],
			['16.2.13', '~16.2.12', true],
			['16.3.0', '~16.2.12', false],
			['3.1.5', '^3.1.5', true],
			['3.1.4', '^3.1.5', false],
			['8.11.11', '8.11.11', true],
			['8.11.12', '8.11.11', false],

			// 0.x caret — npm bounds by MINOR, not major. `esbuild` is `^0.28.1`.
			['0.28.1', '^0.28.1', true],
			['0.28.9', '^0.28.1', true],
			['0.29.0', '^0.28.1', false], // "same major" would wrongly allow this
			['0.30.0', '^0.28.1', false],
			['0.28.0', '^0.28.1', false],
			// 0.0.x caret — bounded by PATCH.
			['0.0.3', '^0.0.3', true],
			['0.0.4', '^0.0.3', false],

			// Pre-release must not be read as its stable prefix.
			['8.0.0-alpha.1', '^8.0.0', false],
			['0.29.0-rc.1', '^0.28.1', false],
		])('%s vs %s → %s', (version, range, expected) => {
			expect(satisfies(version, range)).toBe(expected);
		});
	});

	describe('compareVersions() self-check', () => {
		it.each([
			['3.1.5', '3.1.5', 0],
			['3.1.6', '3.1.5', 1],
			['3.1.4', '3.1.5', -1],
			['3.2.0', '3.10.0', -1], // numeric, not lexicographic
			['4.0.0', '3.99.99', 1],
			['8.5.25', '8.5.23', 1],
		])('%s vs %s → %s', (a, b, expected) => {
			expect(compareVersions(a, b)).toBe(expected);
		});
	});

	describe('installedVersions() self-check', () => {
		it('finds a package known to be in the lockfile', () => {
			// Derived from `package.json`, not a literal: a hardcoded version here
			// turns every routine `next` bump into an unrelated red test, which is
			// how it read before the 16.2 -> 16.3 upgrade.
			const range = pkg.dependencies?.next;
			expect(range).toBeTruthy();
			const matching = installedVersions('next').filter((v) =>
				satisfies(v, range as string),
			);
			expect(matching).not.toHaveLength(0);
		});

		it('parses versions out of the lockfile TEXT, not from anywhere else', () => {
			// The assertion above is not an independent oracle on its own: both
			// sides of it come from real project files, so an implementation that
			// hardcoded `['16.3.0']` for `next` and never opened the lockfile would
			// satisfy it — the hardcoded answer is, by construction, a version the
			// lockfile holds. Verified: that exact mutant leaves the check GREEN.
			// A synthetic lockfile is the only oracle the real files cannot supply.
			const fixture = [
				'packages:',
				'',
				'  next@99.88.77:',
				'    resolution: {integrity: sha512-fake}',
				'',
				"  '@scope/pkg@1.2.3':",
				'    resolution: {integrity: sha512-fake}',
				'',
				'  next@99.88.78(react@19.2.8):',
				'    resolution: {integrity: sha512-fake}',
				'',
			].join('\n');

			expect(installedVersions('next', fixture).sort()).toEqual([
				'99.88.77',
				'99.88.78',
			]);
			expect(installedVersions('@scope/pkg', fixture)).toEqual(['1.2.3']);
			expect(installedVersions('absent-package', fixture)).toEqual([]);
		});

		it('does not match a package that only appears as a name prefix', () => {
			// `next` must not match `next-auth@...`. Without the `@` boundary the
			// dead-override check would pass for almost any string.
			expect(installedVersions('next')).not.toContain('4.24.15');
		});

		it('returns nothing for a package that is not installed', () => {
			expect(installedVersions('hono')).toHaveLength(0);
		});
	});

	describe('dependentsOf() self-check', () => {
		// Same reasoning as installedVersions' self-check: against the real
		// lockfile, `['@prisma/config']` is satisfiable by a function that returns
		// a hardcoded array and never parses anything. The synthetic source is
		// what makes this an independent oracle.
		const fixture = [
			'snapshots:',
			'',
			"  '@scope/owner@1.0.0':",
			'    dependencies:',
			'      target-pkg: 8.0.1',
			'      other-dep: 1.2.3',
			'',
			'  plain-owner@2.0.0:',
			'    dependencies:',
			'      target-pkg: 8.0.1',
			'',
			'  unrelated@3.0.0(react@19.2.8):',
			'    dependencies:',
			'      other-dep: 1.2.3',
			'',
			'  peer-only@4.0.0:',
			'    resolution: {integrity: sha512-fake}',
			'    peerDependencies:',
			'      target-pkg: ^8.0.0',
			'',
			'  target-pkg@8.0.1: {}',
			'',
		].join('\n');

		it('names every owner whose snapshot declares the dependency', () => {
			expect(dependentsOf('target-pkg', fixture).sort()).toEqual([
				'@scope/owner',
				'plain-owner',
			]);
		});

		it('does not credit an owner that merely sits nearby', () => {
			expect(dependentsOf('other-dep', fixture).sort()).toEqual([
				'@scope/owner',
				'unrelated',
			]);
		});

		it('returns nothing for a dependency nobody declares', () => {
			expect(dependentsOf('absent-package', fixture)).toEqual([]);
		});

		it('does not count a package that only DECLARES it as a peer', () => {
			// peerDependencies entries sit at the same indent 6 as real edges, so
			// without the indent-4 block-kind check `peer-only` reads as a consumer.
			// That would fail the real assertion against a lockfile in which nothing
			// about the override's actual dependent had changed at all.
			expect(dependentsOf('target-pkg', fixture)).not.toContain('peer-only');
		});

		it('does not treat a top-level snapshot entry as its own dependent', () => {
			// `  target-pkg@8.0.1: {}` is a package DEFINITION at indent 2, not a
			// dependency edge at indent 6. Matching it would make every package
			// its own consumer and the real assertion vacuous.
			expect(dependentsOf('target-pkg', fixture)).not.toContain('target-pkg');
		});

		it('does not match a package that only appears as a name prefix', () => {
			// `      deepmerge-ts-extra: 1.0.0` must not satisfy a probe for
			// `deepmerge-ts`, or the consumer assertion could be fooled by a
			// similarly-named package.
			const prefixFixture = [
				'snapshots:',
				'',
				'  someone@1.0.0:',
				'    dependencies:',
				'      target-pkg-extra: 1.0.0',
				'',
			].join('\n');
			expect(dependentsOf('target-pkg', prefixFixture)).toEqual([]);
		});
	});
});
