import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

const sessionCookieNames = [
	'__Secure-next-auth.session-token',
	'next-auth.session-token',
];

export function proxy(req: NextRequest) {
	// Segment-boundary match, so this agrees with `config.matcher` below.
	// A bare `startsWith('/app')` would also gate `/apply/[orgSlug]` — the
	// public volunteer application flow — if the matcher ever reached it (#188).
	const path = req.nextUrl.pathname;
	if (path !== '/app' && !path.startsWith('/app/')) {
		return NextResponse.next();
	}

	const hasSessionCookie = sessionCookieNames.some((name) =>
		req.cookies.has(name),
	);

	if (!hasSessionCookie) {
		const signInUrl = new URL('/login', req.url);
		signInUrl.searchParams.set('callbackUrl', req.nextUrl.pathname);
		return NextResponse.redirect(signInUrl);
	}

	const response = NextResponse.next();
	response.headers.set('x-pathname', req.nextUrl.pathname);
	return response;
}

export const config = {
	matcher: ['/app/:path*'],
};
