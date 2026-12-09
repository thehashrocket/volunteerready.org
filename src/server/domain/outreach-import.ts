import type {
	OutreachInboundClassification,
	OutreachProspectStatus,
	OutreachSuppressionReason,
	OutreachTouch,
	OutreachTrack,
} from '@/prisma/generated/client';
import { type CsvRecord, parseCsvRecords } from './csv';
import {
	emailDomain,
	isFreemailDomain,
	outreachMessageHash,
	outreachOrgKey,
	prospectDomain,
	websiteDomain,
} from './outreach';
import {
	extractEmailAddress,
	matchOutreachReply,
} from './outreach-reply-matching';
import { pacificInstant } from './outreach-schedule';

/**
 * One-time import of Hermes's outreach records (#324, design doc "Migration
 * from Hermes"). Pure: files in, a plan out. `outreachImportService` writes the
 * plan; `scripts/import-outreach.ts` reads the files and prints the report.
 *
 * What comes over:
 *   - Prospects, from both the `*_new_prospects.csv` research files and the
 *     `*_outreach_tracker.csv` send trackers, merged on the org key. The tracker
 *     row wins where both exist, because it carries the lead id and the status.
 *   - Every touch Hermes SENT, as an `OutreachMessage` with its Resend id, in one
 *     `IMPORT` batch per track. History only: the batch is `SENT`, and nothing
 *     in it is ever sent again.
 *   - Suppressions: `do_not_contact.csv`, the approved complaint baseline in
 *     `reply_handling_policy.json`, and every tracker row that opted out,
 *     bounced or is in conversation.
 *   - Handled replies from `reply_handling_actions.json`, as inbound messages
 *     already classified and forwarded, so nothing is forwarded twice.
 *
 * What deliberately does not:
 *   - Follow-ups Hermes has scheduled but not sent. Hermes drains those before
 *     cutover; the app only sends batches approved in the app. They're counted
 *     in the report so the operator can see how many are still in flight.
 *   - `*_inbound_replies.csv`. Those rows carry no Resend receiving id, so they
 *     can't dedupe against what the app receives, and their effect (opt-outs,
 *     conversations) is already in the tracker status and `do_not_contact.csv`.
 *
 * Hermes's timestamps (`2026-06-18T08:16:37`) carry no zone. They were written
 * on the operator's laptop, so they are read as Pacific time.
 */

export const IMPORT_TRACKS = ['ANIMAL_WELFARE', 'FOOD_BANK', 'YOUTH'] as const;

/** Hermes's file name stem per track. */
export const TRACK_FILE_STEM: Record<OutreachTrack, string> = {
	ANIMAL_WELFARE: 'animal_welfare',
	FOOD_BANK: 'food_bank',
	YOUTH: 'youth_serving',
};

/** Stands in for follow-up copy Hermes rendered at send time and never stored. */
export const IMPORTED_COPY_UNAVAILABLE =
	'[Sent by Hermes before the app took over outreach; the copy was not recorded.]';

export const PROSPECT_COLUMNS = [
	'date_found',
	'County/Region',
	'Organization',
	'Email',
	'Phone',
	'Address',
	'Website',
	'Who to talk to / contact',
	'Source URL',
	'Notes',
	'Priority',
	'Organization Segment',
	'outreach_status',
] as const;

export const TRACKER_COLUMNS = [
	'lead_id',
	'send_status',
	'County',
	'Organization',
	'Organization Segment',
	'Priority',
	'Email',
	'Phone',
	'Website',
	'Suggested Contact',
	'subject',
	'body_text',
	'sent_at',
	'resend_email_id',
	'followup_1_sent_at',
	'followup_1_resend_email_id',
	'followup_1_due',
	'followup_2_sent_at',
	'followup_2_resend_email_id',
	'followup_2_due',
	'notes',
] as const;

export const DNC_COLUMNS = [
	'lead_id',
	'organization',
	'domain',
	'email',
	'reason',
	'source',
] as const;

export class OutreachImportFormatError extends Error {}

export type Row = { line: number; get: (column: string) => string };

/**
 * CSV text to rows keyed by header. Refuses a file missing any column the
 * import reads, rather than importing blanks: a renamed column in Hermes's
 * tracker would otherwise turn every sent email into a "never sent" prospect.
 */
export function readCsvRows(
	text: string,
	required: readonly string[],
	label: string,
): Row[] {
	const records: CsvRecord[] = parseCsvRecords(text);
	const header = records[0];
	if (!header) throw new OutreachImportFormatError(`${label} is empty.`);
	const index = new Map(header.fields.map((name, i) => [name.trim(), i]));
	const missing = required.filter((name) => !index.has(name));
	if (missing.length > 0) {
		throw new OutreachImportFormatError(
			`${label} is missing column(s): ${missing.join(', ')}.`,
		);
	}
	return records.slice(1).map((record) => ({
		line: record.line,
		get: (column: string) => {
			const i = index.get(column);
			return i === undefined ? '' : (record.fields[i] ?? '').trim();
		},
	}));
}

// ---------------------------------------------------------------------------
// Input and plan types
// ---------------------------------------------------------------------------

export type ComplaintRecord = {
	recipient: string;
	leadId: string | null;
	providerId: string | null;
	organization: string | null;
};

export type ReplyActionRecord = {
	receivingIds: string[];
	rfcMessageId: string | null;
	receivedAt: string[];
	classification: string;
	organization: string | null;
	sender: string;
	forwardStatus: string | null;
	forwardProviderId: string | null;
	forwardSubject: string | null;
};

export type ImportInput = {
	prospects: Record<OutreachTrack, Row[]>;
	trackers: Record<OutreachTrack, Row[]>;
	doNotContact: Row[];
	complaints: ComplaintRecord[];
	replies: ReplyActionRecord[];
};

export type PlannedProspect = {
	orgKey: string;
	externalLeadId: string | null;
	track: OutreachTrack;
	orgName: string;
	state: string;
	county: string | null;
	segment: string | null;
	priority: string | null;
	website: string | null;
	domain: string | null;
	contactName: string | null;
	email: string | null;
	phone: string | null;
	evidence: { url: string; observedAt: string | null }[] | null;
	notes: string | null;
	status: OutreachProspectStatus;
};

export type PlannedMessage = {
	orgKey: string;
	track: OutreachTrack;
	touch: OutreachTouch;
	toEmail: string;
	subject: string;
	text: string;
	html: string;
	payloadHash: string;
	idempotencyKey: string;
	sentAt: Date;
	resendId: string | null;
};

export type PlannedSuppression = {
	orgKey: string | null;
	email: string | null;
	domain: string | null;
	reason: OutreachSuppressionReason;
	note: string;
	/**
	 * Complaints in Hermes's approved baseline are history, not a new alarm: they
	 * import acknowledged, or the complaint brake would latch on the first run.
	 */
	acknowledged: boolean;
};

export type PlannedInbound = {
	resendReceivingId: string;
	/** The other receiving ids of the same message (one reply, two aliases). */
	aliasReceivingIds: string[];
	rfcMessageId: string | null;
	fromEmail: string;
	subject: string;
	receivedAt: Date;
	orgKey: string | null;
	classification: OutreachInboundClassification | null;
	forwardedAt: Date | null;
	forwardResendId: string | null;
};

export type ImportProblem = {
	severity: 'error' | 'warning';
	source: string;
	message: string;
};

export type ImportPlan = {
	prospects: PlannedProspect[];
	messages: PlannedMessage[];
	suppressions: PlannedSuppression[];
	inbound: PlannedInbound[];
	/** Follow-ups due but unsent, left for Hermes to drain. */
	pendingFollowUps: {
		orgKey: string;
		track: OutreachTrack;
		touch: OutreachTouch;
		due: string;
	}[];
	problems: ImportProblem[];
};

// ---------------------------------------------------------------------------
// Field parsing
// ---------------------------------------------------------------------------

const TRACKER_STATUS: Record<string, OutreachProspectStatus> = {
	sent: 'CONTACTED',
	completed: 'COMPLETED',
	opted_out: 'OPTED_OUT',
	bounced: 'BOUNCED',
	in_conversation: 'IN_CONVERSATION',
	needs_contact: 'NEEDS_CONTACT',
	manual_review: 'MANUAL_REVIEW',
};

/** Research-file statuses that mean "never contact". Anything else is NEW. */
const PROSPECT_STATUS: Record<string, OutreachProspectStatus> = {
	opted_out: 'OPTED_OUT',
	out_of_footprint: 'DISQUALIFIED',
	duplicate_prospect: 'DISQUALIFIED',
	duplicate_existing_prospect: 'DISQUALIFIED',
};

/** The state in a US address (`…, Modesto, CA 95354`), else California. */
export function stateFromAddress(address: string): string {
	const match = /\b([A-Z]{2})\s+\d{5}(?:-\d{4})?\b/.exec(address);
	return match ? match[1] : 'CA';
}

/** Hermes's zone-less `YYYY-MM-DDTHH:MM:SS`, read as Pacific time. */
export function parseHermesTimestamp(value: string): Date | null {
	const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(
		value.trim(),
	);
	if (!m) return null;
	return pacificInstant(m[1], {
		hour: Number(m[2]),
		minute: Number(m[3]),
		second: Number(m[4] ?? 0),
	});
}

function blankToNull(value: string): string | null {
	return value === '' ? null : value;
}

function emailOrNull(value: string): string | null {
	const address = extractEmailAddress(value);
	return address && emailDomain(address) ? address : null;
}

/**
 * Hermes sometimes kept two contacts in one cell (`a@x.org; b@x.org`). The
 * schema has one contact address, so the first is kept and the rest go into
 * the prospect's notes. A reply from another one still matches by the org's
 * domain, and the org key stops a second first touch either way.
 */
export function splitEmails(value: string): string[] {
	return value
		.split(/[;,\s]+/)
		.map((part) => emailOrNull(part))
		.filter((address): address is string => address !== null);
}

function textToHtml(text: string): string {
	const escaped = text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
	return escaped
		.split(/\n{2,}/)
		.map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`)
		.join('');
}

function inboundClassification(
	value: string,
): OutreachInboundClassification | null {
	switch (value) {
		case 'human':
			return 'HUMAN_REPLY';
		case 'opt_out':
			return 'OPT_OUT';
		case 'auto_reply':
			return 'AUTO_REPLY';
		case 'bounce':
			return 'BOUNCE_NOTICE';
		case 'spam':
			return 'SPAM';
		default:
			return null;
	}
}

function dncReason(reason: string, source: string): OutreachSuppressionReason {
	const text = `${reason} ${source}`.toLowerCase();
	if (text.includes('complain')) return 'COMPLAINT';
	if (
		text.includes('opt_out') ||
		text.includes('opt-out') ||
		text.includes('removal')
	) {
		return 'OPT_OUT';
	}
	return 'DNC';
}

// ---------------------------------------------------------------------------
// The plan
// ---------------------------------------------------------------------------

const TOUCHES = [
	{ touch: 'T1', sentAt: 'sent_at', resendId: 'resend_email_id', due: null },
	{
		touch: 'FU1',
		sentAt: 'followup_1_sent_at',
		resendId: 'followup_1_resend_email_id',
		due: 'followup_1_due',
	},
	{
		touch: 'FU2',
		sentAt: 'followup_2_sent_at',
		resendId: 'followup_2_resend_email_id',
		due: 'followup_2_due',
	},
] as const;

/** Statuses after which Hermes sends nothing more, so a due date is moot. */
const SEQUENCE_ENDED: ReadonlySet<OutreachProspectStatus> = new Set([
	'COMPLETED',
	'OPTED_OUT',
	'BOUNCED',
	'IN_CONVERSATION',
]);

export function buildOutreachImportPlan(input: ImportInput): ImportPlan {
	const problems: ImportProblem[] = [];
	const prospects = new Map<string, PlannedProspect>();
	/** Org keys that came from a tracker row, and from which one. */
	const trackerSource = new Map<string, string>();
	const leadIdToKey = new Map<string, string>();
	const messages: PlannedMessage[] = [];
	const pendingFollowUps: ImportPlan['pendingFollowUps'] = [];

	const keyFor = (
		name: string,
		state: string,
		source: string,
	): string | null => {
		try {
			return outreachOrgKey(name, state);
		} catch {
			problems.push({
				severity: 'error',
				source,
				message: `Unusable organization name "${name}".`,
			});
			return null;
		}
	};

	// Trackers first: they're the record of what was sent.
	for (const track of IMPORT_TRACKS) {
		const label = `${TRACK_FILE_STEM[track]}_outreach_tracker.csv`;
		for (const row of input.trackers[track]) {
			const source = `${label}:${row.line}`;
			const leadId = row.get('lead_id');
			const orgName = row.get('Organization');
			const orgKey = keyFor(orgName, 'CA', source);
			if (!orgKey) continue;
			if (!leadId) {
				problems.push({
					severity: 'error',
					source,
					message: 'Tracker row has no lead_id.',
				});
				continue;
			}
			const earlier = trackerSource.get(orgKey);
			if (earlier) {
				// Two tracker rows for one org is the double first touch this whole
				// module exists to prevent. Refuse rather than pick one.
				problems.push({
					severity: 'error',
					source,
					message: `"${orgName}" is also tracked at ${earlier}. One organization, two sequences.`,
				});
				continue;
			}
			trackerSource.set(orgKey, source);
			leadIdToKey.set(leadId, orgKey);

			const rawStatus = row.get('send_status');
			let status = TRACKER_STATUS[rawStatus];
			if (!status) {
				problems.push({
					severity: 'warning',
					source,
					message: `Unknown send_status "${rawStatus}"; imported as MANUAL_REVIEW.`,
				});
				status = 'MANUAL_REVIEW';
			}
			const [email = null, ...otherEmails] = splitEmails(row.get('Email'));
			const trackerNotes = [
				row.get('notes'),
				otherEmails.length > 0 ? `Also on file: ${otherEmails.join(', ')}` : '',
			].filter(Boolean);
			const website = blankToNull(row.get('Website'));
			prospects.set(orgKey, {
				orgKey,
				externalLeadId: leadId,
				track,
				orgName,
				state: 'CA',
				county: blankToNull(row.get('County')),
				segment: blankToNull(row.get('Organization Segment')),
				priority: blankToNull(row.get('Priority')),
				website,
				domain: prospectDomain({ website, email }),
				contactName: blankToNull(row.get('Suggested Contact')),
				email,
				phone: blankToNull(row.get('Phone')),
				evidence: null,
				notes: trackerNotes.length > 0 ? trackerNotes.join('\n') : null,
				status,
			});

			let previousSent = true;
			for (const t of TOUCHES) {
				const sentAtRaw = row.get(t.sentAt);
				const resendId = blankToNull(row.get(t.resendId));
				const sentAt = sentAtRaw ? parseHermesTimestamp(sentAtRaw) : null;
				if (sentAtRaw && !sentAt) {
					problems.push({
						severity: 'error',
						source,
						message: `Unreadable ${t.sentAt} "${sentAtRaw}".`,
					});
					previousSent = false;
					continue;
				}
				if (!sentAt) {
					if (resendId) {
						problems.push({
							severity: 'error',
							source,
							message: `${t.touch} has a Resend id but no ${t.sentAt}.`,
						});
					}
					const due = t.due ? row.get(t.due) : '';
					if (due && previousSent && !SEQUENCE_ENDED.has(status)) {
						pendingFollowUps.push({ orgKey, track, touch: t.touch, due });
					}
					previousSent = false;
					continue;
				}
				if (!previousSent) {
					problems.push({
						severity: 'error',
						source,
						message: `${t.touch} was sent but the touch before it was not.`,
					});
					continue;
				}
				if (!email) {
					problems.push({
						severity: 'error',
						source,
						message: `${t.touch} was sent but the row has no valid Email.`,
					});
					continue;
				}
				if (!resendId) {
					problems.push({
						severity: 'warning',
						source,
						message: `${t.touch} has no Resend id; delivery status can't be joined for it.`,
					});
				}
				const isT1 = t.touch === 'T1';
				const subject = isT1 ? row.get('subject') : IMPORTED_COPY_UNAVAILABLE;
				const text = isT1 ? row.get('body_text') : IMPORTED_COPY_UNAVAILABLE;
				const html = textToHtml(text);
				messages.push({
					orgKey,
					track,
					touch: t.touch,
					toEmail: email,
					subject,
					text,
					html,
					payloadHash: outreachMessageHash({
						toEmail: email,
						subject,
						text,
						html,
					}),
					idempotencyKey: `import/${leadId}/${t.touch}`,
					sentAt,
					resendId,
				});
			}
		}
	}

	// Research files: fill in prospects the trackers don't have, and evidence
	// for the ones they do.
	for (const track of IMPORT_TRACKS) {
		const label = `${TRACK_FILE_STEM[track]}_new_prospects.csv`;
		const seenHere = new Set<string>();
		for (const row of input.prospects[track]) {
			const source = `${label}:${row.line}`;
			const orgName = row.get('Organization');
			const state = stateFromAddress(row.get('Address'));
			const orgKey = keyFor(orgName, state, source);
			if (!orgKey) continue;
			const sourceUrl = blankToNull(row.get('Source URL'));
			const evidence = sourceUrl
				? [{ url: sourceUrl, observedAt: blankToNull(row.get('date_found')) }]
				: null;
			const existing = prospects.get(orgKey);
			if (existing) {
				if (seenHere.has(orgKey) || existing.track !== track) {
					problems.push({
						severity: 'warning',
						source,
						message: `Duplicate of "${existing.orgName}" (${existing.track}); merged.`,
					});
				}
				seenHere.add(orgKey);
				if (!existing.evidence && evidence) existing.evidence = evidence;
				continue;
			}
			seenHere.add(orgKey);
			const [email = null] = splitEmails(row.get('Email'));
			const website = blankToNull(row.get('Website'));
			prospects.set(orgKey, {
				orgKey,
				externalLeadId: null,
				track,
				orgName,
				state,
				county: blankToNull(row.get('County/Region')),
				segment: blankToNull(row.get('Organization Segment')),
				priority: blankToNull(row.get('Priority')),
				website,
				domain: prospectDomain({ website, email }),
				contactName: blankToNull(row.get('Who to talk to / contact')),
				email,
				phone: blankToNull(row.get('Phone')),
				evidence,
				notes: blankToNull(row.get('Notes')),
				status: PROSPECT_STATUS[row.get('outreach_status')] ?? 'NEW',
			});
		}
	}

	// Suppressions
	const suppressions = new Map<string, PlannedSuppression>();
	const addSuppression = (s: PlannedSuppression) => {
		const id = `${s.reason}|${s.email ?? ''}|${s.email ? '' : (s.orgKey ?? '')}|${s.email || s.orgKey ? '' : (s.domain ?? '')}`;
		if (!suppressions.has(id)) suppressions.set(id, s);
	};

	for (const row of input.doNotContact) {
		const source = `do_not_contact.csv:${row.line}`;
		const leadKey = leadIdToKey.get(row.get('lead_id')) ?? null;
		const orgName = row.get('organization');
		const orgKey = leadKey ?? (orgName ? keyFor(orgName, 'CA', source) : null);
		const email = emailOrNull(row.get('email'));
		const rawDomain = row.get('domain').toLowerCase();
		const domain =
			rawDomain && !isFreemailDomain(rawDomain)
				? (websiteDomain(rawDomain) ?? rawDomain)
				: null;
		if (!orgKey && !email && !domain) {
			problems.push({
				severity: 'error',
				source,
				message: 'Row names no organization, email or domain.',
			});
			continue;
		}
		const reason = dncReason(row.get('reason'), row.get('source'));
		addSuppression({
			orgKey,
			email,
			domain,
			reason,
			note: [row.get('reason'), row.get('source')].filter(Boolean).join(' — '),
			acknowledged: reason === 'COMPLAINT',
		});
	}

	for (const complaint of input.complaints) {
		const email = emailOrNull(complaint.recipient);
		const orgKey = complaint.leadId
			? (leadIdToKey.get(complaint.leadId) ?? null)
			: null;
		if (!email && !orgKey) {
			problems.push({
				severity: 'error',
				source: 'reply_handling_policy.json',
				message: `Complaint for "${complaint.recipient}" names no usable address.`,
			});
			continue;
		}
		addSuppression({
			orgKey,
			email,
			domain: null,
			reason: 'COMPLAINT',
			note: `Approved complaint baseline${complaint.providerId ? `, Resend email ${complaint.providerId}` : ''}`,
			acknowledged: true,
		});
	}

	const STATUS_SUPPRESSION: Partial<
		Record<OutreachProspectStatus, OutreachSuppressionReason>
	> = {
		OPTED_OUT: 'OPT_OUT',
		BOUNCED: 'BOUNCE',
		IN_CONVERSATION: 'REPLY',
	};
	for (const p of prospects.values()) {
		const reason = STATUS_SUPPRESSION[p.status];
		if (!reason) continue;
		addSuppression({
			orgKey: p.orgKey,
			email: p.email,
			domain: null,
			reason,
			note: `Hermes status ${p.status}${p.externalLeadId ? ` (${p.externalLeadId})` : ''}`,
			acknowledged: false,
		});
	}

	// Handled replies
	const prospectRefs = [...prospects.values()].map((p) => ({
		id: p.orgKey,
		email: p.email,
		domain: p.domain,
	}));
	const inbound: PlannedInbound[] = [];
	const seenRfc = new Set<string>();
	for (const reply of input.replies) {
		const [first, ...aliases] = reply.receivingIds;
		const receivedAtRaw = reply.receivedAt[0];
		const receivedAt = receivedAtRaw ? new Date(receivedAtRaw) : null;
		if (!first || !receivedAt || Number.isNaN(receivedAt.getTime())) {
			problems.push({
				severity: 'error',
				source: 'reply_handling_actions.json',
				message: `Reply from "${reply.sender}" has no receiving id or received time.`,
			});
			continue;
		}
		if (reply.rfcMessageId && seenRfc.has(reply.rfcMessageId)) continue;
		if (reply.rfcMessageId) seenRfc.add(reply.rfcMessageId);
		const match = matchOutreachReply(
			{ from: reply.sender, inReplyTo: null, references: [] },
			[],
			prospectRefs,
		);
		const orgKey =
			match && match.prospectIds.length === 1 ? match.prospectIds[0] : null;
		if (!orgKey) {
			problems.push({
				severity: 'warning',
				source: 'reply_handling_actions.json',
				message: `Reply from "${reply.sender}" (${reply.organization ?? 'no organization'}) matched ${match ? 'more than one prospect' : 'no prospect'}; imported unmatched.`,
			});
		}
		const forwarded = reply.forwardStatus === 'verified';
		inbound.push({
			resendReceivingId: first,
			aliasReceivingIds: aliases,
			rfcMessageId: reply.rfcMessageId,
			fromEmail: extractEmailAddress(reply.sender) ?? reply.sender,
			subject: reply.forwardSubject?.replace(/^Fwd:\s*/i, '') ?? '',
			receivedAt,
			orgKey,
			classification: inboundClassification(reply.classification),
			forwardedAt: forwarded ? receivedAt : null,
			forwardResendId: forwarded ? reply.forwardProviderId : null,
		});
	}

	return {
		prospects: [...prospects.values()],
		messages,
		suppressions: [...suppressions.values()],
		inbound,
		pendingFollowUps,
		problems,
	};
}

// ---------------------------------------------------------------------------
// Reconciliation report
// ---------------------------------------------------------------------------

export type ImportCounts = {
	prospectsByTrackAndStatus: Record<string, number>;
	messagesByTrackAndTouch: Record<string, number>;
	suppressionsByReason: Record<string, number>;
	inbound: number;
	pendingFollowUps: number;
	errors: number;
	warnings: number;
};

function tally<T>(
	items: readonly T[],
	key: (item: T) => string,
): Record<string, number> {
	const out: Record<string, number> = {};
	for (const item of items) {
		const k = key(item);
		out[k] = (out[k] ?? 0) + 1;
	}
	return Object.fromEntries(
		Object.entries(out).sort(([a], [b]) => a.localeCompare(b)),
	);
}

export function countImportPlan(plan: ImportPlan): ImportCounts {
	return {
		prospectsByTrackAndStatus: tally(
			plan.prospects,
			(p) => `${p.track} ${p.status}`,
		),
		messagesByTrackAndTouch: tally(
			plan.messages,
			(m) => `${m.track} ${m.touch}`,
		),
		suppressionsByReason: tally(plan.suppressions, (s) => s.reason),
		inbound: plan.inbound.length,
		pendingFollowUps: plan.pendingFollowUps.length,
		errors: plan.problems.filter((p) => p.severity === 'error').length,
		warnings: plan.problems.filter((p) => p.severity === 'warning').length,
	};
}

/** Normalizes the JSON shapes Hermes wrote into import records. */
export function readComplaintBaseline(policy: unknown): ComplaintRecord[] {
	const reconciled = (
		policy as { complaint_reconciliation?: { reconciled_complaints?: unknown } }
	)?.complaint_reconciliation?.reconciled_complaints;
	if (!Array.isArray(reconciled)) {
		throw new OutreachImportFormatError(
			'reply_handling_policy.json has no complaint_reconciliation.reconciled_complaints list.',
		);
	}
	return reconciled.map((c: Record<string, unknown>) => ({
		recipient: String(c.recipient ?? ''),
		leadId: typeof c.lead_id === 'string' ? c.lead_id : null,
		providerId: typeof c.provider_id === 'string' ? c.provider_id : null,
		organization: typeof c.organization === 'string' ? c.organization : null,
	}));
}

export function readReplyActions(actions: unknown): ReplyActionRecord[] {
	const replies = (actions as { replies?: unknown })?.replies;
	if (!Array.isArray(replies)) {
		throw new OutreachImportFormatError(
			'reply_handling_actions.json has no replies list.',
		);
	}
	return replies.map((r: Record<string, unknown>) => {
		const forwarding = (r.forwarding ?? {}) as Record<string, unknown>;
		const payload = (forwarding.payload ?? {}) as Record<string, unknown>;
		const strings = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
		return {
			receivingIds: strings(r.receiving_ids),
			rfcMessageId:
				typeof r.original_rfc_message_id === 'string'
					? r.original_rfc_message_id
					: null,
			receivedAt: strings(r.received_at),
			classification: String(r.classification ?? ''),
			organization: typeof r.organization === 'string' ? r.organization : null,
			sender: String(r.sender ?? ''),
			forwardStatus:
				typeof forwarding.status === 'string' ? forwarding.status : null,
			forwardProviderId:
				typeof forwarding.provider_id === 'string'
					? forwarding.provider_id
					: null,
			forwardSubject:
				typeof payload.subject === 'string' ? payload.subject : null,
		};
	});
}
