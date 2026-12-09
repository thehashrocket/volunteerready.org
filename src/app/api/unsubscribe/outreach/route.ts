import { NextResponse } from 'next/server';
import {
	checkOutreachUnsubscribeLink,
	OutreachUnsubscribeConfigError,
	unsubscribeFromOutreach,
} from '@/server/services/outreachUnsubscribeService';

/**
 * One-click unsubscribe for outreach email (#328), the `List-Unsubscribe`
 * target. Same shape as the digest unsubscribe:
 *
 *   GET  shows a confirmation page and changes nothing, because link
 *        prefetchers (Gmail, Apple Mail, Proofpoint) fetch every URL.
 *   POST unsubscribes. RFC 8058 mail clients POST here directly with
 *        `List-Unsubscribe=One-Click`; the page's button POSTs too.
 *
 * The query carries `m` (message id) and `token` (HMAC). `token` is on the
 * Sentry/analytics scrub denylist already.
 */

export const dynamic = 'force-dynamic';

const PAGE_STYLE =
	'font-family:sans-serif;max-width:480px;margin:60px auto;padding:0 24px;color:#1B3C2A;';

function page(status: number, title: string, body: string): NextResponse {
	return new NextResponse(
		`<!doctype html><html><head><title>${title}</title><meta name="robots" content="noindex"></head><body style="${PAGE_STYLE}"><h1 style="font-size:22px;">${title}</h1>${body}</body></html>`,
		{ status, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
	);
}

function params(request: Request) {
	const { searchParams } = new URL(request.url);
	return { m: searchParams.get('m'), token: searchParams.get('token') };
}

const UNAVAILABLE = () =>
	page(
		503,
		'Unsubscribe is unavailable',
		'<p>Please try again later, or reply to the email and we will stop.</p>',
	);
const INVALID = () =>
	page(
		400,
		'This link does not work',
		'<p>Reply to the email instead and we will stop contacting you.</p>',
	);

export async function GET(request: Request): Promise<NextResponse> {
	const { m, token } = params(request);
	let valid: boolean;
	try {
		valid = checkOutreachUnsubscribeLink(m, token).ok;
	} catch (err) {
		if (err instanceof OutreachUnsubscribeConfigError) return UNAVAILABLE();
		throw err;
	}
	if (!valid || !m || !token) return INVALID();
	const action = `/api/unsubscribe/outreach?m=${encodeURIComponent(m)}&token=${encodeURIComponent(token)}`;
	return page(
		200,
		'Stop emails from VolunteerReady',
		`<p style="color:#6B5E4F;">We'll stop contacting your organization.</p><form method="POST" action="${action}"><button type="submit" style="background:#1B3C2A;color:#fff;padding:10px 20px;border:none;border-radius:6px;font-size:15px;cursor:pointer;">Unsubscribe</button></form>`,
	);
}

export async function POST(request: Request): Promise<NextResponse> {
	const { m, token } = params(request);
	if (!m || !token) return INVALID();
	try {
		const result = await unsubscribeFromOutreach(m, token);
		if (!result.ok) return INVALID();
	} catch (err) {
		if (err instanceof OutreachUnsubscribeConfigError) return UNAVAILABLE();
		console.error('[outreach-unsubscribe] failed:', err);
		return page(
			500,
			'Something went wrong',
			'<p>Please try again, or reply to the email and we will stop.</p>',
		);
	}
	return page(
		200,
		'You are unsubscribed',
		"<p>We won't email your organization again.</p>",
	);
}
