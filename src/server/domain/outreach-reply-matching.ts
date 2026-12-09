import type { OutreachReplyMatchKind } from '@/prisma/generated/client';
import { normalizeEmail } from './org-volunteer';
import { emailDomain, isFreemailDomain } from './outreach';

/**
 * Tying a received email to the prospect it came from.
 *
 * Three rules, strongest first, and the first that matches wins:
 *   1. HEADER  — an id in In-Reply-To or References is one we sent.
 *   2. ADDRESS — the sender's address is a prospect's contact address.
 *   3. DOMAIN  — the sender's domain is a prospect's domain (or a subdomain of
 *                it). A prospect has two: its website's and its contact
 *                mailbox's, which differ for most city shelters (site
 *                haywardanimals.org, mail at hayward-ca.gov). Never for
 *                freemail domains: half the small rescues on the list use
 *                gmail.com, so a domain match there names a stranger.
 *
 * A match pauses that org's pending follow-ups before anyone classifies the
 * message, so the matcher returns EVERY prospect a rule matches rather than
 * guessing one: pausing an extra org costs a day, sending a follow-up after a
 * reply costs the relationship. The service stores `prospectId` only when
 * exactly one matched.
 */

export type SentMessageRef = {
	id: string;
	prospectId: string;
	messageIdHeader: string | null;
	resendId: string | null;
};

export type ProspectRef = {
	id: string;
	email: string | null;
	domain: string | null;
};

export type InboundRef = {
	from: string;
	inReplyTo: string | null;
	references: readonly string[];
};

export type ReplyMatch = {
	kind: OutreachReplyMatchKind;
	prospectIds: string[];
	/** The sent message a header pointed at (HEADER matches only). */
	messageId: string | null;
};

/** Domains whose mail is ours, not a prospect's. */
const OWN_DOMAIN = 'volunteerready.org';

function isOwnDomain(domain: string): boolean {
	return domain === OWN_DOMAIN || domain.endsWith(`.${OWN_DOMAIN}`);
}

/**
 * The bare address in a From/To value: `Jane <jane@x.org>` → `jane@x.org`.
 * Null when there's no address in it.
 */
export function extractEmailAddress(value: string): string | null {
	const angled = /<([^<>\s]+@[^<>\s]+)>/.exec(value);
	const candidate = angled ? angled[1] : value.trim();
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate)) return null;
	return normalizeEmail(candidate);
}

/** True when an address is at volunteerready.org or one of its subdomains. */
export function isVolunteerReadyAddress(value: string): boolean {
	const address = extractEmailAddress(value);
	if (!address) return false;
	const domain = emailDomain(address);
	return domain !== null && isOwnDomain(domain);
}

/** The ids in a Message-ID list header, without angle brackets. */
export function parseMessageIds(header: string | null | undefined): string[] {
	if (!header) return [];
	const bracketed = [...header.matchAll(/<([^<>\s]+)>/g)].map((m) => m[1]);
	if (bracketed.length > 0) return bracketed;
	return header.split(/\s+/).filter((token) => token.includes('@'));
}

function stripBrackets(id: string): string {
	return id.trim().replace(/^<|>$/g, '');
}

function unique(values: string[]): string[] {
	return [...new Set(values)].sort();
}

export function matchOutreachReply(
	inbound: InboundRef,
	sent: readonly SentMessageRef[],
	prospects: readonly ProspectRef[],
): ReplyMatch | null {
	// 1. HEADER. In-Reply-To first: it names the message being answered, while
	// References can carry the whole thread.
	const ids = [
		...parseMessageIds(inbound.inReplyTo),
		...inbound.references.flatMap((r) => parseMessageIds(r)),
	];
	for (const id of ids) {
		const hit = sent.find(
			(m) =>
				(m.messageIdHeader !== null &&
					stripBrackets(m.messageIdHeader) === id) ||
				// Some providers build the delivered Message-ID from the provider's
				// own id; accept it in the local part as a fallback.
				(m.resendId !== null && id.split('@')[0] === m.resendId),
		);
		if (hit) {
			return {
				kind: 'HEADER',
				prospectIds: [hit.prospectId],
				messageId: hit.id,
			};
		}
	}

	const from = extractEmailAddress(inbound.from);
	if (!from) return null;

	// 2. ADDRESS
	const byAddress = prospects.filter(
		(p) => p.email !== null && normalizeEmail(p.email) === from,
	);
	if (byAddress.length > 0) {
		return {
			kind: 'ADDRESS',
			prospectIds: unique(byAddress.map((p) => p.id)),
			messageId: null,
		};
	}

	// 3. DOMAIN
	const domain = emailDomain(from);
	if (!domain || isFreemailDomain(domain) || isOwnDomain(domain)) return null;
	const byDomain = prospects.filter((p) =>
		prospectDomains(p).some((pd) => domain === pd || domain.endsWith(`.${pd}`)),
	);
	if (byDomain.length > 0) {
		return {
			kind: 'DOMAIN',
			prospectIds: unique(byDomain.map((p) => p.id)),
			messageId: null,
		};
	}
	return null;
}

/** A prospect's org domains: its stored domain and its mailbox's, never freemail. */
function prospectDomains(p: ProspectRef): string[] {
	const candidates = [p.domain, p.email ? emailDomain(p.email) : null];
	return unique(
		candidates
			.filter((d): d is string => d !== null)
			.map((d) => d.toLowerCase())
			.filter((d) => !isFreemailDomain(d) && !isOwnDomain(d)),
	);
}
