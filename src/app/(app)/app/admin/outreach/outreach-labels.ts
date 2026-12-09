import type { BadgeProps } from '@/components/ui/badge';

/** Display copy for the outreach admin pages. UI layer only. */

export const TRACK_LABEL: Record<string, string> = {
	YOUTH: 'Youth',
	ANIMAL_WELFARE: 'Animal welfare',
	FOOD_BANK: 'Food bank',
};

export const BATCH_STATUS_LABEL: Record<string, string> = {
	DRAFT: 'Draft',
	PENDING_APPROVAL: 'Needs review',
	APPROVED: 'Approved',
	SENDING: 'Sending',
	SENT: 'Sent',
	REJECTED: 'Rejected',
	HELD: 'Held',
};

export const BATCH_STATUS_VARIANT: Record<string, BadgeProps['variant']> = {
	DRAFT: 'neutral',
	PENDING_APPROVAL: 'pending',
	APPROVED: 'info',
	SENDING: 'info',
	SENT: 'success',
	REJECTED: 'neutral',
	HELD: 'warning',
};

export const MESSAGE_STATUS_VARIANT: Record<string, BadgeProps['variant']> = {
	DRAFT: 'neutral',
	APPROVED: 'info',
	SCHEDULED: 'info',
	SENDING: 'info',
	SENT: 'success',
	DELIVERED: 'success',
	BOUNCED: 'destructive',
	COMPLAINED: 'destructive',
	REPLIED: 'success',
	SKIPPED: 'neutral',
	HELD: 'warning',
};

export const CLASSIFICATION_LABEL: Record<string, string> = {
	HUMAN_REPLY: 'Human reply',
	OPT_OUT: 'Opt-out',
	AUTO_REPLY: 'Auto-reply',
	BOUNCE_NOTICE: 'Bounce notice',
	SPAM: 'Spam',
};

const PACIFIC = 'America/Los_Angeles';

/** "Thu, Dec 10, 9:00 AM PT": outreach runs on Pacific time, so it reads in it. */
export function pacificDateTime(
	value: Date | string | null | undefined,
): string {
	if (!value) return '—';
	return `${new Date(value).toLocaleString('en-US', {
		timeZone: PACIFIC,
		weekday: 'short',
		month: 'short',
		day: 'numeric',
		hour: 'numeric',
		minute: '2-digit',
	})} PT`;
}

export function pacificDate(value: Date | string | null | undefined): string {
	if (!value) return '—';
	return new Date(value).toLocaleDateString('en-US', {
		timeZone: PACIFIC,
		weekday: 'short',
		month: 'short',
		day: 'numeric',
	});
}
