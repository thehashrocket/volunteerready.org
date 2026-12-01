import { CalendarCheck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { CTABanner } from '@/components/cta-banner';
import { JsonLdBreadcrumb } from '@/components/json-ld-breadcrumb';
import { PublicHero } from '@/components/public-hero';
import { TrackedLink } from '@/components/tracked-link';
import { Button } from '@/components/ui/button';
import { BASE_URL, FOUNDER_BOOKING_URL } from '@/lib/constants';

export const revalidate = 3600;

const DESCRIPTION =
	'Screening, shift scheduling, check-in and volunteer hours in one place, for the person who runs the volunteer program day to day.';

export const metadata: Metadata = {
	title: 'For Volunteer Coordinators | VolunteerReady',
	description: DESCRIPTION,
	openGraph: {
		title: 'For Volunteer Coordinators | VolunteerReady',
		description: DESCRIPTION,
		url: `${BASE_URL}/for/coordinators`,
		images: ['/api/og/page/for-coordinators'],
	},
	alternates: {
		canonical: `${BASE_URL}/for/coordinators`,
	},
};

/** Where "Start free" lands: sign in, then create the organization. */
const START_FREE_HREF = '/login?callbackUrl=/app/onboarding';

const inlineLink =
	'font-medium text-primary underline underline-offset-4 hover:text-primary/80';

/**
 * Approved copy (Notion, Nov 29). Every plan claim in "What it costs" is pinned
 * to `PLAN_FEATURES` by `page.test.ts`, so a tier change fails the
 * build instead of leaving this page out of date.
 *
 * Two deliberate deviations from the approved draft, both in "Hours": it says
 * coordinators can pull the total up, not export it (the roster CSV carries
 * shifts attended, not hours), and it says "how many hours your volunteers have
 * served", not "this year's total" (the impact report shows a lifetime total
 * with no date filter). Either original wording promised something Free does
 * not do.
 */
const sections: { heading: string; body: ReactNode }[] = [
	{
		heading: 'Screening',
		body: (
			<>
				<p>
					Build a screening form with your program&apos;s own questions. Answers
					and clearance status stay on each volunteer&apos;s record, so checking
					whether someone is cleared doesn&apos;t mean searching your inbox.
					Credential expiration dates flag re-screening before coverage lapses.
				</p>
				<p>
					VolunteerReady tracks screening and clearance information; it
					doesn&apos;t run or replace Live Scan.
				</p>
			</>
		),
	},
	{
		heading: 'Scheduling and attendance',
		body: (
			<p>
				Create shifts, set capacity and let volunteers sign up for the times
				they can make. On the day, check people in at the door with a QR code
				instead of a clipboard.
			</p>
		),
	},
	{
		heading: 'Hours',
		body: (
			<p>
				Attendance becomes recorded hours on each volunteer&apos;s record. When
				your board, a funder or a school asks how many hours your volunteers
				have served, you can pull up the total in VolunteerReady.
			</p>
		),
	},
	{
		heading: 'Credentials that carry over',
		body: (
			<p>
				Volunteers earn verified badges for things like a cleared background
				check, completed training and orientation. Those badges travel with them
				to other organizations on VolunteerReady, so a volunteer who&apos;s
				already been screened isn&apos;t starting from zero with you. Their
				hours and applications stay with each organization.
			</p>
		),
	},
	{
		heading: "Who it's for",
		body: (
			<p>
				Programs that screen volunteers and report their hours: youth programs,
				CASA, mentoring, animal shelters and rescues, food banks. If what you
				use now works, keep using it.
			</p>
		),
	},
	{
		heading: 'What it costs',
		body: (
			<>
				<p>
					The free plan has no limits on volunteers, opportunities or team
					members. It includes screening forms, shift scheduling and attendance,
					portable credentials, a roster CSV export, an audit log and role-based
					access. No credit card.
				</p>
				<p>
					Starter is $49 a month and adds reusable shift templates. Pro is $149
					a month and adds background checks through Checkr or Sterling, where
					you pay only the provider&apos;s per-check cost, plus an advanced
					analytics dashboard.{' '}
					<Link href="/pricing" className={inlineLink}>
						See full pricing →
					</Link>
				</p>
			</>
		),
	},
	{
		heading: 'Getting started',
		body: (
			<p>
				I&apos;m Jason Shultz, and I built VolunteerReady. I&apos;ll help you
				set up your first opportunity and screening form, or walk you through a
				20-minute demo using your own program as the example. If you&apos;re
				looking at this for your whole organization,{' '}
				<Link href="/for/nonprofits" className={inlineLink}>
					the nonprofit overview
				</Link>{' '}
				covers the rest.
			</p>
		),
	},
];

function Actions({ placement }: { placement: 'hero' | 'bottom' }) {
	const onBanner = placement === 'bottom';
	return (
		<>
			<Button
				asChild
				size="lg"
				className={
					onBanner
						? 'rounded-full bg-white px-8 text-primary hover:bg-white/90'
						: 'rounded-full px-8'
				}
			>
				<TrackedLink
					href={START_FREE_HREF}
					eventLabel={`Start free (${placement})`}
					eventPage="for-coordinators"
				>
					Start free
				</TrackedLink>
			</Button>
			<Button
				asChild
				variant="outline"
				size="lg"
				className={
					onBanner
						? 'rounded-full border-white/30 bg-transparent px-8 text-white hover:bg-white/10'
						: 'rounded-full px-8'
				}
			>
				<TrackedLink
					href={FOUNDER_BOOKING_URL}
					eventLabel={`Book a 20-minute demo (${placement})`}
					eventPage="for-coordinators"
				>
					<CalendarCheck className="h-4 w-4" />
					Book a 20-minute demo
				</TrackedLink>
			</Button>
		</>
	);
}

export default function ForCoordinatorsPage() {
	return (
		<div className="flex flex-col">
			<JsonLdBreadcrumb
				items={[
					{ label: 'Home', href: '/' },
					{ label: 'For', href: '/for' },
					{ label: 'For Volunteer Coordinators', href: '/for/coordinators' },
				]}
			/>
			<PublicHero
				eyebrow="For volunteer coordinators"
				heading={
					<>
						Screening, schedules and hours,{' '}
						<em className="italic text-primary">in one place.</em>
					</>
				}
				description="Once a volunteer says yes, someone has to screen them, schedule them, check them in and keep track of their hours. Usually that's the coordinator, working from a mix of forms, email, sign-in sheets and spreadsheets. VolunteerReady puts those pieces in one place."
				actions={<Actions placement="hero" />}
			/>

			<section className="px-4 py-20">
				<div className="mx-auto flex max-w-2xl flex-col divide-y divide-border/60">
					{sections.map((s) => (
						<div key={s.heading} className="py-8 first:pt-0 last:pb-0">
							<h2 className="font-display mb-3 text-2xl font-bold text-foreground [text-wrap:balance]">
								{s.heading}
							</h2>
							<div className="space-y-4 leading-relaxed text-muted-foreground">
								{s.body}
							</div>
						</div>
					))}
				</div>
			</section>

			<CTABanner
				icon={CalendarCheck}
				heading={
					<>
						Set up your first opportunity <em className="italic">with me.</em>
					</>
				}
				description="Free to start, no credit card. Bring your own screening questions and we'll build the form together."
				actions={<Actions placement="bottom" />}
			/>
		</div>
	);
}
