import { getResend } from './resend';

/**
 * Sends one approved outreach email (#328). Deliberately NOT `sendEmail()`:
 * that wraps the branded template and returns `false` without saying why.
 * This sends the approved subject, text and HTML byte for byte, passes the
 * message's idempotency key, and THROWS on failure so the caller records why.
 */

export class OutreachSendError extends Error {}

export type OutreachEmail = {
	from: string;
	replyTo: string;
	to: string;
	subject: string;
	text: string;
	html: string;
	/** Our Message-ID, so replies' In-Reply-To matches it. */
	messageIdHeader: string;
	unsubscribeUrl: string;
	idempotencyKey: string;
};

/** Returns Resend's email id. */
export async function sendOutreachEmail(email: OutreachEmail): Promise<string> {
	const { data, error } = await getResend().emails.send(
		{
			from: email.from,
			to: email.to,
			replyTo: email.replyTo,
			subject: email.subject,
			text: email.text,
			html: email.html,
			headers: {
				'Message-ID': email.messageIdHeader,
				'List-Unsubscribe': `<${email.unsubscribeUrl}>`,
				// RFC 8058: mail clients POST to the link to unsubscribe in one click.
				'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
			},
		},
		{ idempotencyKey: email.idempotencyKey },
	);
	if (error || !data?.id) {
		throw new OutreachSendError(
			`Resend refused the send: ${error?.name ?? 'no id'}${error?.message ? ` (${error.message})` : ''}`,
		);
	}
	return data.id;
}

/**
 * The Message-ID Resend actually delivered. Resend documents a custom
 * `Message-ID` header but not that it survives, so the sender stores whichever
 * id the provider reports. Null on any failure: matching falls back to our
 * header and the Resend id.
 */
export async function deliveredMessageId(
	resendId: string,
): Promise<string | null> {
	try {
		const { data } = await getResend().emails.get(resendId);
		return data?.message_id ?? null;
	} catch {
		return null;
	}
}
