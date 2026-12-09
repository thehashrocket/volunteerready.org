import { z } from 'zod';
import type {
	OutreachInboundClassification,
	OutreachMessageStatus,
	OutreachProspectStatus,
	OutreachSuppressionReason,
	OutreachTouch,
	OutreachTrack,
} from '@/prisma/generated/client';
import { normalizeEmail } from './org-volunteer';
import {
	checkOutreachCopy,
	isFreemailDomain,
	type OutreachCopyIssue,
	TRACK_TOUCHES,
} from './outreach';

/**
 * The agent API's contract (#325): request schemas, and the refusals it makes
 * at submission so the agent hears about a problem when it submits, not on
 * send day. Pure; `outreachAgentService` gathers the rows and calls these.
 *
 * The agent can propose and record. It can never approve, schedule or send,
 * and it can't lift a suppression. Nothing in these schemas carries a status,
 * a window or an approval.
 */

export const OUTREACH_TRACKS = [
	'YOUTH',
	'ANIMAL_WELFARE',
	'FOOD_BANK',
] as const;

export const MAX_PROSPECTS_PER_REQUEST = 100;
/** One batch never holds more first touches than a day's cap. */
export const MAX_PROSPECTS_PER_BATCH = 25;

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max).optional();

export const prospectSubmissionSchema = z.object({
	track: z.enum(OUTREACH_TRACKS),
	orgName: text(200),
	state: z
		.string()
		.trim()
		.regex(/^[A-Za-z]{2}$/, 'Two-letter state code')
		.transform((s) => s.toUpperCase())
		.default('CA'),
	county: optionalText(120),
	segment: optionalText(120),
	priority: optionalText(40),
	website: optionalText(500),
	contactName: optionalText(200),
	contactRole: optionalText(200),
	email: z
		.string()
		.trim()
		.email()
		.max(254)
		.transform(normalizeEmail)
		.optional(),
	phone: optionalText(40),
	evidence: z
		.array(
			z.object({
				url: z.string().trim().url().max(1000),
				quote: optionalText(2000),
				observedAt: optionalText(40),
			}),
		)
		.min(1, 'At least one piece of evidence')
		.max(20),
	warnings: z.array(text(500)).max(20).optional(),
	notes: optionalText(4000),
});
export type ProspectSubmission = z.infer<typeof prospectSubmissionSchema>;

export const prospectsRequestSchema = z.object({
	prospects: z
		.array(prospectSubmissionSchema)
		.min(1)
		.max(MAX_PROSPECTS_PER_REQUEST),
});

const touchCopySchema = z.object({
	touch: z.enum(['T1', 'FU1', 'FU2']),
	subject: text(300),
	// Sized so a full batch (25 prospects, 3 touches) stays under Vercel's
	// 4.5 MB request body limit.
	text: text(10_000),
	html: text(30_000),
});
export type TouchCopy = z.infer<typeof touchCopySchema>;

export const batchRequestSchema = z.object({
	track: z.enum(OUTREACH_TRACKS),
	entries: z
		.array(
			z.object({
				prospectId: text(64),
				touches: z.array(touchCopySchema).min(1).max(3),
			}),
		)
		.min(1)
		.max(MAX_PROSPECTS_PER_BATCH),
});
export type BatchRequest = z.infer<typeof batchRequestSchema>;

export const OUTREACH_CLASSIFICATIONS = [
	'HUMAN_REPLY',
	'OPT_OUT',
	'AUTO_REPLY',
	'BOUNCE_NOTICE',
	'SPAM',
] as const satisfies readonly OutreachInboundClassification[];

export const classifyRequestSchema = z.object({
	classification: z.enum(OUTREACH_CLASSIFICATIONS),
	note: optionalText(2000),
});

export const STATUS_FEED_MAX_LIMIT = 500;
export const STATUS_FEED_DEFAULT_LIMIT = 200;

export const STATUS_FEED_KINDS = [
	'prospects',
	'batches',
	'messages',
	'suppressions',
	'inbound',
] as const;
export type StatusFeedKind = (typeof STATUS_FEED_KINDS)[number];

export type StatusFeedQuery = {
	since: Date;
	/** Tie-breaker for rows sharing `since` as their `updatedAt`. Needs `kind`. */
	afterId: string | null;
	/** One list only, for paging; null returns every list. */
	kind: StatusFeedKind | null;
	limit: number;
};

/**
 * `?since=<ISO>[&kind=messages&afterId=<id>][&limit=200]`. Every list is
 * ordered by (updatedAt, id), so a list that comes back truncated pages on with
 * its own `nextCursor`. `afterId` without `kind` is refused: one id can't be a
 * position in five lists.
 */
export function parseStatusQuery(
	params: URLSearchParams,
): StatusFeedQuery | null {
	const sinceRaw = params.get('since');
	if (!sinceRaw) return null;
	const since = new Date(sinceRaw);
	if (Number.isNaN(since.getTime())) return null;

	const kindRaw = params.get('kind');
	if (
		kindRaw !== null &&
		!(STATUS_FEED_KINDS as readonly string[]).includes(kindRaw)
	) {
		return null;
	}
	const kind = kindRaw as StatusFeedKind | null;

	const afterId = params.get('afterId');
	if (
		afterId !== null &&
		(kind === null || !/^[A-Za-z0-9_-]{1,64}$/.test(afterId))
	) {
		return null;
	}

	const limitRaw = params.get('limit');
	const limit =
		limitRaw === null ? STATUS_FEED_DEFAULT_LIMIT : Number(limitRaw);
	if (!Number.isInteger(limit) || limit < 1 || limit > STATUS_FEED_MAX_LIMIT) {
		return null;
	}
	return { since, afterId, kind, limit };
}

// ---------------------------------------------------------------------------
// Suppression matching
// ---------------------------------------------------------------------------

export type SuppressionRef = {
	orgKey: string | null;
	email: string | null;
	domain: string | null;
	reason: OutreachSuppressionReason;
};

/**
 * The suppression that blocks a prospect, if any: by address, by org key, or
 * by the org's domain. A freemail domain never matches, the same rule reply
 * matching follows — a suppression on gmail.com would block half the list.
 */
export function findBlockingSuppression(
	target: { orgKey: string; email: string | null; domain: string | null },
	suppressions: readonly SuppressionRef[],
): SuppressionRef | null {
	const email = target.email ? normalizeEmail(target.email) : null;
	const domain =
		target.domain && !isFreemailDomain(target.domain)
			? target.domain.toLowerCase()
			: null;
	return (
		suppressions.find(
			(s) =>
				(s.email !== null &&
					email !== null &&
					normalizeEmail(s.email) === email) ||
				(s.orgKey !== null && s.orgKey === target.orgKey) ||
				(s.domain !== null &&
					domain !== null &&
					s.domain.toLowerCase() === domain),
		) ?? null
	);
}

// ---------------------------------------------------------------------------
// Batch refusals
// ---------------------------------------------------------------------------

/** Prospect statuses a first touch may be drafted for. */
const DRAFTABLE: ReadonlySet<OutreachProspectStatus> = new Set([
	'NEW',
	'NEEDS_CONTACT',
]);

export type BatchProspect = {
	id: string;
	track: OutreachTrack;
	orgKey: string;
	email: string | null;
	domain: string | null;
	status: OutreachProspectStatus;
	/** Touches this prospect already has a message for, in any batch. */
	existingTouches: readonly OutreachTouch[];
};

export type BatchRefusal =
	| { prospectId: string; code: 'UNKNOWN_PROSPECT' }
	| { prospectId: string; code: 'DUPLICATE_IN_BATCH' }
	| { prospectId: string; code: 'WRONG_TRACK'; track: OutreachTrack }
	| { prospectId: string; code: 'NO_EMAIL' }
	| {
			prospectId: string;
			code: 'NOT_DRAFTABLE';
			status: OutreachProspectStatus;
	  }
	| { prospectId: string; code: 'PRIOR_FIRST_TOUCH' }
	| {
			prospectId: string;
			code: 'SUPPRESSED';
			reason: OutreachSuppressionReason;
	  }
	| {
			prospectId: string;
			code: 'WRONG_TOUCHES';
			expected: readonly OutreachTouch[];
	  }
	| ({ prospectId: string; code: 'COPY'; touch: OutreachTouch } & {
			issue: OutreachCopyIssue;
	  })
	| { prospectId: null; code: 'TRACK_PAUSED'; track: OutreachTrack };

/**
 * Everything the sender would refuse later, refused now. Returns every
 * problem, not the first, so the agent can fix a whole batch in one pass.
 * An empty list means the batch may be created.
 */
export function batchRefusals(input: {
	request: BatchRequest;
	prospects: ReadonlyMap<string, BatchProspect>;
	suppressions: readonly SuppressionRef[];
	postalAddress: string;
	acceptingTracks: ReadonlySet<OutreachTrack>;
}): BatchRefusal[] {
	const { request } = input;
	const refusals: BatchRefusal[] = [];
	if (!input.acceptingTracks.has(request.track)) {
		refusals.push({
			prospectId: null,
			code: 'TRACK_PAUSED',
			track: request.track,
		});
	}
	const expected = TRACK_TOUCHES[request.track];
	const seen = new Set<string>();
	for (const entry of request.entries) {
		const id = entry.prospectId;
		if (seen.has(id)) {
			refusals.push({ prospectId: id, code: 'DUPLICATE_IN_BATCH' });
			continue;
		}
		seen.add(id);
		const p = input.prospects.get(id);
		if (!p) {
			refusals.push({ prospectId: id, code: 'UNKNOWN_PROSPECT' });
			continue;
		}
		if (p.track !== request.track) {
			refusals.push({ prospectId: id, code: 'WRONG_TRACK', track: p.track });
		}
		if (!p.email) refusals.push({ prospectId: id, code: 'NO_EMAIL' });
		if (p.existingTouches.includes('T1')) {
			refusals.push({ prospectId: id, code: 'PRIOR_FIRST_TOUCH' });
		} else if (!DRAFTABLE.has(p.status)) {
			refusals.push({
				prospectId: id,
				code: 'NOT_DRAFTABLE',
				status: p.status,
			});
		}
		const blocking = findBlockingSuppression(p, input.suppressions);
		if (blocking)
			refusals.push({
				prospectId: id,
				code: 'SUPPRESSED',
				reason: blocking.reason,
			});

		const touches = entry.touches.map((t) => t.touch);
		if (
			touches.length !== expected.length ||
			touches.some((t, i) => t !== expected[i])
		) {
			refusals.push({ prospectId: id, code: 'WRONG_TOUCHES', expected });
		}
		for (const copy of entry.touches) {
			for (const issue of checkOutreachCopy({
				text: copy.text,
				html: copy.html,
				postalAddress: input.postalAddress,
			})) {
				refusals.push({
					prospectId: id,
					code: 'COPY',
					touch: copy.touch,
					issue,
				});
			}
		}
	}
	return refusals;
}

// ---------------------------------------------------------------------------
// Classification effects
// ---------------------------------------------------------------------------

/**
 * Follow-ups paused by an incoming reply carry this `skipReason` prefix
 * (followed by the inbound message id) while HELD. Written by reply intake
 * (PR 5); an AUTO_REPLY classification releases them.
 */
export const REPLY_PAUSE_PREFIX = 'PAUSED_BY_REPLY:';

export type ClassificationEffect = {
	/** A suppression to write, or null. Classification never removes one. */
	suppression: OutreachSuppressionReason | null;
	/** New status for the matched prospect, or null to leave it. */
	prospectStatus: OutreachProspectStatus | null;
	/** What happens to the matched prospect's paused and pending follow-ups. */
	followUps: 'RELEASE' | 'STAY_PAUSED' | 'SKIP';
};

export function classificationEffect(
	classification: OutreachInboundClassification,
): ClassificationEffect {
	switch (classification) {
		case 'HUMAN_REPLY':
			return {
				suppression: 'REPLY',
				prospectStatus: 'IN_CONVERSATION',
				followUps: 'SKIP',
			};
		case 'OPT_OUT':
			return {
				suppression: 'OPT_OUT',
				prospectStatus: 'OPTED_OUT',
				followUps: 'SKIP',
			};
		case 'BOUNCE_NOTICE':
			return {
				suppression: 'BOUNCE',
				prospectStatus: 'BOUNCED',
				followUps: 'SKIP',
			};
		case 'AUTO_REPLY':
			return { suppression: null, prospectStatus: null, followUps: 'RELEASE' };
		case 'SPAM':
			return {
				suppression: null,
				prospectStatus: null,
				followUps: 'STAY_PAUSED',
			};
	}
}

/** Statuses a classification never moves a prospect out of. */
const SETTLED_PROSPECT_STATUSES: ReadonlySet<OutreachProspectStatus> = new Set([
	'OPTED_OUT',
	'COMPLETED',
	'DISQUALIFIED',
]);

/**
 * The status a classification moves a prospect to, or null to leave it. An
 * opt-out always wins (it is the one the law cares about); anything else
 * leaves a settled prospect where it is.
 */
export function nextProspectStatus(
	current: OutreachProspectStatus,
	target: OutreachProspectStatus | null,
): OutreachProspectStatus | null {
	if (target === null || target === current) return null;
	if (target === 'OPTED_OUT') return target;
	return SETTLED_PROSPECT_STATUSES.has(current) ? null : target;
}

/** Message statuses that haven't gone out and can still be stopped. */
export const UNSENT_MESSAGE_STATUSES: readonly OutreachMessageStatus[] = [
	'DRAFT',
	'APPROVED',
	'SCHEDULED',
	'HELD',
];

/** Tracks open to new batches, from `OUTREACH_NEW_BATCH_TRACKS`. */
export function parseAcceptingTracks(
	raw: string | undefined,
): Set<OutreachTrack> {
	// Food bank starts paused (design doc, "Migration from Hermes").
	const value = raw ?? 'YOUTH,ANIMAL_WELFARE';
	return new Set(
		value
			.split(',')
			.map((t) => t.trim().toUpperCase())
			.filter((t): t is OutreachTrack =>
				(OUTREACH_TRACKS as readonly string[]).includes(t),
			),
	);
}

export type SuppressionTarget = {
	prospectId: string | null;
	orgKey: string | null;
	email: string | null;
};

/**
 * What a classification's suppression covers. A reply or an opt-out stops the
 * whole organization; an opt-out from an address we can't tie to a prospect
 * still stops that address. A bounce notice comes from a mailer daemon, so it
 * suppresses the prospect's address that bounced, never the sender, and is
 * skipped when there is no prospect to read it from.
 */
export function classificationSuppressionTarget(input: {
	reason: OutreachSuppressionReason;
	fromEmail: string;
	prospect: { id: string; orgKey: string; email: string | null } | null;
}): SuppressionTarget | null {
	const { reason, prospect } = input;
	const from = normalizeEmail(input.fromEmail) || null;
	switch (reason) {
		case 'OPT_OUT':
			if (prospect)
				return {
					prospectId: prospect.id,
					orgKey: prospect.orgKey,
					email: from,
				};
			return from ? { prospectId: null, orgKey: null, email: from } : null;
		case 'REPLY':
			return prospect
				? { prospectId: prospect.id, orgKey: prospect.orgKey, email: null }
				: null;
		case 'BOUNCE':
			return prospect?.email
				? {
						prospectId: prospect.id,
						orgKey: null,
						email: normalizeEmail(prospect.email),
					}
				: null;
		default:
			return null;
	}
}

/** A prospect changed status between the refusal checks and the batch write. */
export class ProspectMovedError extends Error {
	constructor(readonly prospectId: string) {
		super(`Prospect ${prospectId} changed status while the batch was created`);
		this.name = 'ProspectMovedError';
	}
}
