import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { TIER_META } from './page';

/**
 * Every monthly price a public page quotes must be a real tier price.
 *
 * Marketing pages restate prices in prose, and prose is where they rot: the
 * /screening title and its OG card advertised "$29/mo" and the animal-shelters
 * FAQ said paid plans start "at $29/month" long after the tiers became $49 and
 * $149, sending a shelter to a checkout that charged five times the quoted price.
 * This scans the public source for "$N/mo", "$N/month", "$N a month" and
 * "$N per month" and fails on any amount TIER_META does not charge.
 */
const SCAN_DIRS = ['src/app/(public)', 'src/lib', 'src/components'];
const PRICE = /\$(\d[\d,]*)\s*(?:\/\s*mo(?:nth)?\b|a month|per month)/g;

function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const full = path.join(dir, name);
		if (statSync(full).isDirectory()) return sourceFiles(full);
		return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
	});
}

describe('public pages quote only real plan prices', () => {
	const allowed = new Set(Object.values(TIER_META).map((t) => t.price));

	const quoted = SCAN_DIRS.flatMap((dir) =>
		sourceFiles(path.join(process.cwd(), dir)).flatMap((file) => {
			// JSX wraps long lines, so "$149" and "a month" can sit on two lines.
			const text = readFileSync(file, 'utf8').replace(/\s+/g, ' ');
			return [...text.matchAll(PRICE)].map((m) => ({
				file: path.relative(process.cwd(), file),
				price: `$${m[1]}`,
			}));
		}),
	);

	it('finds the prices it is meant to guard', () => {
		// A regex that silently matches nothing would pass the check below.
		expect(quoted.length).toBeGreaterThan(0);
	});

	it.each(quoted)('$price in $file is a TIER_META price', ({ price }) => {
		expect(allowed.has(price), `${price} is not a plan price`).toBe(true);
	});
});
