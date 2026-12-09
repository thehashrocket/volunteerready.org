import { withCronAuth } from '@/server/lib/cron-auth';
import { runOutreachSend } from '@/server/services/outreachSenderService';

/**
 * The outreach sender (#328). Fires every 15 minutes across the UTC hours
 * that cover 8 AM to 4 PM Pacific in both PST and PDT; the run's own
 * send-hours gate keeps sends to weekday business hours. With
 * `OUTREACH_SENDING_ENABLED` off it is a dry run that logs what it would send.
 */
export const GET = withCronAuth('outreach-send', async () => {
	const summary = await runOutreachSend();
	return { ok: summary.outcome !== 'FAILED', ...summary };
});
