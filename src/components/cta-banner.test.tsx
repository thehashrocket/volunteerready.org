// @vitest-environment jsdom

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
	CTA_PRIMARY_ACTION,
	CTA_SECONDARY_ACTION,
	CTABanner,
} from './cta-banner';

describe('CTABanner', () => {
	it('renders a plain string heading', () => {
		render(
			<CTABanner
				heading="Ready to ship?"
				description="Get started in minutes."
				actions={<button type="button">Start</button>}
			/>,
		);

		expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
			'Ready to ship?',
		);
	});

	it('renders a ReactNode heading with italic emphasis', () => {
		render(
			<CTABanner
				heading={
					<>
						Ready for your{' '}
						<em className="italic" data-testid="emphasis">
							volunteer team?
						</em>
					</>
				}
				description="Get started in minutes."
				actions={<button type="button">Start</button>}
			/>,
		);

		const heading = screen.getByRole('heading', { level: 2 });
		expect(heading.textContent).toContain('volunteer team?');
		expect(screen.getByTestId('emphasis')).toHaveClass('italic');
	});

	/**
	 * Value: protects=dark-mode legibility of every CTABanner action that uses the
	 * shared constants (13 public pages); fails_when=a hardcoded bg-/text-/border-white
	 * (or a non-primary-foreground colour) is put back into CTA_PRIMARY_ACTION or
	 * CTA_SECONDARY_ACTION; why_new=public-theme-tokens.guard.test.ts only scans
	 * src/app/(public), so a regression inside src/components/cta-banner.tsx slips past
	 * it; seam=none; no_claim=actual rendered contrast in a browser.
	 */
	it.each([
		['CTA_PRIMARY_ACTION', CTA_PRIMARY_ACTION],
		['CTA_SECONDARY_ACTION', CTA_SECONDARY_ACTION],
	])('%s follows the theme via primary-foreground tokens', (_name, classes) => {
		expect(classes).not.toMatch(/\b(?:bg|text|border)-white\b/);
		expect(classes).toMatch(/\bprimary-foreground\b/);
	});

	/**
	 * Value: protects=the dark-mode look of the outlined secondary CTA on the
	 * banner band; fails_when=the outline variant's `dark:bg-input/30` /
	 * `dark:border-input` survive tailwind-merge and paint a grey filled pill
	 * on the green band (the pre-#131 dark-mode bug); seam=none (same merge
	 * Button runs); no_claim=rendered pixels.
	 */
	it('CTA_SECONDARY_ACTION beats the outline variant in dark mode', () => {
		const merged = cn(
			buttonVariants({ variant: 'outline', className: CTA_SECONDARY_ACTION }),
		).split(/\s+/);
		expect(merged).not.toContain('dark:bg-input/30');
		expect(merged).not.toContain('dark:border-input');
		expect(merged).not.toContain('dark:hover:bg-input/50');
		expect(merged).toContain('dark:bg-transparent');
		// Hover keeps the light label; the variant's near-black accent ink
		// would vanish on the green band.
		expect(merged).not.toContain('hover:text-accent-foreground');
		expect(merged).toContain('hover:text-primary-foreground');
	});
});
