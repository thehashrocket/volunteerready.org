import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * Public pages expose the theme toggle (`PublicHeader` → `ThemeToggle`), so
 * every surface on them has to follow the theme. Dark mode there is carried by
 * tokens; a hardcoded `bg-white`/`text-white`/`border-white` does not flip and
 * is a per-page regression risk (#131). On the `CTABanner` band use
 * `CTA_PRIMARY_ACTION`/`CTA_SECONDARY_ACTION` from `@/components/cta-banner`;
 * elsewhere use `primary-foreground`, `background`, `card` and friends.
 */

const PUBLIC_DIR = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.dirname(PUBLIC_DIR);

// Public pages that live outside the (public) group: /apply/** (incl. the
// /apply/refer marketing page with its own CTABanner). /login is deliberately
// absent: its brand panel is a fixed dark surface, not a themed one.
const SCAN_ROOTS = [PUBLIC_DIR, path.join(APP_DIR, 'apply')];

const HARDCODED_WHITE = /\b(?:bg|text|border)-white\b/;

function stripComments(source: string): string {
	// Keep newlines so reported line numbers still point at real code.
	const keepLines = (m: string) => '\n'.repeat((m.match(/\n/g) ?? []).length);
	return source
		.replace(/^\s*\/\/.*$/gm, '')
		.replace(/\{\/\*[\s\S]*?\*\/\}/g, keepLines)
		.replace(/\/\*[\s\S]*?\*\//g, keepLines);
}

function pageFiles(dir: string, acc: string[] = []): string[] {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			pageFiles(full, acc);
		} else if (/\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name)) {
			acc.push(full);
		}
	}
	return acc;
}

describe('public pages use theme tokens, not hardcoded white', () => {
	it('the pattern catches every hardcoded-white spelling and spares tokens', () => {
		for (const bad of [
			'bg-white',
			'text-white',
			'border-white/30',
			'hover:bg-white/90',
		]) {
			expect(HARDCODED_WHITE.test(bad), bad).toBe(true);
		}
		for (const ok of [
			'bg-primary-foreground',
			'text-primary-foreground',
			'whitespace-nowrap',
		]) {
			expect(HARDCODED_WHITE.test(ok), ok).toBe(false);
		}
	});

	it('finds the public page tree (guards against a vacuous pass)', () => {
		expect(pageFiles(PUBLIC_DIR).length).toBeGreaterThan(10);
		expect(pageFiles(path.join(APP_DIR, 'apply')).length).toBeGreaterThan(2);
	});

	it('no public page hardcodes white', () => {
		const violations: string[] = [];
		for (const file of SCAN_ROOTS.flatMap((root) => pageFiles(root))) {
			const lines = stripComments(readFileSync(file, 'utf8')).split('\n');
			lines.forEach((line, i) => {
				if (HARDCODED_WHITE.test(line)) {
					violations.push(
						`${path.relative(APP_DIR, file)}:${i + 1}: ${line.trim()}`,
					);
				}
			});
		}
		expect(violations).toEqual([]);
	});
});
