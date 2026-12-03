// Value: protects=the volunteers route guard / shifts picker resolve the roster flag against the effective user's org and fail closed on a failed impersonation lookup;
// fails_when=roster-flag stops going through getActiveOrgContext (e.g. re-inlines the session ternary) or evaluates the flag with no org;
// why_new=no test covered resolveVolunteerRosterFlag; the #157 tests cover the nav layout and getActiveOrgContext, not the route guard's composition;
// seam=none; no_claim=real flag storage and Prisma (featureFlagService, membershipRepo, session and impersonation mocked; unit only)
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
	mockGetServerSession,
	mockGetImpersonationContext,
	mockListMembershipOrgIds,
	mockIsRosterEnabledForOrg,
} = vi.hoisted(() => ({
	mockGetServerSession: vi.fn(),
	mockGetImpersonationContext: vi.fn(),
	mockListMembershipOrgIds: vi.fn(),
	mockIsRosterEnabledForOrg: vi.fn(),
}));

vi.mock('next-auth', () => ({ getServerSession: mockGetServerSession }));
vi.mock('@/server/auth', () => ({ authOptions: {} }));
vi.mock('@/server/lib/impersonation-context', () => ({
	getImpersonationContext: mockGetImpersonationContext,
}));
vi.mock('@/server/repositories/membershipRepo', () => ({
	listMembershipOrgIds: mockListMembershipOrgIds,
}));
vi.mock('@/server/services/featureFlagService', () => ({
	isRosterEnabledForOrg: mockIsRosterEnabledForOrg,
}));

import { resolveVolunteerRosterFlag } from '../roster-flag';

const ADMIN_ID = 'admin-1';
const TARGET_ID = 'target-1';

function impersonationContext(
	overrides: Partial<{
		effectiveUserId: string | null;
		isImpersonating: boolean;
		resolutionFailed: boolean;
	}> = {},
) {
	return {
		realUserId: ADMIN_ID,
		effectiveUserId: ADMIN_ID,
		isImpersonating: false,
		sessionId: null,
		expiresAt: null,
		targetUser: null,
		resolutionFailed: false,
		...overrides,
	};
}

beforeEach(() => {
	vi.clearAllMocks();
	mockGetServerSession.mockResolvedValue({
		user: { id: ADMIN_ID },
		orgId: 'admin-org',
	});
	mockIsRosterEnabledForOrg.mockResolvedValue(true);
});

describe('resolveVolunteerRosterFlag', () => {
	it("resolves the flag against the session user's active org", async () => {
		mockGetImpersonationContext.mockResolvedValue(impersonationContext());
		mockListMembershipOrgIds.mockResolvedValue(['old-org', 'admin-org']);

		await expect(resolveVolunteerRosterFlag()).resolves.toEqual({
			orgId: 'admin-org',
			enabled: true,
		});
		expect(mockIsRosterEnabledForOrg).toHaveBeenCalledWith('admin-org');
	});

	it("reports the org's flag value when it is off", async () => {
		mockGetImpersonationContext.mockResolvedValue(impersonationContext());
		mockListMembershipOrgIds.mockResolvedValue(['admin-org']);
		mockIsRosterEnabledForOrg.mockResolvedValue(false);

		await expect(resolveVolunteerRosterFlag()).resolves.toEqual({
			orgId: 'admin-org',
			enabled: false,
		});
	});

	it('SECURITY: resolves against the TARGET org while impersonating, never the admin session org', async () => {
		mockGetImpersonationContext.mockResolvedValue(
			impersonationContext({
				isImpersonating: true,
				effectiveUserId: TARGET_ID,
			}),
		);
		mockListMembershipOrgIds.mockResolvedValue(['target-org']);

		await expect(resolveVolunteerRosterFlag()).resolves.toEqual({
			orgId: 'target-org',
			enabled: true,
		});
		expect(mockListMembershipOrgIds).toHaveBeenCalledWith(TARGET_ID);
		expect(mockIsRosterEnabledForOrg).not.toHaveBeenCalledWith('admin-org');
	});

	it('SECURITY: fails closed on a failed impersonation lookup without touching the admin org (#157)', async () => {
		// resolveEffectiveUserId reports isImpersonating:false on failure, so a
		// session fallback would evaluate the REAL admin's org flag.
		mockGetImpersonationContext.mockResolvedValue(
			impersonationContext({
				isImpersonating: false,
				effectiveUserId: null,
				resolutionFailed: true,
			}),
		);
		mockListMembershipOrgIds.mockResolvedValue(['admin-org']);

		await expect(resolveVolunteerRosterFlag()).resolves.toEqual({
			orgId: null,
			enabled: false,
		});
		expect(mockListMembershipOrgIds).not.toHaveBeenCalled();
		expect(mockIsRosterEnabledForOrg).not.toHaveBeenCalled();
	});

	it('returns disabled without evaluating any flag when no org resolves', async () => {
		mockGetImpersonationContext.mockResolvedValue(impersonationContext());
		mockListMembershipOrgIds.mockResolvedValue([]);

		await expect(resolveVolunteerRosterFlag()).resolves.toEqual({
			orgId: null,
			enabled: false,
		});
		expect(mockIsRosterEnabledForOrg).not.toHaveBeenCalled();
	});
});
