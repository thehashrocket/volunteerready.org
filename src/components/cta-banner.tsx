import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/**
 * Button classes for actions on the banner's `bg-primary` band. Tokens, not
 * `bg-white`/`text-white`, so they follow the theme like the band itself (#131).
 * Pill radius is the DESIGN.md marketing-CTA exception (#132).
 */
export const CTA_PRIMARY_ACTION =
	'rounded-full bg-primary-foreground px-8 text-primary hover:bg-primary-foreground/90';
// The `dark:`/`hover:text-` repeats are required: the outline variant carries
// `dark:bg-input/30 dark:border-input` and `hover:text-accent-foreground`,
// which tailwind-merge keeps beside our classes: without these, dark mode
// shows a grey filled pill and hover turns the label near-black.
export const CTA_SECONDARY_ACTION =
	'rounded-full border-primary-foreground/30 bg-transparent px-8 text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground dark:border-primary-foreground/30 dark:bg-transparent dark:hover:bg-primary-foreground/10';

type CTABannerProps = {
	icon?: LucideIcon;
	heading: ReactNode;
	description: string;
	actions: ReactNode;
};

export function CTABanner({
	icon: Icon,
	heading,
	description,
	actions,
}: CTABannerProps) {
	return (
		<section className="relative overflow-hidden bg-primary px-4 py-16 text-primary-foreground sm:py-20">
			<div
				className="pointer-events-none absolute inset-0"
				style={{
					background:
						'radial-gradient(ellipse at 20% 0%, rgba(196, 168, 130, 0.14) 0%, transparent 50%)',
				}}
				aria-hidden
			/>
			<div className="relative mx-auto grid max-w-[1040px] grid-cols-1 gap-6 text-left md:grid-cols-[7fr_5fr] md:items-end md:gap-12">
				<div className="max-w-[560px]">
					{Icon && <Icon className="mb-4 h-8 w-8 text-primary-foreground/70" />}
					<h2 className="font-display mb-3 text-2xl font-bold leading-tight [text-wrap:balance] sm:text-[32px]">
						{heading}
					</h2>
					<p className="max-w-[520px] text-primary-foreground/75">
						{description}
					</p>
				</div>
				<div className="flex flex-wrap items-center justify-start gap-3 md:pb-1">
					{actions}
				</div>
			</div>
		</section>
	);
}
