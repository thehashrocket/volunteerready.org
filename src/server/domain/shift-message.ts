import { z } from 'zod';
import { escapeHtml } from '@/server/lib/html';

/**
 * A coordinator's message to everyone confirmed on a shift ("the pickup
 * address changed", "running 20 minutes late"). Pure: the schema both sides
 * share, the recipient cap and pacing, and the email body.
 */

export const SHIFT_MESSAGE_SUBJECT_MAX = 150;
export const SHIFT_MESSAGE_BODY_MAX = 5000;

/**
 * Upper bound on recipients for one send. Sends are paced (see below), so this
 * bounds how long the request runs: 50 × 600ms is 30 seconds. A shift with
 * more confirmed volunteers than this is refused rather than half-sent.
 */
export const SHIFT_MESSAGE_MAX_RECIPIENTS = 50;

/**
 * Milliseconds between sends. Resend's default allowance is 2 requests per
 * second; the same pacing the roster importer uses (`DEFAULT_NOTIFY_DELAY_MS`).
 */
export const SHIFT_MESSAGE_SEND_DELAY_MS = 600;

export const shiftMessageSchema = z.object({
	shiftId: z.string().min(1),
	subject: z
		.string()
		.trim()
		.min(1, 'Add a subject.')
		.max(SHIFT_MESSAGE_SUBJECT_MAX),
	body: z
		.string()
		.trim()
		.min(1, 'Write a message.')
		.max(SHIFT_MESSAGE_BODY_MAX),
});

export type ShiftMessageInput = z.infer<typeof shiftMessageSchema>;

/**
 * The email's inner HTML (the branded frame is added by `sendEmail`).
 *
 * Every value is escaped: the body is free text typed by org staff and goes to
 * volunteers' inboxes. Line breaks are kept so an address or a list survives.
 */
export function buildShiftMessageHtml(args: {
	orgName: string;
	shiftTitle: string;
	shiftWhen: string;
	body: string;
}): string {
	const body = escapeHtml(args.body).replace(/\r?\n/g, '<br>');
	return `
		<p style="color: #666; margin: 0 0 4px;">Message from <strong>${escapeHtml(args.orgName)}</strong> about your shift:</p>
		<p style="margin: 0 0 20px;"><strong>${escapeHtml(args.shiftTitle)}</strong> &middot; ${escapeHtml(args.shiftWhen)}</p>
		<div style="margin: 0 0 24px; line-height: 1.5;">${body}</div>
		<p style="color: #666; font-size: 13px; margin: 0;">Reply to this email to reach ${escapeHtml(args.orgName)} directly.</p>
	`;
}

/** The shift's start, in the org's time zone, for the email's header line. */
export function formatShiftWhen(startTime: Date, timezone: string | null) {
	return startTime.toLocaleString('en-US', {
		weekday: 'short',
		month: 'short',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit',
		timeZone: timezone ?? 'UTC',
		timeZoneName: 'short',
	});
}
