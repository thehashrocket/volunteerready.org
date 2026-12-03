// @vitest-environment jsdom

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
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
});
