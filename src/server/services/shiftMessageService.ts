import { TRPCError } from '@trpc/server';
import {
	buildShiftMessageHtml,
	formatShiftWhen,
	SHIFT_MESSAGE_MAX_RECIPIENTS,
	SHIFT_MESSAGE_SEND_DELAY_MS,
	type ShiftMessageInput,
} from '@/server/domain/shift-message';
import { sendEmail } from '@/server/lib/email';
import { writeAuditLog } from '@/server/repositories/auditRepo';
import { findShiftMessageContext } from '@/server/repositories/shiftRepo';
import { findEmailByUserId } from '@/server/repositories/userAccountStateRepo';
import { requireOrgShift } from '@/server/services/shiftAccessService';

export type ShiftMessageResult = {
	/** Delivered to Resend. */
	sent: number;
	/** Confirmed volunteers whose send failed or was suppressed (bounced address). */
	failed: number;
	/** Confirmed volunteers with no email address on file. */
	noEmail: number;
};

const sleep = (ms: number) =>
	new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Email everyone CONFIRMED on a shift, from the coordinator.
 *
 * Replies go to the sending coordinator (resolved from `actorId`, never the
 * session email, which is not the effective user's address under
 * impersonation). Not `suppressUnclaimed`: this is mail a coordinator chose to
 * send to people they put on the shift, the case that guard exists to leave
 * alone. Each send's boolean is read and counted; one failure never stops the
 * rest. Sends are paced under Resend's rate limit.
 */
export async function emailConfirmedVolunteers(
	input: ShiftMessageInput & {
		orgId: string;
		actorId: string;
		impersonatedBy?: string | null;
		/** Test seam; production uses SHIFT_MESSAGE_SEND_DELAY_MS. */
		delayMs?: number;
	},
): Promise<ShiftMessageResult> {
	await requireOrgShift(input.shiftId, input.orgId);

	const shift = await findShiftMessageContext(input.shiftId);
	if (!shift) {
		throw new TRPCError({ code: 'NOT_FOUND', message: 'Shift not found.' });
	}

	const emails = shift.signups
		.map((s) => s.user.email)
		.filter((e): e is string => !!e);
	const noEmail = shift.signups.length - emails.length;

	if (emails.length === 0) {
		throw new TRPCError({
			code: 'PRECONDITION_FAILED',
			message: 'Nobody confirmed on this shift has an email address yet.',
		});
	}
	if (emails.length > SHIFT_MESSAGE_MAX_RECIPIENTS) {
		throw new TRPCError({
			code: 'BAD_REQUEST',
			message: `This shift has more than ${SHIFT_MESSAGE_MAX_RECIPIENTS} confirmed volunteers. Export the roster and email them from your own account.`,
		});
	}

	const replyTo = (await findEmailByUserId(input.actorId)) ?? undefined;
	const html = buildShiftMessageHtml({
		orgName: shift.organization.name,
		shiftTitle: shift.title,
		shiftWhen: formatShiftWhen(shift.startTime, shift.organization.timezone),
		body: input.body,
	});
	const delayMs = input.delayMs ?? SHIFT_MESSAGE_SEND_DELAY_MS;

	let sent = 0;
	let failed = 0;
	for (const [i, to] of emails.entries()) {
		if (i > 0 && delayMs > 0) await sleep(delayMs);
		const ok = await sendEmail(to, input.subject, html, { replyTo }).catch(
			() => false,
		);
		if (ok) sent++;
		else failed++;
	}

	await writeAuditLog({
		orgId: input.orgId,
		actorId: input.actorId,
		action: 'shift.volunteers_emailed',
		entityType: 'Shift',
		entityId: input.shiftId,
		metadata: {
			subject: input.subject,
			sent,
			failed,
			noEmail,
			...(input.impersonatedBy ? { impersonatedBy: input.impersonatedBy } : {}),
		},
	}).catch((err) => console.error('[shiftMessage] audit write failed:', err));

	return { sent, failed, noEmail };
}
