import { TRPCError } from '@trpc/server';
import { z } from 'zod';
import {
	approveBatchInput,
	editMessageInput,
	holdBatchInput,
	rejectBatchInput,
	removeMessageInput,
} from '@/server/domain/outreach-approval';
import {
	type ApprovalActor,
	acknowledgeOutreachComplaint,
	approveOutreachBatch,
	editOutreachMessage,
	getOutreachBatch,
	getOutreachDashboard,
	holdOutreachBatch,
	listOutreachBatches,
	listOutreachInbound,
	rejectOutreachBatch,
	removeOutreachMessage,
} from '@/server/services/outreachApprovalService';
import { impersonatedBy } from '@/server/trpc/audit-actor';
import {
	createTRPCRouter,
	platformAdminProcedure,
	requireRealUserId,
} from '@/server/trpc/init';

/**
 * The outreach approval page (#326). Platform admins only, and every action
 * is refused while impersonating: an approval is the act the audit log most
 * needs to attribute truthfully.
 */

const BATCH_STATUSES = [
	'DRAFT',
	'PENDING_APPROVAL',
	'APPROVED',
	'SENDING',
	'SENT',
	'REJECTED',
	'HELD',
] as const;

function actorOf(
	ctx: Parameters<typeof impersonatedBy>[0] & { realUserId?: string | null },
): ApprovalActor {
	if (impersonatedBy(ctx)) {
		throw new TRPCError({
			code: 'FORBIDDEN',
			message: 'Stop impersonating before acting on outreach batches.',
		});
	}
	return { userId: requireRealUserId(ctx) };
}

function postalAddress(): string {
	const address = process.env.OUTREACH_POSTAL_ADDRESS?.trim();
	if (!address) {
		throw new TRPCError({
			code: 'PRECONDITION_FAILED',
			message:
				'OUTREACH_POSTAL_ADDRESS is not set, so no copy can pass the footer check.',
		});
	}
	return address;
}

export const outreachRouter = createTRPCRouter({
	dashboard: platformAdminProcedure.query(() => getOutreachDashboard()),

	batches: platformAdminProcedure
		.input(z.object({ statuses: z.array(z.enum(BATCH_STATUSES)).min(1) }))
		.query(({ input }) => listOutreachBatches(input.statuses)),

	batch: platformAdminProcedure
		.input(z.object({ batchId: z.string().min(1).max(64) }))
		.query(({ input }) => getOutreachBatch(input.batchId)),

	inbound: platformAdminProcedure.query(() => listOutreachInbound()),

	approve: platformAdminProcedure
		.input(approveBatchInput)
		.mutation(({ ctx, input }) =>
			approveOutreachBatch(input, actorOf(ctx), postalAddress()),
		),

	reject: platformAdminProcedure
		.input(rejectBatchInput)
		.mutation(({ ctx, input }) => rejectOutreachBatch(input, actorOf(ctx))),

	hold: platformAdminProcedure
		.input(holdBatchInput)
		.mutation(({ ctx, input }) => holdOutreachBatch(input, actorOf(ctx))),

	editMessage: platformAdminProcedure
		.input(editMessageInput)
		.mutation(({ ctx, input }) =>
			editOutreachMessage(input, actorOf(ctx), postalAddress()),
		),

	removeMessage: platformAdminProcedure
		.input(removeMessageInput)
		.mutation(({ ctx, input }) => removeOutreachMessage(input, actorOf(ctx))),

	acknowledgeComplaint: platformAdminProcedure
		.input(z.object({ suppressionId: z.string().min(1).max(64) }))
		.mutation(({ ctx, input }) =>
			acknowledgeOutreachComplaint(input, actorOf(ctx)),
		),
});
