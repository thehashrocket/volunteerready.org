import { describe, expect, it } from 'vitest';
import type { PlanTier } from '@/prisma/generated/client';
import { getPlanFeatures, getPlanLimits } from '@/server/domain/billing';
import { TIER_META } from '../../pricing/page';

/**
 * `/for/coordinators` restates tier facts in prose ("What it costs"). Prose is
 * where the v0.41 claims audit found the damage, so every plan claim that
 * section makes is listed here and bound to `PLAN_FEATURES` / `TIER_META`.
 * If a gate moves or a price changes, this goes red and the paragraph gets
 * rewritten, instead of quietly lying to the coordinators it was written for.
 *
 * Keep this list in step with the "What it costs" section of `page.tsx`.
 */
const CLAIMED_TIER: { label: string; tier: PlanTier }[] = [
	{ label: 'Custom screening forms', tier: 'FREE' },
	{ label: 'Shift scheduling & attendance', tier: 'FREE' },
	{ label: 'Portable volunteer credentials', tier: 'FREE' },
	{ label: 'Volunteer roster CSV export', tier: 'FREE' },
	{ label: 'Audit logging', tier: 'FREE' },
	{ label: 'Role-based access control', tier: 'FREE' },
	{ label: 'Reusable shift templates', tier: 'STARTER' },
	{ label: 'FCRA-compliant background checks', tier: 'PRO' },
	{ label: 'Advanced analytics dashboard', tier: 'PRO' },
];

const TIER_BELOW: Partial<Record<PlanTier, PlanTier>> = {
	STARTER: 'FREE',
	PRO: 'STARTER',
};

function included(label: string, tier: PlanTier): boolean | undefined {
	return getPlanFeatures(tier).find((f) => f.label === label)?.included;
}

describe('/for/coordinators "What it costs" agrees with the plan gates', () => {
	it.each(CLAIMED_TIER)(
		'$label is first available on $tier',
		({ label, tier }) => {
			expect(included(label, tier), `${label} on ${tier}`).toBe(true);
			const below = TIER_BELOW[tier];
			if (below) {
				expect(
					included(label, below),
					`${label} is now on ${below}; the page says it is a ${tier} add-on`,
				).toBe(false);
			}
		},
	);

	it('Free still has no usage caps beyond shift templates', () => {
		// "no limits on volunteers, opportunities or team members": PlanLimits
		// carries no headcount field, so the only Free limit is templates.
		expect(Object.keys(getPlanLimits('FREE')).sort()).toEqual([
			'canBackgroundChecks',
			'maxShiftTemplates',
		]);
	});

	it('quotes the prices the pricing page charges', () => {
		expect(TIER_META.STARTER.price).toBe('$49');
		expect(TIER_META.PRO.price).toBe('$149');
	});
});
