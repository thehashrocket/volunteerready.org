import { withCronAuth } from '@/server/lib/cron-auth';
import { runInboundBackstop } from '@/server/services/outreachInboundService';

/**
 * Backstop for reply intake (#327): stores received mail the
 * `email.received` webhook missed and retries failed forwards. Hourly; the
 * intake is idempotent, so overlapping windows cost only listing calls.
 */
export const GET = withCronAuth('outreach-inbound', async () => {
	const result = await runInboundBackstop();
	return { ok: true, ...result };
});
