import { getActiveOrgContext } from '@/server/lib/active-org-context';
import { isRosterEnabledForOrg } from '@/server/services/featureFlagService';

/**
 * Resolve `staff_created_volunteers` for the org the current request is acting
 * as, for Server Components.
 *
 * There is no client read path for feature flags, and adding one for this would
 * flash the gated surfaces in after hydration and then remove them — which T16's
 * verify step explicitly forbids. So every gated surface resolves the flag on
 * the server and passes a boolean down, or redirects.
 *
 * Two consumers with different needs: `volunteers/layout.tsx` closes its whole
 * route on `false`, and `shifts/page.tsx` renders normally but withholds the
 * assign picker. The nav in `app/(app)/app/layout.tsx` calls
 * `getActiveOrgContext()` directly, because it also needs `membershipOrgIds`
 * for its `hasOrg` guard; all three share that one resolution, including its
 * fail-closed handling of a failed impersonation lookup.
 *
 * SECURITY: fails CLOSED — no org (including on `resolutionFailed`, see
 * `getActiveOrgContext`) means `enabled: false`.
 */
export async function resolveVolunteerRosterFlag(): Promise<{
	orgId: string | null;
	enabled: boolean;
}> {
	const { activeOrgId } = await getActiveOrgContext();
	if (!activeOrgId) return { orgId: null, enabled: false };
	return {
		orgId: activeOrgId,
		enabled: await isRosterEnabledForOrg(activeOrgId),
	};
}
