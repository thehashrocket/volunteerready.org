import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { AppShell } from '@/components/app/app-shell';
import { FeedbackWidget } from '@/components/app/feedback-widget';
import { ImpersonationBanner } from '@/components/app/impersonation-banner';
import { AuthFeedback } from '@/components/auth-feedback';
import { getActiveOrgContext } from '@/server/lib/active-org-context';
import { listCompaniesForUser } from '@/server/repositories/companyRepo';
import { isRosterEnabledForOrg } from '@/server/services/featureFlagService';

// Routes that are exempt from the no-org redirect guard.
// These pages must be reachable by logged-in users who have no org yet.
const NO_ORG_EXEMPT_PREFIXES = [
	'/app/welcome',
	'/app/onboarding',
	'/app/browse',
	'/app/my-applications',
	'/app/my-shifts',
	'/app/my-skills',
	'/app/my-feedback',
	'/app/profile',
	'/app/admin',
	// Company admins are often not nonprofit-org members; company pages have
	// their own membership guard in company/[companyId]/layout.tsx.
	'/app/company',
];

export default async function AppLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const headersList = await headers();
	const pathname = headersList.get('x-pathname') ?? '';
	const isExempt = NO_ORG_EXEMPT_PREFIXES.some((prefix) =>
		pathname.startsWith(prefix),
	);

	// When impersonating, the effective user is the TARGET, so navigation
	// mirrors their view. Shared with the roster route guard so the nav and the
	// guard resolve the same org. On a failed impersonation lookup it returns no
	// user, memberships or org (fails closed) — see getActiveOrgContext.
	const {
		session,
		impersonation,
		effectiveUserId,
		membershipOrgIds,
		activeOrgId,
		resolutionFailed,
	} = await getActiveOrgContext();
	const hasOrg = membershipOrgIds.length > 0;

	// hasCompany: when impersonating, query the target's memberships.
	let hasCompany = false;
	let companyId: string | null = null;
	if (impersonation.isImpersonating && effectiveUserId) {
		const memberships = await listCompaniesForUser(effectiveUserId);
		hasCompany = memberships.length > 0;
		// A single membership resolves directly, same as before. 2+ leaves
		// companyId null so AppSidebar's getCompanyNav() falls back to the
		// bare /app/company picker instead of guessing one — there's no
		// session token for an impersonated target to persist a "current
		// company" choice into.
		companyId = memberships.length === 1 ? memberships[0].company.id : null;
	} else if (!resolutionFailed) {
		// Not on a failed impersonation lookup: the session is the real admin's,
		// so its company would put the admin's own tenant in the nav mid-
		// impersonation. Leave hasCompany false and companyId null (#157).
		const sessionExt = session as
			| (typeof session & { companyId?: string | null })
			| null;
		hasCompany = !!sessionExt?.companyId;
		companyId = sessionExt?.companyId ?? null;
	}

	// /app itself is exempt — the volunteer dashboard renders for non-org users.
	// A user who already has a company (but no org) is sent to their company
	// page instead of onboarding — they've already onboarded, just not as a
	// nonprofit org, so /app/welcome would feel like starting over.
	//
	// Not on a failed impersonation lookup: hasOrg is false there because the
	// context withheld every org, not because the user has none, and sending an
	// admin to onboarding for a transient error would be wrong. The shell still
	// renders with the minimal (no-org) nav, and each page enforces its own access.
	if (!isExempt && pathname !== '/app' && !hasOrg && !resolutionFailed) {
		redirect(hasCompany ? '/app/company' : '/app/welcome');
	}

	// Resolve the roster flag server-side so the nav item never flashes in and
	// then disappears. Following the hasOrg/hasCompany idiom rather than adding a
	// client query. Note this only hides NAV — the route itself is closed
	// independently in volunteers/layout.tsx, because hiding a link is cosmetic.
	// activeOrgId is null on a failed impersonation lookup, so this is false
	// rather than the real admin's own org's flag (#157).
	const hasVolunteerRoster = activeOrgId
		? await isRosterEnabledForOrg(activeOrgId)
		: false;

	return (
		<>
			{impersonation.isImpersonating && impersonation.expiresAt ? (
				<ImpersonationBanner
					targetEmail={impersonation.targetUser?.email ?? null}
					targetName={impersonation.targetUser?.name ?? null}
					expiresAt={impersonation.expiresAt.toISOString()}
				/>
			) : null}
			<AppShell
				hasOrg={hasOrg}
				hasCompany={hasCompany}
				companyId={companyId}
				hasVolunteerRoster={hasVolunteerRoster}
			>
				<AuthFeedback />
				{children}
				<FeedbackWidget />
			</AppShell>
		</>
	);
}
