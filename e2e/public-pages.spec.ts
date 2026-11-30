import { expect, type Page, test } from '@playwright/test';
import { LOCATIONS } from '../src/lib/locations';

const PUBLIC_PAGES = [
	'/',
	'/about',
	'/how-it-works',
	'/for/volunteers',
	'/for/nonprofits',
	'/for/coordinators',
	'/for/employers',
	'/for/animal-shelters',
	'/pricing',
	'/screening',
	'/security',
	'/privacy',
	'/terms',
	'/locations',
	...LOCATIONS.map((location) => `/locations/${location.slug}`),
] as const;

test.describe('Public pages smoke', () => {
	for (const path of PUBLIC_PAGES) {
		test(`loads ${path} with 200 + visible h1`, async ({ page }) => {
			const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
			expect(response?.status(), `Status for ${path}`).toBeLessThan(400);

			const h1 = page.locator('h1').first();
			await expect(h1).toBeVisible();
			await expect(h1).not.toBeEmpty();
		});
	}
});

test.describe('/for index navigation', () => {
	const AUDIENCE_LINKS = [
		{ label: 'Nonprofits', href: '/for/nonprofits' },
		{ label: 'Volunteer Coordinators', href: '/for/coordinators' },
		{ label: 'Volunteers', href: '/for/volunteers' },
		{ label: 'Employers', href: '/for/employers' },
		{ label: 'Animal Shelters', href: '/for/animal-shelters' },
	] as const;

	// Match on the row's heading (exact), not the whole link's accessible
	// name (heading + description) — the Animal Shelters row's description
	// contains the word "volunteers", which would collide with the
	// Volunteers row under substring matching.
	function audienceRow(page: Page, label: string) {
		return page
			.locator('main')
			.getByRole('link')
			.filter({ has: page.getByRole('heading', { name: label, exact: true }) });
	}

	test('renders every audience row with correct hrefs', async ({ page }) => {
		await page.goto('/for', { waitUntil: 'domcontentloaded' });

		for (const { label, href } of AUDIENCE_LINKS) {
			const link = audienceRow(page, label);
			await expect(link).toBeVisible();
			await expect(link).toHaveAttribute('href', href);
		}
	});

	test('clicking an audience row navigates to its destination page', async ({
		page,
	}) => {
		await page.goto('/for', { waitUntil: 'domcontentloaded' });

		await audienceRow(page, 'Nonprofits').click();

		await expect(page).toHaveURL(/\/for\/nonprofits$/);
		const h1 = page.locator('h1').first();
		await expect(h1).toBeVisible();
	});
});

test.describe('/locations index navigation', () => {
	function locationRow(page: Page, name: string) {
		return page
			.locator('main')
			.getByRole('link')
			.filter({ has: page.getByRole('heading', { name, exact: true }) });
	}

	test('renders all location rows with correct hrefs', async ({ page }) => {
		await page.goto('/locations', { waitUntil: 'domcontentloaded' });

		for (const location of LOCATIONS) {
			const link = locationRow(page, location.name);
			await expect(link).toBeVisible();
			await expect(link).toHaveAttribute('href', `/locations/${location.slug}`);
		}
	});

	test('clicking a location row navigates to its destination page', async ({
		page,
	}) => {
		await page.goto('/locations', { waitUntil: 'domcontentloaded' });

		const first = LOCATIONS[0];
		await locationRow(page, first.name).click();

		await expect(page).toHaveURL(new RegExp(`/locations/${first.slug}$`));
		const h1 = page.locator('h1').first();
		await expect(h1).toBeVisible();
	});
});

// Value: protects=only coordinatorBlock locations render the county pointer to
// /for/coordinators (one pitch per county); fails_when=the page ignores or
// inverts the flag, or the block links elsewhere; why_new=locations.test.ts
// pins the data flags only, not that the page honours them; seam=none;
// no_claim=copy wording beyond the heading (dev server + static data)
test.describe('Location coordinator block', () => {
	for (const location of LOCATIONS) {
		const shown = Boolean(location.coordinatorBlock);
		test(`${shown ? 'shows' : 'omits'} the coordinator block on /locations/${location.slug}`, async ({
			page,
		}) => {
			await page.goto(`/locations/${location.slug}`, {
				waitUntil: 'domcontentloaded',
			});
			const heading = page.getByRole('heading', {
				name: `For volunteer coordinators in ${location.county}`,
				exact: true,
			});
			if (!shown) {
				await expect(heading).toHaveCount(0);
				return;
			}
			await expect(heading).toBeVisible();
			await expect(
				page
					.locator('section')
					.filter({ has: heading })
					.getByRole('link', { name: 'See how it works' }),
			).toHaveAttribute('href', '/for/coordinators');
		});
	}
});

test.describe('Homepage editorial sections', () => {
	test('renders pillar and differentiator content, not the old card grid', async ({
		page,
	}) => {
		await page.goto('/', { waitUntil: 'domcontentloaded' });

		// A prop-shape regression (e.g. swapping `items={pillars}` for the
		// wrong array) would still pass the generic h1 smoke test — assert
		// the actual content renders.
		await expect(
			page.getByRole('heading', { name: 'Funder-ready reports' }),
		).toBeVisible();
		await expect(
			page.getByRole('heading', { name: 'Shifts, check-ins, and hours' }),
		).toBeVisible();
		await expect(
			page.getByRole('heading', { name: 'Screening and background checks' }),
		).toBeVisible();
		await expect(
			page.getByRole('heading', { name: 'Founder-led setup' }),
		).toBeVisible();
	});
});

// ---------------------------------------------------------------------------
// Marketing screenshot regression guards (issue #139).
//
// ScreenshotSection/AnnotatedScreenshot hide themselves when an image 404s,
// so a broken asset silently deletes the section — no console error, no
// failed h1 check. These tests prove the images actually LOADED. Below-fold
// images are lazy (`loading="lazy"`), so each one must be scrolled into view
// first — a bare goto() + naturalWidth check would pass without ever
// requesting them.
// ---------------------------------------------------------------------------

// Dark-variant images/legends exist in the DOM at all times (issue #139
// follow-up: dark-mode screenshot variants) but are `display:none` in the
// "wrong" theme via `dark:hidden` / `hidden dark:block` — Playwright's
// `:visible` pseudo-class filters to whatever the CURRENT colorScheme
// actually shows, matching what a real user sees.
const MARKETING_IMG_SELECTOR =
	'img[src*="marketing"]:visible, img[srcset*="marketing"]:visible';

const SCREENSHOT_PAGES = [
	{ path: '/', minImages: 3 }, // walkthrough poster + 2 annotated pillar rows (hours pillar is a checklist)
	{ path: '/for/nonprofits', minImages: 1 },
	{ path: '/for/volunteers', minImages: 1 },
	{ path: '/for/employers', minImages: 1 },
	{ path: '/for/animal-shelters', minImages: 1 },
	{ path: '/how-it-works', minImages: 1 },
	{ path: '/screening', minImages: 1 },
	// One representative geo page — all six share `LocationHero`, so a second
	// slug would re-test the same component against the same asset. This entry
	// exists because the hero pointed at `/images/dashboard-screenshot.png`,
	// which has never existed on disk, from the day the location pages shipped
	// until this entry was added. `onError` blanked the hero's right column rather than
	// showing a broken icon, so it degraded quietly on all six lead-capture
	// pages and no test looked. `minImages: 1` is what makes that loud.
	{ path: '/locations/stockton', minImages: 1 },
] as const;

test.describe('Marketing screenshots load', () => {
	for (const { path, minImages } of SCREENSHOT_PAGES) {
		test(`all marketing images on ${path} render with natural size`, async ({
			page,
		}) => {
			await page.goto(path, { waitUntil: 'domcontentloaded' });

			const images = page.locator(MARKETING_IMG_SELECTOR);
			const count = await images.count();
			expect(
				count,
				`${path} should render at least ${minImages} marketing screenshot(s) — a missing asset hides its section silently`,
			).toBeGreaterThanOrEqual(minImages);

			for (let i = 0; i < count; i++) {
				const img = images.nth(i);
				await img.scrollIntoViewIfNeeded();
				await expect(img).toBeVisible();
				await expect
					.poll(
						() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth),
						{
							// Cold dev-server image optimization can exceed the 5s
							// default — match the capture pipeline's settle budget.
							timeout: 15_000,
							message: `image ${i} on ${path} never loaded pixels`,
						},
					)
					.toBeGreaterThan(0);
			}
		});
	}
});

// Dark-mode counterpart: same pages, colorScheme: 'dark', proving the CSS
// swap actually shows the dark variant (not just that it exists on disk —
// src/lib/marketing-screenshots.test.ts already covers that).
test.describe('Marketing screenshots load (dark mode)', () => {
	test.use({ colorScheme: 'dark' });

	// dashboard.png has no dark variant (Tension 1: the one `priority`-loaded
	// hero image, excluded from dark scope) — but it does NOT disappear in
	// dark mode: AnnotatedScreenshot's no-darkSrc path applies no visibility
	// class at all (annotated-screenshot.tsx's `!hasDarkVariant` branch), so
	// the single light image renders unconditionally in both themes. The
	// true dark-mode minimum for every page is therefore identical to
	// SCREENSHOT_PAGES — do NOT subtract 1 for the homepage here, or a
	// genuinely broken dark pillar image can still satisfy the loosened
	// bound and pass silently.
	for (const { path, minImages } of SCREENSHOT_PAGES) {
		test(`all marketing images on ${path} render with natural size`, async ({
			page,
		}) => {
			await page.goto(path, { waitUntil: 'domcontentloaded' });

			const images = page.locator(MARKETING_IMG_SELECTOR);
			const count = await images.count();
			expect(
				count,
				`${path} (dark) should render at least ${minImages} marketing screenshot(s)`,
			).toBeGreaterThanOrEqual(minImages);

			for (let i = 0; i < count; i++) {
				const img = images.nth(i);
				await img.scrollIntoViewIfNeeded();
				await expect(img).toBeVisible();
				await expect
					.poll(
						() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth),
						{ timeout: 15_000, message: `dark image ${i} on ${path} never loaded pixels` },
					)
					.toBeGreaterThan(0);
			}
		});
	}
});

test.describe('Homepage pillar annotations', () => {
	test('markers and legends render for each pillar', async ({ page }) => {
		await page.goto('/', { waitUntil: 'domcontentloaded' });

		// Two annotated pillars (funder reports: 3 annotations, screening: 2);
		// the shifts pillar is a checklist (<ul>), so it has no legend.
		// Numbered markers sit on the image (aria-hidden) with a matching HTML
		// legend list. Dark-variant legends also exist in the DOM (hidden via
		// CSS in light mode) — scope to :visible so this asserts what a
		// light-mode user actually sees.
		const expectedAnnotations = [3, 2];
		const legends = page.locator('main ol:visible');
		await expect(legends).toHaveCount(expectedAnnotations.length);
		for (const [i, count] of expectedAnnotations.entries()) {
			await expect(legends.nth(i).locator('li')).toHaveCount(count);
		}
	});

	test('mobile viewport (375px): legends stack below images, nothing clipped', async ({
		page,
	}) => {
		await page.setViewportSize({ width: 375, height: 812 });
		await page.goto('/', { waitUntil: 'domcontentloaded' });

		const firstPillarImage = page.locator(MARKETING_IMG_SELECTOR).nth(1); // 0 = walkthrough video poster
		await firstPillarImage.scrollIntoViewIfNeeded();
		await expect(firstPillarImage).toBeVisible();

		// The image (and the markers positioned over it) must fit the viewport
		// width — an overflow here means the annotation frame broke the layout.
		const box = await firstPillarImage.boundingBox();
		expect(box).not.toBeNull();
		expect(box?.width ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(375);

		const firstLegend = page.locator('main ol:visible').first();
		await firstLegend.scrollIntoViewIfNeeded();
		await expect(firstLegend).toBeVisible();
		await expect(firstLegend.locator('li').first()).toBeVisible();
	});
});

test.describe('how-it-works / screening annotations', () => {
	const ANNOTATED_PAGES = ['/how-it-works', '/screening'] as const;

	for (const path of ANNOTATED_PAGES) {
		test(`markers and legend render on ${path}`, async ({ page }) => {
			await page.goto(path, { waitUntil: 'domcontentloaded' });

			// Each page has exactly one annotated ScreenshotSection, so exactly
			// one VISIBLE legend with 3 numbered callouts. /screening's
			// screener.png also has a dark variant (a second legend exists in
			// the DOM, hidden via CSS in light mode) — :visible scopes this to
			// what a light-mode user actually sees.
			const legends = page.locator('main ol:visible');
			await expect(legends).toHaveCount(1);
			await expect(legends.first().locator('li')).toHaveCount(3);
		});
	}
});

/**
 * REGRESSION for the v0.28.0.0 update-banner false positive.
 *
 * `SwUpdateBanner` listened for `controllerchange`, which fires on the
 * uncontrolled -> controlled transition — i.e. on a FIRST VISIT, not on a
 * deploy. So every first-time visitor to the marketing site was told "New
 * version available. Reload." about the page they had just opened. It survived
 * eight releases because a fresh Playwright context is exactly that path, and
 * `capture.spec.ts` was CSS-hiding the banner on every screenshot run.
 *
 * Playwright gives each test a fresh context, so this IS the real reproduction
 * — which is why decision 18 let this one keep its claim while relabelling the
 * mocked update-detection e2e.
 *
 * HONEST STATUS: with the component deleted this currently cannot fail, and
 * that is the point of writing it now rather than later — it is the guard the
 * replacement prompt (T5/T6) gets built against, in the spirit of decision 37.
 * The CI-runnable half lives in `src/components/sw-update-banner.guard.test.ts`,
 * because e2e is not in CI here. Do not delete this as redundant with that one:
 * the guard checks the source tree, this checks what a browser actually paints.
 */
test.describe('first visit shows no update prompt', () => {
	const RELOAD_PROMPT_TEXT = /new version available|reload to update/i;

	test('a fresh context on / is uncontrolled and prompts nothing', async ({
		page,
	}) => {
		await page.goto('/', { waitUntil: 'domcontentloaded' });

		// Proves this test is exercising the FIRST-VISIT path rather than
		// passing because the context happened to already be controlled. This
		// is the reproduction condition; without it the assertion below is
		// true for an uninteresting reason.
		const wasUncontrolled = await page.evaluate(
			() =>
				!('serviceWorker' in navigator) ||
				navigator.serviceWorker.controller === null,
		);
		expect(wasUncontrolled, 'fresh context must start uncontrolled').toBe(true);

		// Proves the page actually rendered, so "no prompt" is not "no page".
		await expect(page.locator('h1').first()).toBeVisible();

		// Let SwRegister install and claim — the exact window in which the old
		// banner fired. A bare assertion without this wait would pass before
		// the bug had a chance to happen.
		await page.waitForTimeout(1500);

		await expect(page.getByText(RELOAD_PROMPT_TEXT)).toHaveCount(0);
	});
});

/**
 * The update check belongs to the signed-in app and must not reach the public
 * marketing site at all.
 *
 * Two separate properties, and the weaker one is the one a reader assumes:
 * that no prompt is VISIBLE. The stronger — and the reason this exists — is
 * that no REQUEST is made. `/api/version` is `force-dynamic` and `no-store`,
 * so every call is an uncachable function invocation; a hook mounted one layout
 * too high would put one on every marketing page view, for a prompt that is
 * gated off and could never render. Nothing about that failure is visible on
 * the page, which is exactly why it is asserted here rather than eyeballed.
 */
test.describe('public pages do not run the update check', () => {
	const SAMPLE = ['/', '/pricing', '/for/nonprofits'] as const;

	for (const path of SAMPLE) {
		test(`${path} issues zero /api/version requests`, async ({ page }) => {
			const calls: string[] = [];
			page.on('request', (request) => {
				if (request.url().includes('/api/version')) calls.push(request.url());
			});

			await page.goto(path, { waitUntil: 'domcontentloaded' });
			// The hook checks on mount, so the request would already be in flight
			// by load; the settle window covers the visibility/focus listeners too.
			await page.waitForLoadState('networkidle');
			await page.waitForTimeout(500);

			// Proves the page actually rendered, so "zero requests" is not "no
			// page" — the same reason the first-visit regression asserts an h1.
			await expect(page.locator('h1').first()).toBeVisible();
			expect(calls, `${path} called /api/version`).toEqual([]);
			await expect(page.getByTestId('app-update-prompt')).toHaveCount(0);
		});
	}
});
