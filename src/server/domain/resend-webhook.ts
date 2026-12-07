import crypto from 'node:crypto';

/**
 * Resend webhook domain: Svix signature verification and event mapping.
 *
 * Resend delivers webhooks through Svix. A delivery carries three headers:
 *   svix-id         unique message id (stable across retries)
 *   svix-timestamp  unix seconds when THIS attempt was signed
 *   svix-signature  space-separated list of `v1,<base64 HMAC>` entries
 *
 * The signed content is `${svix-id}.${svix-timestamp}.${rawBody}`, HMAC-SHA256
 * keyed with the base64-decoded part of the `whsec_...` signing secret. More than
 * one `v1,` entry appears during a secret rotation; any one matching is enough.
 *
 * The previous implementation HMACed the body alone and compared hex against the
 * raw header, so it could never accept a real Resend delivery — and it skipped
 * verification entirely when the secret was unset. Verification now fails
 * closed: no secret, no acceptance.
 */

/** Seconds a signed attempt stays valid either side of now (Svix default). */
export const SIGNATURE_TOLERANCE_SECONDS = 5 * 60;

export type SvixHeaders = {
	id: string | null;
	timestamp: string | null;
	signature: string | null;
};

export type SignatureCheck =
	| { ok: true }
	| {
			ok: false;
			reason:
				| 'missing_secret'
				| 'missing_headers'
				| 'bad_timestamp'
				| 'stale_timestamp'
				| 'no_match';
	  };

function decodeSecret(secret: string): Buffer | null {
	const trimmed = secret.trim();
	const b64 = trimmed.startsWith('whsec_') ? trimmed.slice(6) : trimmed;
	if (!b64) return null;
	const key = Buffer.from(b64, 'base64');
	return key.length > 0 ? key : null;
}

/**
 * Verify a Svix-signed delivery over the exact raw body bytes.
 *
 * `nowSeconds` is injectable so tests can pin the freshness window.
 */
export function verifySvixSignature(args: {
	secret: string | undefined;
	headers: SvixHeaders;
	rawBody: Buffer;
	nowSeconds?: number;
}): SignatureCheck {
	const key = args.secret ? decodeSecret(args.secret) : null;
	if (!key) return { ok: false, reason: 'missing_secret' };

	const { id, timestamp, signature } = args.headers;
	if (!id || !timestamp || !signature) {
		return { ok: false, reason: 'missing_headers' };
	}

	if (!/^\d{1,12}$/.test(timestamp)) {
		return { ok: false, reason: 'bad_timestamp' };
	}
	const now = args.nowSeconds ?? Math.floor(Date.now() / 1000);
	if (Math.abs(now - Number(timestamp)) > SIGNATURE_TOLERANCE_SECONDS) {
		return { ok: false, reason: 'stale_timestamp' };
	}

	const signed = Buffer.concat([
		Buffer.from(`${id}.${timestamp}.`, 'utf8'),
		args.rawBody,
	]);
	const expected = crypto.createHmac('sha256', key).update(signed).digest();

	for (const entry of signature.split(' ')) {
		const [version, value] = entry.split(',', 2);
		if (version !== 'v1' || !value) continue;
		const candidate = Buffer.from(value, 'base64');
		if (
			candidate.length === expected.length &&
			crypto.timingSafeEqual(candidate, expected)
		) {
			return { ok: true };
		}
	}
	return { ok: false, reason: 'no_match' };
}

export type ResendTrackedEventType =
	| 'SENT'
	| 'DELIVERED'
	| 'BOUNCED'
	| 'COMPLAINED';

export const RESEND_EVENT_TYPE_MAP: Record<string, ResendTrackedEventType> = {
	'email.sent': 'SENT',
	'email.delivered': 'DELIVERED',
	'email.bounced': 'BOUNCED',
	'email.complained': 'COMPLAINED',
};

/** Event types the outreach-events feed may return. */
export const OUTREACH_FEED_EVENT_TYPES = [
	'DELIVERED',
	'BOUNCED',
	'COMPLAINED',
] as const satisfies readonly ResendTrackedEventType[];

export type OutreachFeedEventType = (typeof OUTREACH_FEED_EVENT_TYPES)[number];

/** Bounces needed before an address is suppressed. Complaints suppress at once. */
export const MAX_REENABLE_CAP = 3;

export type ResendWebhookPayload = {
	type: string;
	data: {
		email_id?: string;
		to?: string[];
		subject?: string;
		[key: string]: unknown;
	};
};

/** Parse and minimally shape-check a webhook body. Returns null if unusable. */
export function parseResendPayload(
	rawBody: Buffer,
): ResendWebhookPayload | null {
	let parsed: unknown;
	try {
		parsed = JSON.parse(rawBody.toString('utf-8'));
	} catch {
		return null;
	}
	if (
		!parsed ||
		typeof parsed !== 'object' ||
		typeof (parsed as { type?: unknown }).type !== 'string'
	) {
		return null;
	}
	const data = (parsed as { data?: unknown }).data;
	return {
		type: (parsed as { type: string }).type,
		data:
			data && typeof data === 'object'
				? (data as ResendWebhookPayload['data'])
				: {},
	};
}

/**
 * Constant-time bearer-token check for the outreach-events feed. Hashing both
 * sides first makes the comparison length-independent.
 */
export function bearerTokenMatches(
	authorizationHeader: string | null,
	expectedToken: string | undefined,
): boolean {
	if (!expectedToken || !authorizationHeader) return false;
	const match = /^Bearer\s+(\S+)$/.exec(authorizationHeader.trim());
	if (!match) return false;
	const a = crypto.createHash('sha256').update(match[1]).digest();
	const b = crypto.createHash('sha256').update(expectedToken).digest();
	return crypto.timingSafeEqual(a, b);
}
