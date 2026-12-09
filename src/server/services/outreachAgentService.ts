import { randomUUID } from 'node:crypto';
import type {
	OutreachInboundClassification,
	OutreachProspectStatus,
	OutreachTrack,
} from '@/prisma/generated/client';
import { normalizeEmail } from '@/server/domain/org-volunteer';
import {
	emailDomain,
	htmlToPlainText,
	isFreemailDomain,
	outreachIdempotencyKey,
	outreachMessageHash,
	outreachOrgKey,
	prospectDomain,
} from '@/server/domain/outreach';
import {
	type BatchProspect,
	type BatchRefusal,
	type BatchRequest,
	batchRefusals,
	classificationEffect,
	classificationSuppressionTarget,
	findBlockingSuppression,
	nextProspectStatus,
	ProspectMovedError,
	type ProspectSubmission,
	REPLY_PAUSE_PREFIX,
	STATUS_FEED_KINDS,
	type StatusFeedKind,
	type StatusFeedQuery,
	UNSENT_MESSAGE_STATUSES,
} from '@/server/domain/outreach-agent';
import { isUniqueViolationOn } from '@/server/lib/prisma-errors';
import {
	applyInboundClassification,
	createAgentBatch,
	createAgentProspect,
	type FeedCursor,
	feedBatches,
	feedInbound,
	feedMessages,
	feedProspects,
	feedSuppressions,
	findBatchProspects,
	findInboundForClassification,
	findLiveProspectBy,
	findSuppressionsFor,
	type ProspectMatchRow,
	type ProspectResearch,
	updateProspectResearch,
} from '@/server/repositories/outreachAgentRepo';

/**
 * The outreach agent API (#325): what Hermes, or whatever replaces it, may do
 * to outreach data. It proposes and records. Approving, scheduling and sending
 * belong to a person on the approval page and to the sender, and nothing here
 * reaches them.
 */

// ---------------------------------------------------------------------------
// Prospects
// ---------------------------------------------------------------------------

/** Statuses whose research the agent may still refresh. */
const RESEARCH_EDITABLE: ReadonlySet<OutreachProspectStatus> = new Set([
	'NEW',
	'NEEDS_CONTACT',
	'MANUAL_REVIEW',
]);

export type ProspectSubmissionResult = {
	index: number;
	id: string | null;
	/**
	 * created: new prospect. updated: research refreshed on the prospect it
	 * matched. locked: matched a prospect already queued or contacted, left as
	 * it was. suppressed: on the suppression list, nothing written.
	 */
	outcome: 'created' | 'updated' | 'locked' | 'suppressed';
	matchedBy: 'orgKey' | 'domain' | 'email' | null;
	track: OutreachTrack | null;
	status: OutreachProspectStatus | null;
};

export async function submitProspects(
	submissions: ProspectSubmission[],
): Promise<ProspectSubmissionResult[]> {
	const results: ProspectSubmissionResult[] = [];
	for (const [index, s] of submissions.entries()) {
		results.push(await submitProspect(index, s));
	}
	return results;
}

async function submitProspect(
	index: number,
	s: ProspectSubmission,
): Promise<ProspectSubmissionResult> {
	const orgKey = outreachOrgKey(s.orgName, s.state);
	const email = s.email ?? null;
	const domain = prospectDomain({ website: s.website, email });

	const research: ProspectResearch = {
		county: s.county ?? null,
		segment: s.segment ?? null,
		priority: s.priority ?? null,
		website: s.website ?? null,
		domain,
		contactName: s.contactName ?? null,
		contactRole: s.contactRole ?? null,
		email,
		phone: s.phone ?? null,
		evidence: s.evidence,
		warnings: s.warnings,
		notes: s.notes ?? null,
	};

	const mailDomain = email ? emailDomain(email) : null;
	const domains = [domain, mailDomain].filter(
		(d, i, all): d is string =>
			d !== null && !isFreemailDomain(d) && all.indexOf(d) === i,
	);
	const found = await findMatch({ orgKey, domains, email });
	const suppressions = await findSuppressionsFor({
		orgKeys: [orgKey, ...(found ? [found.row.orgKey] : [])],
		emails: [email, found?.row.email ?? null].filter(
			(e): e is string => e !== null,
		),
		domains: [...domains, ...(found?.row.domain ? [found.row.domain] : [])],
	});
	const submitted = { orgKey, email, domain };
	if (found) {
		const { row, matchedBy } = found;
		const base = {
			index,
			id: row.id,
			matchedBy,
			track: row.track,
			status: row.status,
		};
		if (
			findBlockingSuppression(row, suppressions) ||
			findBlockingSuppression(submitted, suppressions)
		) {
			return { ...base, outcome: 'suppressed' };
		}
		if (!RESEARCH_EDITABLE.has(row.status))
			return { ...base, outcome: 'locked' };
		// A match by domain or address is the same org under another name: keep
		// its identity (name, key, track) and refresh only the research.
		const updated = await updateProspectResearch(row.id, row.status, research);
		return { ...base, outcome: updated ? 'updated' : 'locked' };
	}

	if (findBlockingSuppression(submitted, suppressions)) {
		return {
			index,
			id: null,
			outcome: 'suppressed',
			matchedBy: null,
			track: null,
			status: null,
		};
	}

	const status: OutreachProspectStatus = email ? 'NEW' : 'NEEDS_CONTACT';
	try {
		const created = await createAgentProspect({
			track: s.track,
			orgName: s.orgName,
			orgKey,
			state: s.state,
			status,
			research,
		});
		return {
			index,
			id: created.id,
			outcome: 'created',
			matchedBy: null,
			track: s.track,
			status,
		};
	} catch (err) {
		// Another request created the same org a moment ago: report that one.
		if (!isUniqueViolationOn(err, 'OutreachProspect_orgKey_live_key'))
			throw err;
		const row = await findLiveProspectBy({ orgKey });
		if (!row) throw err;
		return {
			index,
			id: row.id,
			outcome: 'locked',
			matchedBy: 'orgKey',
			track: row.track,
			status: row.status,
		};
	}
}

async function findMatch(keys: {
	orgKey: string;
	domains: string[];
	email: string | null;
}): Promise<{
	row: ProspectMatchRow;
	matchedBy: 'orgKey' | 'domain' | 'email';
} | null> {
	const byKey = await findLiveProspectBy({ orgKey: keys.orgKey });
	if (byKey) return { row: byKey, matchedBy: 'orgKey' };
	if (keys.domains.length > 0) {
		const byDomain = await findLiveProspectBy({ domain: { in: keys.domains } });
		if (byDomain) return { row: byDomain, matchedBy: 'domain' };
	}
	if (keys.email) {
		const byEmail = await findLiveProspectBy({ email: keys.email });
		if (byEmail) return { row: byEmail, matchedBy: 'email' };
	}
	return null;
}

// ---------------------------------------------------------------------------
// Batches
// ---------------------------------------------------------------------------

export type CreateBatchResult =
	| { ok: true; batchId: string; messageCount: number }
	| { ok: false; code: 'REFUSED'; refusals: BatchRefusal[] }
	| { ok: false; code: 'CONFLICT'; prospectId: string | null };

export async function createBatch(
	request: BatchRequest,
	config: {
		postalAddress: string;
		acceptingTracks: ReadonlySet<OutreachTrack>;
	},
): Promise<CreateBatchResult> {
	const ids = [...new Set(request.entries.map((e) => e.prospectId))];
	const rows = await findBatchProspects(ids);

	const prospects = new Map<string, BatchProspect>();
	const replaceMessageIds: string[] = [];
	for (const row of rows) {
		// Drafts from a rejected batch don't count as touches: they never left,
		// and the prospect may be drafted again.
		const replaceable = row.messages.filter(
			(m) => m.status === 'DRAFT' && m.batch.status === 'REJECTED',
		);
		replaceMessageIds.push(...replaceable.map((m) => m.id));
		prospects.set(row.id, {
			id: row.id,
			track: row.track,
			orgKey: row.orgKey,
			email: row.email,
			domain: row.domain,
			status: row.status,
			existingTouches: row.messages
				.filter((m) => !replaceable.includes(m))
				.map((m) => m.touch),
		});
	}

	const suppressions = await findSuppressionsFor({
		orgKeys: rows.map((r) => r.orgKey),
		emails: rows.flatMap((r) => (r.email ? [normalizeEmail(r.email)] : [])),
		domains: rows.flatMap((r) => (r.domain ? [r.domain] : [])),
	});

	const refusals = batchRefusals({
		request,
		prospects,
		suppressions,
		postalAddress: config.postalAddress,
		acceptingTracks: config.acceptingTracks,
	});
	if (refusals.length > 0) return { ok: false, code: 'REFUSED', refusals };

	const messages = request.entries.flatMap((entry) => {
		// batchRefusals guarantees the prospect exists and has an email.
		const p = prospects.get(entry.prospectId) as BatchProspect;
		const toEmail = p.email as string;
		return entry.touches.map((t) => {
			const id = randomUUID();
			return {
				id,
				prospectId: p.id,
				touch: t.touch,
				toEmail,
				subject: t.subject,
				text: t.text,
				html: t.html,
				payloadHash: outreachMessageHash({
					toEmail,
					subject: t.subject,
					text: t.text,
					html: t.html,
				}),
				idempotencyKey: outreachIdempotencyKey(id),
			};
		});
	});

	try {
		const batch = await createAgentBatch({
			track: request.track,
			prospects: request.entries.map((e) => ({
				id: e.prospectId,
				status: (prospects.get(e.prospectId) as BatchProspect).status,
			})),
			replaceMessageIds,
			messages,
			audit: {
				action: 'OUTREACH_BATCH_CREATED',
				entityType: 'OutreachBatch',
				metadata: {
					via: 'OUTREACH_AGENT_API',
					track: request.track,
					prospects: request.entries.length,
					messages: messages.length,
				},
			},
		});
		return { ok: true, batchId: batch.id, messageCount: messages.length };
	} catch (err) {
		if (err instanceof ProspectMovedError) {
			return { ok: false, code: 'CONFLICT', prospectId: err.prospectId };
		}
		if (isUniqueViolationOn(err, 'OutreachMessage_prospectId_touch_key')) {
			return { ok: false, code: 'CONFLICT', prospectId: null };
		}
		throw err;
	}
}

// ---------------------------------------------------------------------------
// Inbound classification
// ---------------------------------------------------------------------------

export type ClassifyResult =
	| {
			ok: true;
			changed: boolean;
			classification: OutreachInboundClassification;
			suppressed: boolean;
			followUpsSkipped: number;
			followUpsReleased: number;
	  }
	| { ok: false; code: 'NOT_FOUND' }
	| {
			ok: false;
			code: 'ALREADY_CLASSIFIED';
			classification: OutreachInboundClassification;
	  };

/**
 * Record what an inbound message is and apply its effects. A classification is
 * final through the API: the same answer again is a no-op, a different one is
 * refused, because its effects (a suppression, skipped follow-ups) aren't
 * undone by a second opinion. A person corrects it on the approval page.
 */
export async function classifyInbound(
	inboundId: string,
	classification: OutreachInboundClassification,
	note: string | null,
	now: Date = new Date(),
): Promise<ClassifyResult> {
	const inbound = await findInboundForClassification(inboundId);
	if (!inbound) return { ok: false, code: 'NOT_FOUND' };
	if (inbound.classification !== null) {
		return inbound.classification === classification
			? {
					ok: true,
					changed: false,
					classification,
					suppressed: false,
					followUpsSkipped: 0,
					followUpsReleased: 0,
				}
			: {
					ok: false,
					code: 'ALREADY_CLASSIFIED',
					classification: inbound.classification,
				};
	}

	const prospect =
		inbound.prospect && inbound.prospect.deletedAt === null
			? inbound.prospect
			: null;
	const effect = classificationEffect(classification);
	const target = effect.suppression
		? classificationSuppressionTarget({
				reason: effect.suppression,
				fromEmail: inbound.fromEmail,
				prospect,
			})
		: null;
	const nextStatus = prospect
		? nextProspectStatus(prospect.status, effect.prospectStatus)
		: null;

	const result = await applyInboundClassification({
		inboundId,
		classification,
		now,
		suppression:
			effect.suppression && target
				? {
						...target,
						reason: effect.suppression,
						note: note ?? `Classified ${classification} (inbound ${inboundId})`,
					}
				: null,
		prospectStatus:
			prospect && nextStatus
				? { id: prospect.id, from: prospect.status, to: nextStatus }
				: null,
		skipFollowUps:
			prospect && effect.followUps === 'SKIP'
				? {
						prospectId: prospect.id,
						statuses: UNSENT_MESSAGE_STATUSES,
						reason: `CLASSIFIED_${classification}:${inboundId}`,
					}
				: null,
		releaseFollowUps:
			prospect && effect.followUps === 'RELEASE'
				? {
						prospectId: prospect.id,
						pauseReason: `${REPLY_PAUSE_PREFIX}${inboundId}`,
					}
				: null,
		audit: {
			action: 'OUTREACH_INBOUND_CLASSIFIED',
			entityType: 'OutreachInboundMessage',
			entityId: inboundId,
			metadata: {
				via: 'OUTREACH_AGENT_API',
				classification,
				prospectId: prospect?.id ?? null,
				suppression: effect.suppression && target ? effect.suppression : null,
				prospectStatus: nextStatus,
				note,
			},
		},
	});

	if (!result.classified) {
		// Lost a race with another classification: report what won.
		const now2 = await findInboundForClassification(inboundId);
		if (!now2) return { ok: false, code: 'NOT_FOUND' };
		if (now2.classification && now2.classification !== classification) {
			return {
				ok: false,
				code: 'ALREADY_CLASSIFIED',
				classification: now2.classification,
			};
		}
		return {
			ok: true,
			changed: false,
			classification,
			suppressed: false,
			followUpsSkipped: 0,
			followUpsReleased: 0,
		};
	}
	return {
		ok: true,
		changed: true,
		classification,
		suppressed: Boolean(effect.suppression && target),
		followUpsSkipped: result.skipped,
		followUpsReleased: result.released,
	};
}

// ---------------------------------------------------------------------------
// Status feed
// ---------------------------------------------------------------------------

type FeedRow = { id: string; updatedAt: Date };

const FEEDS: Record<StatusFeedKind, (c: FeedCursor) => Promise<FeedRow[]>> = {
	prospects: feedProspects,
	batches: feedBatches,
	messages: feedMessages,
	suppressions: feedSuppressions,
	inbound: feedInbound,
};

/**
 * Rows changed since a cursor, per list. Poll with `since` a minute before the
 * previous response's `serverTime`: a row committed late by a slow
 * transaction carries an earlier `updatedAt`. Rows repeat across polls; dedupe
 * on id.
 */
export async function statusFeed(
	query: StatusFeedQuery,
	now: Date = new Date(),
) {
	const kinds = query.kind ? [query.kind] : [...STATUS_FEED_KINDS];
	const cursor: FeedCursor = {
		since: query.since,
		afterId: query.afterId,
		limit: query.limit,
	};
	const lists = await Promise.all(kinds.map((k) => FEEDS[k](cursor)));

	const body: Record<string, unknown> = { serverTime: now.toISOString() };
	const nextCursors: Partial<
		Record<StatusFeedKind, { since: string; afterId: string }>
	> = {};
	kinds.forEach((kind, i) => {
		const rows = lists[i];
		const truncated = rows.length > query.limit;
		const page = truncated ? rows.slice(0, query.limit) : rows;
		body[kind] = kind === 'inbound' ? page.map(withPlainText) : page;
		const last = page.at(-1);
		if (truncated && last) {
			nextCursors[kind] = {
				since: last.updatedAt.toISOString(),
				afterId: last.id,
			};
		}
	});
	body.nextCursors = nextCursors;
	return body;
}

/** The agent classifies from text; give it text even for HTML-only mail. */
function withPlainText(row: FeedRow) {
	const r = row as FeedRow & { text: string | null; html: string | null };
	const { html, ...rest } = r;
	return { ...rest, text: r.text ?? (html ? htmlToPlainText(html) : null) };
}
