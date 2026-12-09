import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/server/repositories/prisma', () => ({ prisma: {} }));
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }));
vi.mock('@/server/auth', () => ({ authOptions: {} }));

const { mockIsPlatformAdmin, service } = vi.hoisted(() => ({
	mockIsPlatformAdmin: vi.fn(),
	service: {
		getOutreachDashboard: vi.fn(),
		listOutreachBatches: vi.fn(),
		getOutreachBatch: vi.fn(),
		listOutreachInbound: vi.fn(),
		approveOutreachBatch: vi.fn(),
		rejectOutreachBatch: vi.fn(),
		holdOutreachBatch: vi.fn(),
		editOutreachMessage: vi.fn(),
		removeOutreachMessage: vi.fn(),
		acknowledgeOutreachComplaint: vi.fn(),
	},
}));

vi.mock('@/server/domain/platform-admin', () => ({
	isPlatformAdmin: mockIsPlatformAdmin,
}));
vi.mock('@/server/services/outreachApprovalService', () => service);

import { createMockTrpcContext } from '@/server/trpc/__tests__/trpc-context-helpers';
import type { Context } from '@/server/trpc/init';
import { t } from '@/server/trpc/init';
import { outreachRouter } from '@/server/trpc/routers/outreach';

const caller = (overrides: Partial<Context>) =>
	t.createCallerFactory(outreachRouter)(createMockTrpcContext(overrides));

const ADMIN = 'admin-1';
const asAdmin = {
	session: { user: { id: ADMIN } } as Context['session'],
	realUserId: ADMIN,
};
const impersonating = {
	session: { user: { id: 'someone-else' } } as Context['session'],
	realUserId: ADMIN,
};

const approveInput = {
	batchId: 'b1',
	date: '2026-12-10',
	start: '09:00',
	end: '10:00',
	expectedHash: 'a'.repeat(64),
};

beforeEach(() => {
	vi.clearAllMocks();
	process.env.OUTREACH_POSTAL_ADDRESS = '123 Test St';
	mockIsPlatformAdmin.mockResolvedValue(true);
	for (const fn of Object.values(service)) fn.mockResolvedValue({});
});

describe('outreach router access', () => {
	it('refuses anyone signed out, and anyone who is not a platform admin', async () => {
		await expect(caller({}).dashboard()).rejects.toMatchObject({
			code: 'UNAUTHORIZED',
		});
		mockIsPlatformAdmin.mockResolvedValue(false);
		const c = caller(asAdmin);
		await expect(c.dashboard()).rejects.toMatchObject({ code: 'FORBIDDEN' });
		await expect(c.batch({ batchId: 'b1' })).rejects.toMatchObject({
			code: 'FORBIDDEN',
		});
		await expect(c.approve(approveInput)).rejects.toMatchObject({
			code: 'FORBIDDEN',
		});
		expect(service.approveOutreachBatch).not.toHaveBeenCalled();
	});

	it('approves as the real admin', async () => {
		await caller(asAdmin).approve(approveInput);
		expect(service.approveOutreachBatch).toHaveBeenCalledWith(
			approveInput,
			{ userId: ADMIN },
			'123 Test St',
		);
	});

	it('refuses every action while impersonating, but still lets the admin read', async () => {
		const c = caller(impersonating);
		await expect(c.batch({ batchId: 'b1' })).resolves.toBeDefined();
		await expect(c.approve(approveInput)).rejects.toMatchObject({
			code: 'FORBIDDEN',
		});
		await expect(c.reject({ batchId: 'b1', note: 'no' })).rejects.toMatchObject(
			{ code: 'FORBIDDEN' },
		);
		await expect(
			c.hold({ batchId: 'b1', reason: 'wait' }),
		).rejects.toMatchObject({ code: 'FORBIDDEN' });
		await expect(
			c.editMessage({
				messageId: 'm1',
				subject: 's',
				text: 't',
				html: '<p>h</p>',
			}),
		).rejects.toMatchObject({ code: 'FORBIDDEN' });
		await expect(c.removeMessage({ messageId: 'm1' })).rejects.toMatchObject({
			code: 'FORBIDDEN',
		});
		await expect(
			c.acknowledgeComplaint({ suppressionId: 's1' }),
		).rejects.toMatchObject({ code: 'FORBIDDEN' });
		for (const fn of [
			service.acknowledgeOutreachComplaint,
			service.approveOutreachBatch,
			service.rejectOutreachBatch,
			service.holdOutreachBatch,
			service.editOutreachMessage,
			service.removeOutreachMessage,
		]) {
			expect(fn).not.toHaveBeenCalled();
		}
	});

	it('acknowledges a complaint as the real admin, and refuses a non-admin', async () => {
		await caller(asAdmin).acknowledgeComplaint({ suppressionId: 's1' });
		expect(service.acknowledgeOutreachComplaint).toHaveBeenCalledWith(
			{ suppressionId: 's1' },
			{ userId: ADMIN },
		);
		mockIsPlatformAdmin.mockResolvedValue(false);
		await expect(
			caller(asAdmin).acknowledgeComplaint({ suppressionId: 's2' }),
		).rejects.toMatchObject({ code: 'FORBIDDEN' });
		expect(service.acknowledgeOutreachComplaint).toHaveBeenCalledTimes(1);
	});

	it('refuses approval and edits without the footer address to check against', async () => {
		delete process.env.OUTREACH_POSTAL_ADDRESS;
		await expect(caller(asAdmin).approve(approveInput)).rejects.toMatchObject({
			code: 'PRECONDITION_FAILED',
		});
		expect(service.approveOutreachBatch).not.toHaveBeenCalled();
	});

	it('rejects a malformed window before it reaches the service', async () => {
		await expect(
			caller(asAdmin).approve({ ...approveInput, start: '9am' }),
		).rejects.toMatchObject({
			code: 'BAD_REQUEST',
		});
		await expect(
			caller(asAdmin).reject({ batchId: 'b1', note: '  ' }),
		).rejects.toMatchObject({
			code: 'BAD_REQUEST',
		});
	});
});
