import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	formatMonthlyPrice,
	PLAN_MONTHLY_PRICE_USD,
} from '@/server/domain/billing';
import { TIER_META } from './page';

/**
 * Every monthly price the app quotes must be a real plan price.
 *
 * Marketing pages restate prices in prose, and prose is where they rot: the
 * /screening title and its OG card advertised "$29/mo" and the animal-shelters
 * FAQ said paid plans start "at $29/month" long after the tiers became $49 and
 * $149, sending a shelter to a checkout that charged five times the quoted price.
 *
 * Two shapes are checked across the app, components and lib source:
 * - quoted prose: "$N/mo", "$N/month", "$N a month", "$N per month";
 * - numeric price constants (`const MONTHLY_PRICE = 29`). The /screening cost
 *   calculator built its "$29/mo" from one of these, so the prose check could
 *   not see it and the stale price shipped. Components should read
 *   `PLAN_MONTHLY_PRICE_USD` instead of declaring their own number.
 */
const SCAN_DIRS = ['src/app', 'src/lib', 'src/components'];
const PRICE = /\$(\d[\d,]*)\s*(?:\/\s*mo(?:nth)?\b|a month|per month)/g;
const PRICE_CONSTANT = /\bconst\s+([A-Z_]*PRICE[A-Z_]*)\s*=\s*(\d+)\b/g;

function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const full = path.join(dir, name);
		if (statSync(full).isDirectory()) return sourceFiles(full);
		return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
	});
}

const files = SCAN_DIRS.flatMap((dir) =>
	sourceFiles(path.join(process.cwd(), dir)).map((file) => ({
		file: path.relative(process.cwd(), file),
		// JSX wraps long lines, so "$149" and "a month" can sit on two lines.
		text: readFileSync(file, 'utf8').replace(/\s+/g, ' '),
	})),
);

const planPrices = new Set(Object.values(PLAN_MONTHLY_PRICE_USD));

describe('the app quotes only real plan prices', () => {
	const allowed = new Set(Object.values(TIER_META).map((t) => t.price));

	const quoted = files.flatMap(({ file, text }) =>
		[...text.matchAll(PRICE)].map((m) => ({ file, price: `$${m[1]}` })),
	);

	it('pricing cards show the domain prices', () => {
		for (const tier of ['FREE', 'STARTER', 'PRO'] as const) {
			expect(TIER_META[tier].price).toBe(formatMonthlyPrice(tier));
		}
	});

	it('finds the prices it is meant to guard', () => {
		// A regex that silently matches nothing would pass the check below.
		expect(quoted.length).toBeGreaterThan(0);
	});

	it.each(quoted)('$price in $file is a plan price', ({ price }) => {
		expect(allowed.has(price), `${price} is not a plan price`).toBe(true);
	});

	const constants = files.flatMap(({ file, text }) =>
		[...text.matchAll(PRICE_CONSTANT)].map((m) => ({
			file,
			name: m[1],
			value: Number(m[2]),
		})),
	);

	it.each(
		constants.length > 0 ? constants : [{ file: '(none)', name: '', value: 0 }],
	)('price constant $name in $file is a plan price', ({ name, value }) => {
		if (!name) return;
		expect(
			planPrices.has(value),
			`${name} = ${value} is not a plan price`,
		).toBe(true);
	});
});
