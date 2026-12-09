import crypto from 'node:crypto';
import type {
	OutreachBatchStatus,
	OutreachMessageStatus,
	OutreachTouch,
	OutreachTrack,
} from '@/prisma/generated/client';
import { normalizeEmail } from './org-volunteer';

/**
 * Outreach module domain: identity, approval and copy rules.
 *
 * Design: `docs/designs/outreach-module.md` (epic #322). Dates live in
 * `outreach-schedule.ts`, reply matching in `outreach-reply-matching.ts`.
 *
 * Everything here is pure. The rules are the ones Hermes enforced in its
 * one-off scripts, written down once so the agent API (refusing at submission)
 * and the sender (refusing at send time) apply the same check.
 */

/** At most this many outreach emails per Pacific calendar day, all touches. */
export const OUTREACH_DAILY_CAP = 25;

/**
 * Which touches each track sends. Youth sends one follow-up only: its first
 * touch already carries the founding-partner offer, so there is no FU2 to
 * escalate to (outreach-email-templates-v3.md, "California youth-serving").
 */
export const TRACK_TOUCHES: Record<OutreachTrack, readonly OutreachTouch[]> = {
	YOUTH: ['T1', 'FU1'],
	ANIMAL_WELFARE: ['T1', 'FU1', 'FU2'],
	FOOD_BANK: ['T1', 'FU1', 'FU2'],
};

export function trackSendsTouch(
	track: OutreachTrack,
	touch: OutreachTouch,
): boolean {
	return TRACK_TOUCHES[track].includes(touch);
}

// ---------------------------------------------------------------------------
// Organization identity
// ---------------------------------------------------------------------------

/** Corporate suffixes that never distinguish one org from another. */
const ORG_SUFFIXES = new Set([
	'inc',
	'incorporated',
	'llc',
	'corp',
	'corporation',
	'ltd',
	'nfp',
]);

/**
 * The org key: one live prospect per key, across every track (partial unique
 * index `OutreachProspect_orgKey_live_key`).
 *
 * The state is part of the key because org names repeat across states
 * ("Animal Rescue League", "Second Harvest"). The county is deliberately NOT:
 * one org is often listed under several counties, and a county in the key would
 * let it get a first touch from each.
 *
 * Two genuinely different same-named orgs in one state collide. That fails
 * closed — the second can't be added until someone disambiguates the name —
 * which is the right direction for a rule whose job is "never contact an org
 * twice".
 */
export function outreachOrgKey(orgName: string, state: string): string {
	const stateCode = state.trim().toUpperCase();
	if (!/^[A-Z]{2}$/.test(stateCode)) {
		throw new Error(`outreachOrgKey: state must be a two-letter code`);
	}
	const words = orgName
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/&/g, ' and ')
		.replace(/['’]/g, '')
		.replace(/[^a-z0-9]+/g, ' ')
		.trim()
		.split(' ')
		.filter(Boolean);
	if (words[0] === 'the') words.shift();
	while (words.length > 1 && ORG_SUFFIXES.has(words[words.length - 1])) {
		words.pop();
	}
	if (words.length === 0) {
		throw new Error('outreachOrgKey: organization name has no letters');
	}
	return `${stateCode.toLowerCase()}:${words.join('-')}`;
}

/**
 * Consumer mailbox providers. A gmail.com address says nothing about which org
 * it belongs to, so these never become a prospect's `domain` and never match a
 * reply by domain.
 */
export const FREEMAIL_DOMAINS: ReadonlySet<string> = new Set([
	'gmail.com',
	'googlemail.com',
	'yahoo.com',
	'ymail.com',
	'rocketmail.com',
	'hotmail.com',
	'outlook.com',
	'live.com',
	'msn.com',
	'aol.com',
	'icloud.com',
	'me.com',
	'mac.com',
	'comcast.net',
	'sbcglobal.net',
	'att.net',
	'verizon.net',
	'cox.net',
	'charter.net',
	'earthlink.net',
	'protonmail.com',
	'proton.me',
	'gmx.com',
	'mail.com',
	'zoho.com',
	'yandex.com',
]);

export function isFreemailDomain(domain: string): boolean {
	return FREEMAIL_DOMAINS.has(domain.trim().toLowerCase());
}

/** The domain part of an address, lowercased; null if it isn't an address. */
export function emailDomain(email: string): string | null {
	const normalized = normalizeEmail(email);
	const at = normalized.lastIndexOf('@');
	if (at <= 0 || at === normalized.length - 1) return null;
	return normalized.slice(at + 1);
}

/** A website's host without `www.`, or null when it doesn't parse. */
export function websiteDomain(website: string): string | null {
	const trimmed = website.trim();
	if (!trimmed) return null;
	try {
		const url = new URL(
			/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`,
		);
		return url.hostname.toLowerCase().replace(/^www\./, '') || null;
	} catch {
		return null;
	}
}

/**
 * The org's domain for dedupe and reply matching: the website's host first,
 * then the contact's mailbox domain unless it is a freemail provider.
 */
export function prospectDomain(input: {
	website?: string | null;
	email?: string | null;
}): string | null {
	const fromSite = input.website ? websiteDomain(input.website) : null;
	if (fromSite && !isFreemailDomain(fromSite)) return fromSite;
	const fromMail = input.email ? emailDomain(input.email) : null;
	if (fromMail && !isFreemailDomain(fromMail)) return fromMail;
	return null;
}

// ---------------------------------------------------------------------------
// Approval hash
// ---------------------------------------------------------------------------

export type OutreachMessagePayload = {
	toEmail: string;
	subject: string;
	text: string;
	html: string;
};

function sha256(value: string): string {
	return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

/**
 * Hash of exactly what a message will send. Only the recipient is normalized
 * (the sender normalizes it too); subject, text and HTML are hashed byte for
 * byte, because they are sent byte for byte.
 */
export function outreachMessageHash(payload: OutreachMessagePayload): string {
	return sha256(
		JSON.stringify([
			normalizeEmail(payload.toEmail),
			payload.subject,
			payload.text,
			payload.html,
		]),
	);
}

export type ApprovalHashMessage = OutreachMessagePayload & {
	id: string;
	touch: OutreachTouch;
};

/**
 * The batch's approval hash: every message row in the batch, whatever its
 * status, by id, touch and content.
 *
 * Status is deliberately left out. Removing a message after approval sets it
 * SKIPPED, which must not invalidate the rest of the batch; the sender skips it
 * by status. Adding a message, or editing any covered field of any message,
 * changes the hash, and the sender's approval gate then holds the batch.
 */
export function outreachApprovalHash(
	messages: readonly ApprovalHashMessage[],
): string {
	const lines = messages
		.map((m) => `${m.id}\t${m.touch}\t${outreachMessageHash(m)}`)
		.sort();
	return sha256(lines.join('\n'));
}

// ---------------------------------------------------------------------------
// Editing and approval state
// ---------------------------------------------------------------------------

/** A message that has left (or is leaving) the building can't be edited. */
const UNEDITABLE_MESSAGE_STATUSES: ReadonlySet<OutreachMessageStatus> = new Set(
	['SENDING', 'SENT', 'DELIVERED', 'BOUNCED', 'COMPLAINED', 'REPLIED'],
);

export function canEditOutreachMessage(status: OutreachMessageStatus): boolean {
	return !UNEDITABLE_MESSAGE_STATUSES.has(status);
}

/**
 * Any edit to a message's covered fields sends its batch back for approval.
 *
 * That includes a SENT batch whose follow-ups are still pending: its T1s are
 * SENT and are never re-sent, so re-approval only re-authorizes the edited
 * follow-up copy.
 */
export function batchStatusAfterEdit(
	_current: OutreachBatchStatus,
): OutreachBatchStatus {
	return 'PENDING_APPROVAL';
}

// ---------------------------------------------------------------------------
// Copy checks
// ---------------------------------------------------------------------------

export type OutreachCopyIssue =
	| { code: 'MISSING_POSTAL_FOOTER'; part: 'text' | 'html' }
	| { code: 'MISSING_OPT_OUT'; part: 'text' | 'html' }
	| { code: 'LINK_WITHOUT_UTM'; part: 'text' | 'html'; url: string };

/** Wording that tells the recipient how to stop the emails. */
const OPT_OUT_PATTERN =
	/\b(stop contacting|unsubscribe|opt[ -]?out|remove you|take you off)\b/i;

const REQUIRED_UTM = ['utm_source', 'utm_medium', 'utm_campaign'] as const;

/** Our own unsubscribe links carry a token, not tracking. */
const UTM_EXEMPT_PATH = /^\/(api\/)?unsubscribe(\/|$)/;

function isOwnSite(hostname: string): boolean {
	const host = hostname.toLowerCase();
	return host === 'volunteerready.org' || host.endsWith('.volunteerready.org');
}

function decodeEntities(value: string): string {
	return value
		.replace(/&nbsp;/gi, ' ')
		.replace(/&amp;/gi, '&')
		.replace(/&lt;/gi, '<')
		.replace(/&gt;/gi, '>')
		.replace(/&quot;/gi, '"')
		.replace(/&#39;/gi, "'");
}

/** HTML to the words a reader sees, for footer and opt-out checks. */
export function htmlToPlainText(html: string): string {
	return decodeEntities(
		html
			.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
			.replace(/<br\s*\/?>/gi, '\n')
			.replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
			.replace(/<[^>]+>/g, ' '),
	);
}

function collapseWhitespace(value: string): string {
	return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Every http(s) URL in plain text. Trailing sentence punctuation is dropped. */
export function extractTextUrls(text: string): string[] {
	const matches = text.match(/https?:\/\/[^\s<>"')\]]+/gi) ?? [];
	return matches.map((url) => url.replace(/[.,;:!?]+$/, ''));
}

/** Every http(s) href in HTML. */
export function extractHtmlHrefs(html: string): string[] {
	const urls: string[] = [];
	for (const match of html.matchAll(/\bhref\s*=\s*(["'])(.*?)\1/gi)) {
		const href = decodeEntities(match[2].trim());
		if (/^https?:\/\//i.test(href)) urls.push(href);
	}
	return urls;
}

/**
 * True when a link needs UTM tags and lacks one.
 *
 * Only links to volunteerready.org are checked: the tags exist to attribute
 * visits to our own site, and third-party links (the calendar booking link)
 * would only carry them into someone else's analytics.
 */
function lacksUtm(rawUrl: string): boolean {
	let url: URL;
	try {
		url = new URL(rawUrl);
	} catch {
		return false;
	}
	if (!isOwnSite(url.hostname)) return false;
	if (UTM_EXEMPT_PATH.test(url.pathname)) return false;
	return REQUIRED_UTM.some((key) => !url.searchParams.get(key));
}

/**
 * The rules every outreach email must meet before the API accepts it and
 * before the sender sends it: the postal-address footer (CAN-SPAM), an opt-out
 * line, and UTM tags on every link to our site — in BOTH the text and HTML
 * parts, since a recipient sees one or the other.
 *
 * `postalAddress` is passed in (from `OUTREACH_POSTAL_ADDRESS`) rather than
 * hard-coded, so the address isn't in the repo and changes without a deploy.
 * It is compared with whitespace and case collapsed, so line breaks in the
 * footer don't matter.
 */
export function checkOutreachCopy(input: {
	text: string;
	html: string;
	postalAddress: string;
}): OutreachCopyIssue[] {
	const issues: OutreachCopyIssue[] = [];
	const address = collapseWhitespace(input.postalAddress);
	if (!address) {
		throw new Error('checkOutreachCopy: postalAddress is empty');
	}
	const parts = [
		{
			part: 'text' as const,
			words: input.text,
			urls: extractTextUrls(input.text),
		},
		{
			part: 'html' as const,
			words: htmlToPlainText(input.html),
			urls: extractHtmlHrefs(input.html),
		},
	];
	for (const { part, words, urls } of parts) {
		if (!collapseWhitespace(words).includes(address)) {
			issues.push({ code: 'MISSING_POSTAL_FOOTER', part });
		}
		if (!OPT_OUT_PATTERN.test(words)) {
			issues.push({ code: 'MISSING_OPT_OUT', part });
		}
		for (const url of new Set(urls)) {
			if (lacksUtm(url)) issues.push({ code: 'LINK_WITHOUT_UTM', part, url });
		}
	}
	return issues;
}

// ---------------------------------------------------------------------------
// Send identifiers
// ---------------------------------------------------------------------------

/**
 * The Resend idempotency key for a message. Stable per message, so a retried
 * request inside Resend's 24-hour idempotency window can't send twice.
 *
 * Outside that window it protects nothing, which is why a message stuck in
 * SENDING is held for a human and never retried automatically.
 */
export function outreachIdempotencyKey(messageId: string): string {
	return `outreach-message/${messageId}`;
}

/** The Message-ID header the sender sets, so replies can match on it. */
export function outreachMessageIdHeader(
	messageId: string,
	sendingDomain = 'hello.volunteerready.org',
): string {
	return `<outreach.${messageId}@${sendingDomain}>`;
}
