import {
	Award,
	Building2,
	CalendarDays,
	ClipboardList,
	Clock,
	HandHeart,
	Shield,
	Users,
} from 'lucide-react';
import type { Metadata } from 'next';
import { CTABanner } from '@/components/cta-banner';
import { Eyebrow } from '@/components/eyebrow';
import { FaqSection } from '@/components/faq-section';
import { JsonLdBreadcrumb } from '@/components/json-ld-breadcrumb';
import { PublicHero } from '@/components/public-hero';
import { ScreenshotSection } from '@/components/screenshot-section';
import { TrackedLink } from '@/components/tracked-link';
import { Button } from '@/components/ui/button';
import { FOUNDER_BOOKING_URL } from '@/lib/constants';
import { MARKETING_SCREENSHOTS } from '@/lib/marketing-screenshots';

export const revalidate = 3600;

export const metadata: Metadata = {
	title: 'For Nonprofits — VolunteerReady',
	description:
		'Meet your grant and insurer requirements. Screen applicants, run FCRA-compliant background checks, track credentials, and document volunteer hours for funder reporting — all in one platform.',
	openGraph: {
		title: 'For Nonprofits — VolunteerReady',
		description:
			'Meet your grant and insurer requirements. Screen applicants, run FCRA-compliant background checks, track credentials, and document volunteer hours for funder reporting — all in one platform.',
		images: ['/api/og/page/for-nonprofits'],
	},
};

const features = [
	{
		icon: ClipboardList,
		heading: 'Smart screening with auto-pass/fail rules',
		body: 'Build custom screening questionnaires. VolunteerReady evaluates answers against your rules and surfaces qualified candidates automatically — so you spend time on the right applicants.',
	},
	{
		icon: Shield,
		heading: 'FCRA-compliant background checks',
		body: 'Checkr & Sterling-powered screening built in — not bolted on. Full adverse action workflow, encrypted tokens, and audit trails. Protect your organization and the people you serve.',
	},
	{
		icon: CalendarDays,
		heading: 'Shift scheduling and attendance',
		body: 'Create shifts, set capacity, let volunteers sign up directly. Track who showed up and mark attendance with one click. No more coordinating via group texts.',
	},
	{
		icon: Award,
		heading: 'Issue portable credentials',
		body: 'Grant verified badges for background checks, orientation, training, and ID verification. Expiration dates flag re-screening before coverage lapses.',
	},
	{
		icon: Users,
		heading: 'Audit-ready documentation',
		body: "Every approval, rejection, and credential change is logged with timestamps and attribution. If a funder, insurer, or regulator ever asks for documentation, you'll have it — instantly.",
	},
];

const outcomes = [
	{
		icon: Clock,
		heading: 'Hours saved',
		body: "Automated screening and online scheduling eliminate the back-and-forth that eats your staff's time.",
	},
	{
		icon: HandHeart,
		heading: 'Fewer no-shows',
		body: 'Volunteers sign up for their own shifts, get a reminder before each one, and check in at the door, so you can see who is coming and who showed up.',
	},
	{
		icon: Shield,
		heading: 'Grant-ready reports',
		body: 'Volunteer hours, headcount, and credential status stay current as volunteers check in, and your roster exports to CSV. No more compiling from sign-in sheets the week before a funder report is due.',
	},
];

const nonprofitFaqs = [
	{
		question: 'How long does setup take?',
		answer:
			'I set it up with you. On a short call we create your organization, customize your screening questions, and invite your team.',
	},
	{
		question: 'Can I customize screening questions?',
		answer:
			'Yes. Build custom questionnaires with multiple question types and auto-pass/fail rules. Tailor screening criteria to your organization\u2019s specific needs.',
	},
	{
		question: 'How do background checks work?',
		answer:
			'Connect your Checkr or Sterling account and run checks directly from the platform. We handle the full FCRA compliance workflow — pre-adverse action notices, waiting periods, and final letters.',
	},
	{
		question: 'Is there a free plan for small nonprofits?',
		answer:
			'Yes, and it is not a crippled trial. Free covers the whole day-to-day workflow: unlimited volunteers, opportunities and team members, custom screening questions, shift scheduling and attendance, skill-based matching, portable credentials, and CSV export of your roster. Paid plans add reusable shift templates, background checks, and advanced analytics — capability, never headcount. (Corporate ESG reporting is a separate company account, for employers sponsoring employee volunteering.)',
	},
	{
		question: 'How does shift scheduling work?',
		answer:
			'Create shifts with dates, times, and capacity limits. Volunteers browse and sign up directly. Track attendance with one-click check-in — no more spreadsheets or group texts.',
	},
	{
		question: 'Can volunteers apply from their phone?',
		answer:
			'Absolutely. The entire apply flow — screening form and status tracking — works on any device. Volunteers can even install VolunteerReady as a mobile app.',
	},
	{
		question:
			'Our grant requires us to track volunteer background checks and hours — does VolunteerReady help with that?',
		answer:
			'Yes — this is exactly what VolunteerReady is built for. Background check records, credential status, and volunteer hours are tracked automatically and can be exported for funder reports at any time. Your documentation is always current, not compiled at the last minute.',
	},
];

export default async function ForNonprofitsPage() {
	return (
		<div className="flex flex-col">
			<JsonLdBreadcrumb
				items={[
					{ label: 'Home', href: '/' },
					{ label: 'For Nonprofits', href: '/for/nonprofits' },
				]}
			/>
			<PublicHero
				eyebrow="For Nonprofits"
				heading={
					<>
						Your mission is too important to manage{' '}
						<em className="italic text-primary">from a spreadsheet.</em>
					</>
				}
				description="If your grant requires it, your funder expects it, or your insurer mandates it — VolunteerReady handles the screening, documentation, and reporting so you're always ready to show your work."
				actions={
					<>
						<Button asChild size="lg" className="rounded-full px-8">
							<TrackedLink
								href={FOUNDER_BOOKING_URL}
								eventLabel="Book a setup call (hero)"
								eventPage="for-nonprofits"
							>
								<Building2 className="h-4 w-4" />
								Book a setup call
							</TrackedLink>
						</Button>
						<Button
							asChild
							variant="outline"
							size="lg"
							className="rounded-full px-8"
						>
							<TrackedLink
								href="/how-it-works"
								eventLabel="See how it works"
								eventPage="for-nonprofits"
							>
								See how it works
							</TrackedLink>
						</Button>
					</>
				}
				side={{
					label: 'Audit-ready by default',
					note: (
						<>
							Every screening decision, shift, and credential{' '}
							<em className="italic">timestamped and exportable</em> — for the
							funder, the insurer, the board, the next audit.
						</>
					),
				}}
			/>

			{/* ── Platform stats ── */}

			{/* ── Pain acknowledgment ── */}
			<section className="bg-muted px-4 py-14 md:py-20">
				<div className="mx-auto max-w-2xl">
					<Eyebrow tone="primary" className="mb-4">
						We've heard the stories
					</Eyebrow>
					<h2 className="font-display mb-6 text-[32px] font-bold text-foreground [text-wrap:balance]">
						The quiet crisis in volunteer management.
					</h2>
					<p className="leading-relaxed text-muted-foreground">
						Volunteers who sign up and never show. Application emails buried in
						a shared inbox. Staff spending half their week on coordination that
						should take minutes. New volunteers who weren't properly screened,
						creating risk for your organization and the people you serve.
					</p>
					<p className="mt-4 leading-relaxed text-muted-foreground">
						Or you have a grant that requires volunteer background checks and
						you're tracking clearances on a spreadsheet — knowing that if your
						funder ever asks for documentation, you'd be scrambling to pull it
						together.
					</p>
					<p className="mt-4 font-medium leading-relaxed text-foreground">
						You didn't start a nonprofit to manage logistics. VolunteerReady
						handles it — so you can focus on the work that only you can do.
					</p>
				</div>
			</section>

			{/* ── Features ── */}
			<section className="mx-auto w-full max-w-4xl px-4 py-20">
				<h2 className="font-display mb-3 text-[32px] font-bold text-foreground [text-wrap:balance]">
					Built for the way nonprofits actually work
				</h2>
				<p className="mb-12 text-muted-foreground">
					Everything from intake to compliance — without switching tools.
				</p>
				<div className="flex flex-col divide-y divide-border/60">
					{features.map((f) => {
						const Icon = f.icon;
						return (
							<div
								key={f.heading}
								className="flex gap-5 py-6 first:pt-0 last:pb-0"
							>
								<div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
									<Icon className="h-5 w-5 text-primary" />
								</div>
								<div>
									<p className="mb-1 text-[17px] font-semibold text-foreground">
										{f.heading}
									</p>
									<p className="text-sm leading-relaxed text-muted-foreground">
										{f.body}
									</p>
								</div>
							</div>
						);
					})}
				</div>
			</section>

			{/* ── Screenshot ── */}
			{/* Marker coordinates are % of the 1280×720 capture — recapture via
			    `pnpm screenshots` before adjusting (e2e/capture-scenarios.ts) */}
			<ScreenshotSection
				src={MARKETING_SCREENSHOTS.applicationsQueue.src}
				darkSrc={MARKETING_SCREENSHOTS.applicationsQueue.darkSrc}
				alt="VolunteerReady application queue showing pending, approved, and rejected applications with timestamps"
				caption="Your application queue — always current, always exportable."
				sectionBg="sand"
				containerBg="white"
				annotations={[
					{
						x: 72.7,
						y: 45.8,
						label:
							'Every application carries its status — approved, submitted, in review, or rejected.',
					},
					{
						x: 80.5,
						y: 45.8,
						label:
							'Background-check results land on the application automatically: pass, fail, or needs review.',
					},
					{
						x: 89.2,
						y: 76.4,
						label:
							'Flagged screener answers surface here before anyone gets approved.',
					},
				]}
			/>

			{/* ── Outcomes ── */}
			<section className="bg-background px-4 py-20">
				<div className="mx-auto max-w-3xl">
					<h2 className="font-display mb-10 text-center text-[32px] font-bold text-foreground [text-wrap:balance]">
						What you get back
					</h2>
					<div className="grid gap-10 sm:grid-cols-3">
						{outcomes.map((o) => {
							const Icon = o.icon;
							return (
								<div key={o.heading}>
									<div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
										<Icon className="h-5 w-5 text-primary" />
									</div>
									<h3 className="mb-1 font-semibold text-foreground [text-wrap:balance]">
										{o.heading}
									</h3>
									<p className="text-sm leading-relaxed text-muted-foreground">
										{o.body}
									</p>
								</div>
							);
						})}
					</div>
				</div>
			</section>

			{/* ── FAQ ── */}
			<section className="px-4 py-20">
				<FaqSection faqs={nonprofitFaqs} />
			</section>

			<CTABanner
				icon={Building2}
				heading={
					<>
						Ready to build your <em className="italic">volunteer team?</em>
					</>
				}
				description="Set up your organization in minutes. No contract, no credit card required to get started."
				actions={
					<>
						<Button
							asChild
							size="lg"
							className="rounded-full bg-white px-8 text-primary hover:bg-white/90"
						>
							<TrackedLink
								href={FOUNDER_BOOKING_URL}
								eventLabel="Book a setup call (bottom CTA)"
								eventPage="for-nonprofits"
							>
								Book a setup call
							</TrackedLink>
						</Button>
						<Button
							asChild
							size="lg"
							variant="outline"
							className="rounded-full border-white/30 bg-transparent px-8 text-white hover:bg-white/10"
						>
							<TrackedLink
								href="/pricing"
								eventLabel="See pricing (bottom CTA)"
								eventPage="for-nonprofits"
							>
								See pricing
							</TrackedLink>
						</Button>
					</>
				}
			/>
		</div>
	);
}
