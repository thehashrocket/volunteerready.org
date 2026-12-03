import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
	mockGetServerSession,
	mockGetImpersonationContext,
	mockListMembershipOrgIds,
} = vi.hoisted(() => ({
	mockGetServerSession: vi.fn(),
	mockGetImpersonationContext: vi.fn(),
	mockListMembershipOrgIds: vi.fn(),
}));

vi.mock('next-auth', () => ({ getServerSession: mockGetServerSession }));
vi.mock('@/server/auth', () => ({ authOptions: {} }));
vi.mock('@/server/lib/impersonation-context', () => ({
	getImpersonationContext: mockGetImpersonationContext,
}));
vi.mock('@/server/repositories/membershipRepo', () => ({
	listMembershipOrgIds: mockListMembershipOrgIds,
}));

import { getActiveOrgContext } from '../active-org-context';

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
});

describe('getActiveOrgContext', () => {
	it('resolves the session user and their session org', async () => {
		mockGetImpersonationContext.mockResolvedValue(impersonationContext());
		mockListMembershipOrgIds.mockResolvedValue(['old-org', 'admin-org']);

		const ctx = await getActiveOrgContext();

		expect(mockListMembershipOrgIds).toHaveBeenCalledTimes(1);
		expect(mockListMembershipOrgIds).toHaveBeenCalledWith(ADMIN_ID);
		expect(ctx).toMatchObject({
			effectiveUserId: ADMIN_ID,
			membershipOrgIds: ['old-org', 'admin-org'],
			activeOrgId: 'admin-org',
			resolutionFailed: false,
		});
	});

	it('uses the TARGET and ignores the admin session org while impersonating', async () => {
		mockGetImpersonationContext.mockResolvedValue(
			impersonationContext({
				isImpersonating: true,
				effectiveUserId: TARGET_ID,
			}),
		);
		mockListMembershipOrgIds.mockResolvedValue(['target-org']);

		const ctx = await getActiveOrgContext();

		expect(mockListMembershipOrgIds).toHaveBeenCalledWith(TARGET_ID);
		expect(ctx.effectiveUserId).toBe(TARGET_ID);
		expect(ctx.activeOrgId).toBe('target-org');
	});

	it('SECURITY: fails closed on resolutionFailed, never falling back to the admin', async () => {
		// resolveEffectiveUserId reports isImpersonating:false on failure, so
		// the effective-user ternary alone would pick the session (admin) id.
		mockGetImpersonationContext.mockResolvedValue(
			impersonationContext({
				isImpersonating: false,
				effectiveUserId: null,
				resolutionFailed: true,
			}),
		);

		const ctx = await getActiveOrgContext();

		expect(mockListMembershipOrgIds).not.toHaveBeenCalled();
		expect(ctx).toMatchObject({
			effectiveUserId: null,
			membershipOrgIds: [],
			activeOrgId: null,
			resolutionFailed: true,
		});
	});

	it('returns no user and no org without a session', async () => {
		mockGetServerSession.mockResolvedValue(null);
		mockGetImpersonationContext.mockResolvedValue(
			impersonationContext({ effectiveUserId: null }),
		);

		const ctx = await getActiveOrgContext();

		expect(mockListMembershipOrgIds).not.toHaveBeenCalled();
		expect(ctx).toMatchObject({
			effectiveUserId: null,
			membershipOrgIds: [],
			activeOrgId: null,
			resolutionFailed: false,
		});
	});
});
