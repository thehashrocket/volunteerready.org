import { NextResponse } from 'next/server';
import {
	handleResendWebhook,
	ResendWebhookAuthError,
	ResendWebhookConfigError,
	ResendWebhookPayloadError,
} from '@/server/services/resendWebhookService';

/**
 * Resend webhook handler — records delivery lifecycle events.
 *
 * Resend delivers through Svix; verification lives in
 * `src/server/domain/resend-webhook.ts` and FAILS CLOSED.
 *
 * Status routing:
 *   - Bad/stale signature or unusable body → 400
 *   - RESEND_WEBHOOK_SECRET unset           → 503 (Svix retries, so nothing is
 *                                             lost while it is being configured)
 *   - Recorded or skipped                   → 200
 *   - Any other error                       → 500 (Svix retries)
 *
 * Bounces suppress an address after MAX_REENABLE_CAP; a complaint suppresses it
 * immediately. CRITICAL: read the raw body before anything parses it.
 */

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
	const rawBody = Buffer.from(await req.arrayBuffer());

	try {
		const outcome = await handleResendWebhook(rawBody, {
			id: req.headers.get('svix-id'),
			timestamp: req.headers.get('svix-timestamp'),
			signature: req.headers.get('svix-signature'),
		});
		return NextResponse.json(
			outcome.skipped ? { received: true, skipped: true } : { received: true },
		);
	} catch (err) {
		if (
			err instanceof ResendWebhookAuthError ||
			err instanceof ResendWebhookPayloadError
		) {
			return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
		}
		if (err instanceof ResendWebhookConfigError) {
			console.error('[resend-webhook] RESEND_WEBHOOK_SECRET is not set');
			return NextResponse.json({ error: 'Not configured' }, { status: 503 });
		}
		console.error('[resend-webhook] Processing error:', err);
		return NextResponse.json({ error: 'Internal error' }, { status: 500 });
	}
}
