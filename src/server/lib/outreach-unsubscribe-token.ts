import crypto from 'node:crypto';
import { BASE_URL } from '@/lib/constants';

/**
 * Signed one-click unsubscribe links for outreach (#328), modelled on
 * `digest-unsubscribe-token.ts`. The token is an HMAC of the message id, so a
 * link can't be forged for another message and needs no database lookup to
 * check. No expiry: an unsubscribe link must keep working.
 *
 * The link rides in the `List-Unsubscribe` header only. The body is sent
 * exactly as approved (the approval hash covers it), and already carries the
 * "reply and I'll stop" line the copy checks require.
 */

function hmac(secret: string, messageId: string): string {
	return crypto
		.createHmac('sha256', secret)
		.update(`outreach-unsubscribe:${messageId}`)
		.digest('hex');
}

export function outreachUnsubscribeToken(
	secret: string,
	messageId: string,
): string {
	return hmac(secret, messageId);
}

export function validateOutreachUnsubscribeToken(
	secret: string,
	messageId: string,
	token: string,
): boolean {
	if (!/^[0-9a-f]{64}$/.test(token)) return false;
	const expected = Buffer.from(hmac(secret, messageId), 'hex');
	return crypto.timingSafeEqual(Buffer.from(token, 'hex'), expected);
}

/** The https link for `List-Unsubscribe`. `token` is a scrubbed query key. */
export function outreachUnsubscribeUrl(
	secret: string,
	messageId: string,
	baseUrl = BASE_URL,
): string {
	const params = new URLSearchParams({
		m: messageId,
		token: outreachUnsubscribeToken(secret, messageId),
	});
	return `${baseUrl}/api/unsubscribe/outreach?${params.toString()}`;
}
