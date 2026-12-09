import { NextResponse } from 'next/server';
import { bearerTokenMatches } from '@/server/domain/resend-webhook';

/**
 * Bearer-token check for `/api/outreach/*`, the agent's API. Same contract as
 * `/api/resend/events`: 503 until `OUTREACH_AGENT_TOKEN` is set, 401 without
 * the right `Authorization: Bearer` header.
 *
 * The token is read from the header only. A request that also carries one in
 * the query string is refused outright, even with a valid header: a URL lands
 * in access logs, browser history and Sentry, so the habit gets broken on the
 * first call rather than tolerated.
 */

const TOKEN_QUERY_KEYS = [
	'token',
	'access_token',
	'auth',
	'authorization',
	'key',
	'api_key',
];

export const NO_STORE = { 'Cache-Control': 'no-store' } as const;

export function json(body: unknown, status = 200): NextResponse {
	return NextResponse.json(body, { status, headers: NO_STORE });
}

/** A response to return, or null when the caller is the agent. */
export function refuseUnlessAgent(req: Request): NextResponse | null {
	const expected = process.env.OUTREACH_AGENT_TOKEN;
	if (!expected) return json({ error: 'Not configured' }, 503);
	const params = new URL(req.url).searchParams;
	if (
		[...params.keys()].some((k) => TOKEN_QUERY_KEYS.includes(k.toLowerCase()))
	) {
		return json(
			{ error: 'Send the token in the Authorization header, never the URL' },
			401,
		);
	}
	if (!bearerTokenMatches(req.headers.get('authorization'), expected)) {
		return json({ error: 'Unauthorized' }, 401);
	}
	return null;
}

/** The parsed JSON body, or null when it isn't JSON. */
export async function readJson(req: Request): Promise<unknown | null> {
	try {
		return await req.json();
	} catch {
		return null;
	}
}

/** Zod issues as path + message, without echoing submitted values back. */
export function issues(error: {
	issues: { path: PropertyKey[]; message: string }[];
}) {
	return error.issues.map((i) => ({
		path: i.path.map(String).join('.'),
		message: i.message,
	}));
}
