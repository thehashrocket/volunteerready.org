import { normalizeEmail } from '@/server/domain/org-volunteer';
import { validateOutreachUnsubscribeToken } from '@/server/lib/outreach-unsubscribe-token';
import {
	findMessageForUnsubscribe,
	recordOutreachUnsubscribe,
} from '@/server/repositories/outreachSenderRepo';

/** `OUTREACH_UNSUBSCRIBE_SECRET` is unset: the route answers 503. */
export class OutreachUnsubscribeConfigError extends Error {}

export type UnsubscribeCheck =
	| { ok: true; messageId: string }
	| { ok: false; reason: 'INVALID' };

function secret(): string {
	const value = process.env.OUTREACH_UNSUBSCRIBE_SECRET?.trim();
	if (!value) throw new OutreachUnsubscribeConfigError();
	return value;
}

/** Check a link's signature without touching the database. */
export function checkOutreachUnsubscribeLink(
	messageId: string | null,
	token: string | null,
): UnsubscribeCheck {
	if (!messageId || !token || messageId.length > 64) {
		return { ok: false, reason: 'INVALID' };
	}
	return validateOutreachUnsubscribeToken(secret(), messageId, token)
		? { ok: true, messageId }
		: { ok: false, reason: 'INVALID' };
}

/**
 * Unsubscribe the org a signed link names. A valid link to a message that's
 * gone (deleted in a cleanup) still answers success: the reader asked to
 * stop, and there's nothing left to send them.
 */
export async function unsubscribeFromOutreach(
	messageId: string,
	token: string,
): Promise<UnsubscribeCheck> {
	const check = checkOutreachUnsubscribeLink(messageId, token);
	if (!check.ok) return check;
	const message = await findMessageForUnsubscribe(messageId);
	if (!message) return check;
	await recordOutreachUnsubscribe({
		messageId,
		prospectId: message.prospect.id,
		email: normalizeEmail(message.toEmail),
		orgKey: message.prospect.orgKey,
		audit: {
			action: 'OUTREACH_UNSUBSCRIBED',
			entityType: 'OutreachProspect',
			entityId: message.prospect.id,
			metadata: { via: 'LIST_UNSUBSCRIBE', messageId },
		},
	});
	return check;
}
