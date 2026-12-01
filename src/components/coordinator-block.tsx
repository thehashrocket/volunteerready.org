import { ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { Eyebrow } from '@/components/eyebrow';

/**
 * County landing-page pointer to `/for/coordinators` (approved copy, Nov 29).
 * Rendered by `/locations/[slug]` when the location sets `coordinatorBlock`.
 */
export function CoordinatorBlock({ county }: { county: string }) {
	return (
		<section className="px-4 py-16" aria-labelledby="coordinator-block-heading">
			<div className="mx-auto max-w-2xl border-l-2 border-primary/30 pl-6">
				<Eyebrow tone="primary" className="mb-3">
					Volunteer coordinators
				</Eyebrow>
				<h2
					id="coordinator-block-heading"
					className="font-display mb-3 text-2xl font-bold text-foreground [text-wrap:balance]"
				>
					For volunteer coordinators in {county}
				</h2>
				<p className="mb-4 leading-relaxed text-muted-foreground">
					VolunteerReady keeps screening, schedules, attendance and volunteer
					hours in one place, so the numbers are ready when your board or a
					funder asks.
				</p>
				<Link
					href="/for/coordinators"
					className="inline-flex items-center gap-1.5 font-medium text-primary underline-offset-4 hover:underline"
				>
					See how it works
					<ArrowRight className="h-4 w-4" aria-hidden="true" />
				</Link>
			</div>
		</section>
	);
}
