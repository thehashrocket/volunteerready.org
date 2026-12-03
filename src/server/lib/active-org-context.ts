import type { Session } from 'next-auth';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/server/auth';
import { resolveActiveOrgId } from '@/server/domain/active-org';
import {
	getImpersonationContext,
	type ImpersonationContext,
} from '@/server/lib/impersonation-context';
import { listMembershipOrgIds } from '@/server/repositories/membershipRepo';

export type ActiveOrgContext = {
	session: Session | null;
	impersonation: ImpersonationContext;
	/** The impersonated target when impersonating, else the session user. */
	effectiveUserId: string | null;
	/** Org ids the effective user belongs to, oldest first. */
	membershipOrgIds: string[];
	activeOrgId: string | null;
	/** Mirrors `impersonation.resolutionFailed`; when true every field above is empty. */
	resolutionFailed: boolean;
};

/**
 * Resolve "which user, which memberships, which org" for a Server Component.
 *
 * The one place this is decided for SSR. `app/(app)/app/layout.tsx` (nav) and
 * `resolveVolunteerRosterFlag()` (route guard, shifts picker) both call it, so
 * the nav cannot show an item whose route then redirects. Each call issues
 * exactly one membership query.
 *
 * SECURITY: fails CLOSED. The `resolutionFailed` check must come FIRST. On a
 * failure `resolveEffectiveUserId` returns `isImpersonating: false` alongside
 * `resolutionFailed: true` (impersonation-context.ts), so the effective-user
 * ternary would take the session branch and yield the REAL ADMIN's id — then
 * resolve memberships, the active org and any feature flag against the
 * admin's own tenant mid-impersonation. On failure this returns no user, no
 * memberships and no org; callers decide what "nothing" means for them.
 */
export async function getActiveOrgContext(): Promise<ActiveOrgContext> {
	const session = await getServerSession(authOptions);
	const impersonation = await getImpersonationContext();

	if (impersonation.resolutionFailed) {
		return {
			session,
			impersonation,
			effectiveUserId: null,
			membershipOrgIds: [],
			activeOrgId: null,
			resolutionFailed: true,
		};
	}

	const effectiveUserId = impersonation.isImpersonating
		? impersonation.effectiveUserId
		: (session?.user?.id ?? null);

	const membershipOrgIds = effectiveUserId
		? await listMembershipOrgIds(effectiveUserId)
		: [];

	// `orgId` is declared on Session in src/types/next-auth.d.ts — no cast needed.
	const activeOrgId = resolveActiveOrgId({
		membershipOrgIds,
		sessionOrgId: session?.orgId ?? null,
		isImpersonating: impersonation.isImpersonating,
	});

	return {
		session,
		impersonation,
		effectiveUserId,
		membershipOrgIds,
		activeOrgId,
		resolutionFailed: false,
	};
}
