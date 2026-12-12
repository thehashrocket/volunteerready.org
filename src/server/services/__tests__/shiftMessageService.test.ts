import { TRPCError } from '@trpc/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
	requireOrgShift: vi.fn(),
	findShiftMessageContext: vi.fn(),
	findEmailByUserId: vi.fn(),
	sendEmail: vi.fn(),
	writeAuditLog: vi.fn(),
}));

vi.mock('@/server/services/shiftAccessService', () => ({
	requireOrgShift: mocks.requireOrgShift,
}));
vi.mock('@/server/repositories/shiftRepo', () => ({
	findShiftMessageContext: mocks.findShiftMessageContext,
}));
vi.mock('@/server/repositories/userAccountStateRepo', () => ({
	findEmailByUserId: mocks.findEmailByUserId,
}));
vi.mock('@/server/lib/email', () => ({ sendEmail: mocks.sendEmail }));
vi.mock('@/server/repositories/auditRepo', () => ({
	writeAuditLog: mocks.writeAuditLog,
}));

import { SHIFT_MESSAGE_MAX_RECIPIENTS } from '@/server/domain/shift-message';
import { emailConfirmedVolunteers } from '../shiftMessageService';

function context(emails: (string | null)[]) {
	return {
		title: 'Transport leg 1',
		startTime: new Date('2026-12-20T16:00:00Z'),
		organization: { name: 'Demo Rescue', timezone: 'America/Los_Angeles' },
		signups: emails.map((email) => ({ user: { email } })),
	};
}

const INPUT = {
	shiftId: 'shift-1',
	subject: 'Pickup moved',
	body: 'New address: 1 Main St',
	orgId: 'org-1',
	actorId: 'coord-1',
	delayMs: 0,
};

beforeEach(() => {
	vi.resetAllMocks();
	mocks.requireOrgShift.mockResolvedValue({ id: 'shift-1' });
	mocks.findEmailByUserId.mockResolvedValue('coord@demo.test');
	mocks.sendEmail.mockResolvedValue(true);
	mocks.writeAuditLog.mockResolvedValue({ id: 'a1' });
});

describe('emailConfirmedVolunteers', () => {
	it('SECURITY: authorizes the shift against the caller org before reading it', async () => {
		mocks.requireOrgShift.mockRejectedValue(
			new TRPCError({ code: 'NOT_FOUND' }),
		);

		await expect(emailConfirmedVolunteers(INPUT)).rejects.toMatchObject({
			code: 'NOT_FOUND',
		});
		expect(mocks.requireOrgShift).toHaveBeenCalledWith('shift-1', 'org-1');
		expect(mocks.findShiftMessageContext).not.toHaveBeenCalled();
		expect(mocks.sendEmail).not.toHaveBeenCalled();
	});

	it('emails each confirmed volunteer with the coordinator as Reply-To', async () => {
		mocks.findShiftMessageContext.mockResolvedValue(
			context(['a@x.test', 'b@x.test']),
		);

		const result = await emailConfirmedVolunteers(INPUT);

		expect(result).toEqual({ sent: 2, failed: 0, noEmail: 0 });
		expect(mocks.findEmailByUserId).toHaveBeenCalledWith('coord-1');
		expect(mocks.sendEmail).toHaveBeenCalledTimes(2);
		expect(mocks.sendEmail).toHaveBeenCalledWith(
			'a@x.test',
			'Pickup moved',
			expect.stringContaining('New address: 1 Main St'),
			{ replyTo: 'coord@demo.test' },
		);
	});

	it('counts failed sends and missing addresses without stopping', async () => {
		mocks.findShiftMessageContext.mockResolvedValue(
			context(['a@x.test', null, 'b@x.test', 'c@x.test']),
		);
		mocks.sendEmail
			.mockResolvedValueOnce(false)
			.mockRejectedValueOnce(new Error('boom'))
			.mockResolvedValueOnce(true);

		const result = await emailConfirmedVolunteers(INPUT);

		expect(result).toEqual({ sent: 1, failed: 2, noEmail: 1 });
		expect(mocks.writeAuditLog).toHaveBeenCalledWith(
			expect.objectContaining({
				orgId: 'org-1',
				actorId: 'coord-1',
				action: 'shift.volunteers_emailed',
				entityId: 'shift-1',
				metadata: expect.objectContaining({ sent: 1, failed: 2, noEmail: 1 }),
			}),
		);
	});

	it('refuses with a readable code when nobody has an address', async () => {
		mocks.findShiftMessageContext.mockResolvedValue(context([null]));

		await expect(emailConfirmedVolunteers(INPUT)).rejects.toMatchObject({
			code: 'PRECONDITION_FAILED',
		});
		expect(mocks.sendEmail).not.toHaveBeenCalled();
	});

	it('refuses rather than half-sending above the recipient cap', async () => {
		mocks.findShiftMessageContext.mockResolvedValue(
			context(
				Array.from(
					{ length: SHIFT_MESSAGE_MAX_RECIPIENTS + 1 },
					(_, i) => `v${i}@x.test`,
				),
			),
		);

		await expect(emailConfirmedVolunteers(INPUT)).rejects.toMatchObject({
			code: 'BAD_REQUEST',
		});
		expect(mocks.sendEmail).not.toHaveBeenCalled();
	});

	it('sends without Reply-To when the coordinator has no address', async () => {
		mocks.findShiftMessageContext.mockResolvedValue(context(['a@x.test']));
		mocks.findEmailByUserId.mockResolvedValue(null);

		await emailConfirmedVolunteers(INPUT);

		expect(mocks.sendEmail).toHaveBeenCalledWith(
			'a@x.test',
			'Pickup moved',
			expect.any(String),
			{ replyTo: undefined },
		);
	});
});
