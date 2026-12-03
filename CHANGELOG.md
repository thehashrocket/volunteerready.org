# Changelog

All notable changes to this project will be documented in this file.

## [0.46.3.1] - 2026-12-03

**The design guide now matches the rounded call-to-action buttons on the public site.**

### Changed

- The design guide now says the pill-shaped call-to-action buttons on the
  homepage, pricing and other public pages are deliberate, along with the
  matching buttons on the public sign-up forms and the referral page. Buttons
  inside the app and on the volunteer application form keep their standard
  rounded corners.
  Nothing on the site looks different; the guide now matches it.

## [0.46.3.0] - 2026-12-02

**The Volunteers link in the staff menu and the Volunteers page now always agree on which organization you're working in.**

### Fixed

- The staff menu and the Volunteers and Shifts pages now work out your
  current organization the same way. Before, the menu could show a
  Volunteers link for one organization while the page itself checked another.
- If the app can't confirm who a support admin is viewing as, it now shows a
  minimal menu with no organization or company links, instead of falling back
  to the admin's own. The admin also stays where they are instead of being
  sent to the new-organization setup screen.

## [0.46.2.0] - 2026-12-02

**Public volunteer application pages stay open to everyone, even if site routing changes later.**

### Fixed

- The sign-in check for the staff app now applies only to `/app` and the
  pages under it. Before, it matched anything whose address began with
  "/app", so a future routing change could have sent anyone opening a public
  `/apply` link or the application status page to sign in instead of letting
  them apply.

## [0.46.1.0] - 2026-12-02

**Call-to-action buttons on public pages read properly in dark mode.**

### Fixed

- The outlined "See how it works" style buttons on the green call-to-action
  band no longer turn into a grey filled pill in dark mode. They stay
  see-through with a light border, as they look in light mode.
- Hovering those outlined buttons no longer turns their label near-black on
  the green band, in either theme.
- Every call-to-action button on the homepage, pricing, about, security,
  screening, stories, location and "for" pages, plus the referral page, now
  takes its colours from the site theme instead of fixed white, so a future
  theme change reaches all of them at once.

## [0.46.0.3] - 2026-12-01

**The /screening calculator only asks for what it uses.**

### Removed

- The "Active volunteers" slider on the /screening calculator. It never fed
  the estimate, so dragging it changed nothing and looked broken. The
  calculator now asks only for hours a week spent on manual tracking.

## [0.46.0.2] - 2026-12-01

**The /screening calculator no longer promises a savings figure.**

### Changed

- The calculator still estimates what manual tracking costs and shows the Pro
  price, but no longer says the difference comes "back in your budget every
  year". That assumed VolunteerReady removes every hour of manual tracking,
  which we cannot show yet. It now says the time saved depends on the program.

## [0.46.0.1] - 2026-12-01

**The /screening cost calculator shows the real price for background checks.**

### Fixed

- The calculator on /screening said VolunteerReady costs $29/mo ($348/year).
  Background checks run on Pro, so it now shows $149/mo ($1,788/year).
- Plan prices live in one place, so the pricing page and the calculator cannot
  disagree. A test now also fails on any hard-coded price constant that is not
  a real plan price.

## [0.46.0.0] - 2026-11-30

**Volunteer coordinators get their own page, and the nonprofit page only
claims what the product does.**

### Added

- A new page at /for/coordinators speaks to the person who runs a volunteer
  program day to day. It covers screening, shift scheduling, QR check-in,
  volunteer hours and credentials that carry over, then lists what each plan
  costs. It links to sign-up and to a 20-minute demo.
- The San Joaquin County, Stanislaus County, Sacramento and Fresno landing
  pages show a short block for volunteer coordinators that links to the new
  page.
- The /for page lists volunteer coordinators alongside the other audiences.

### Removed

- The /for/nonprofits page no longer shows a quote from an executive
  director. VolunteerReady has no customers yet, so the quote was a
  placeholder.

### Changed

- On /for/nonprofits, the no-shows and funder-report sections describe
  what the product does (self sign-up, shift reminders, check-in, roster
  export) instead of promising results. The setup answers on /for/nonprofits
  and /for/animal-shelters no longer give a time estimate.

### Fixed

- The /screening page title and its link preview no longer advertise
  background checks at $29/mo, and the /for/animal-shelters FAQ no longer
  says paid plans start at $29/month. Starter is $49/month and background
  checks run on Pro at $149/month. A test now fails if any public page quotes
  a monthly price the plans do not charge.

## [0.45.2.1] - 2026-11-12

**The About page links to the founder's own site.**

### Added

- Jason's founder card on the About page links to jasonshultz.com, below his
  bio.

## [0.45.2.0] - 2026-11-12

**Google Analytics counts visitors who accept cookies again.**

Google Analytics reported "no data received". Every page view went out
before the visitor's cookie choice was applied, as a consent-denied ping
that Google leaves out of its reports, so even visitors who had accepted
analytics cookies were never counted.

### Fixed

- A visitor who accepted analytics cookies on an earlier visit is counted
  from their first page view.
- A visitor who clicks Accept is counted for the page they accepted on.
  That page is counted once, even if they change their choice and accept
  again.
- Accept works in browsers that block storage, such as Safari private mode.
  The choice applies for the rest of that page.

### Changed

- Pages opened from one-time invite, credential-claim and status links are
  not recorded by Google Analytics or Vercel Analytics. Google Analytics
  starts counting on the next page of the visit. Other page addresses and
  referrers are masked with the same rules as error reporting.

## [0.45.1.0] - 2026-10-14

**The daily dependency scan now tells a platform admin when it finds something, stops running, or is switched off.**

The scheduled `pnpm audit` scan found two open advisories on 2026-10-12 and
reported them only through GitHub's own workflow-failure email, which nobody
read. The run on 2026-10-05 was cancelled before any step ran and reported
nothing at all. The scan already had a heartbeat cron, but it only checked
that the scan could be started, never how it ended.

### Added

- **Result alerts.** Each day the `advisory-scan-heartbeat` cron reads the
  latest completed scan on `main` before starting a new one. It sends a
  `[Security]` email to the platform admins when that scan:
  - **failed** (the check found an advisory, or a setup step failed),
  - **did not finish** (cancelled, timed out, skipped or failed to start),
  - **never completed**,
  - **stopped running** (the last run is more than 48 hours old), or
  - was **disabled** by hand in GitHub.

  Each email has its own subject, a link to the run and the right next
  step. The cron still starts a fresh scan, then records the run as failed,
  so the Sentry cron monitor reports it too. The email repeats every day
  until a scan passes.
- An unreadable GitHub response (an error, non-JSON, or an unexpected shape)
  is reported as a heartbeat fault, and the day's scan is still started.

### Changed

- The scan and its heartbeat now run **daily** (13:00 and 14:00 UTC) instead
  of weekly. `scripts/advisories-gate.test.ts` keeps both daily.
- A workflow someone disabled by hand is never re-enabled or started. It
  gets one daily "is disabled" email instead of two misleading ones.
- The heartbeat-fault email's subject changed from
  `[Security] advisory-scan-heartbeat failed to dispatch` to
  `[Security] advisory-scan-heartbeat failed`, because it now covers every
  GitHub call the heartbeat makes. Update any inbox filter that matched the
  old subject.

### Fixed

- `docs/conventions/ci-and-deploy.md` no longer says `/app/admin/health`
  flags a heartbeat that fails three days running. That page reads only the
  newest 50 cron runs across all jobs, so it cannot see a daily job's
  streak. The fix is tracked in `docs/TODOS.md`.

## [0.45.0.1] - 2026-10-13

**Two dependency security updates. Nothing changes for anyone using the site.**

`pnpm audit` flagged two high-severity advisories in packages we pull in
indirectly, before GitHub had raised Dependabot alerts for them. `main`'s CI
security gate would have failed on its next run.

### Fixed

- `vue` and its `@vue/*` packages move to 3.5.44 (they arrive as an optional
  peer of Vercel Analytics) and `source-map-js` to 1.2.2 (via the Sentry build
  plugin's webpack and postcss). Both are inside their parents' declared
  ranges, so the fix is a lockfile update with no new `pnpm.overrides` entry.
  `pnpm audit` and the advisory gate are clean again.
- A few other indirect packages moved a patch version along the same path
  (`postcss` 8.5.30 for that webpack copy, `acorn`, `watchpack`, browserslist
  data). The docs site's VitePress still pins `@vue/shared` 3.5.41 next to
  3.5.44; that copy is not affected by either advisory.

## [0.45.0.0] - 2026-10-05

**New organizations start with the default screening questions again, and the platform org's startup check stops failing on every cold start.**

From v0.22.0.0 the platform org's 5 default screener questions predated the
`isTemplate` column and were never marked as templates. Signup copies the
templates, so new orgs got no questions until the next deploy's backfill, and
the reference-data boot guard collided on `ScreenerQuestion (orgId, key)` on
every cold start.

### Fixed

- **The default questions are templates again.** Migration
  `20261004120000_mark_platform_questions_as_templates` marks the 5 default
  keys on the platform org. The boot guard and the deploy seed apply the same
  repair, marking existing default rows before creating any that are missing,
  so neither collides with the old rows.
- **The boot guard knows when the templates are incomplete.** It reports
  healthy only when every default key is a template on the platform org, so a
  missing or unmarked default is repaired. Each of its steps runs on its own:
  a failed skill-catalog seed no longer stops the template repair. Failures
  reach Sentry (at most once per 10 minutes per instance, the template step
  first, tagged with the step).
- **Signup warns when it copies nothing.** `createOrg` runs the boot guard
  before choosing the slug and sends a Sentry warning naming the org if no
  questions were copied.
- **Template readers only read the platform org's templates.** Signup and the
  platform catalog editor no longer pick up an `isTemplate` flag on another
  org's row.
- **The platform org stays internal.** `platform` is a reserved slug, and the
  platform org has no public apply form, listing, slug-history redirect or
  sitemap entry. Applications to it, or to an org id that does not exist, are
  refused as not found (an unknown id used to fail with a server error).

### Changed

- The platform admin catalog editor now lists the 5 default questions (they
  were hidden while unmarked).

### Tests

- An integration suite recreates the pre-template state against Postgres and
  checks the migration, the boot guard and the deploy seed each repair it,
  including a deleted default; the template readers stay on the platform org;
  and the platform org is refused on every public path. It refuses any
  non-local database and restores the dev database's platform questions even
  after a killed run.

### Docs

- `docs/post-deploy-checks.md`: count the active default templates on
  production, watch the runtime logs for `Boot guard failed`, and check the
  next signup.

## [0.44.0.0] - 2026-10-05

**Organization context, Checkr connect and the org feedback survey link were reworked. Most people will notice nothing; a Checkr connect left half-finished across the deploy needs starting again.**

### Changed

- **Your active organization always comes from your memberships.** The
  request context, the signed-in session and server-rendered pages share one
  rule (`resolveOrgContext`). A saved organization counts only while you
  belong to it; otherwise your oldest membership is used. People who are not
  on any organization's staff have no organization context, so organization
  settings (including profile notification settings) are not available to
  them.
- **The server reads exactly the session cookie you signed in with**, and only
  uses its session record when it belongs to you.
- **Connecting Checkr needs an org admin, and finishing it in the same browser
  session within 15 minutes.** A connect started before this release comes
  back with "Security check failed" once; starting it again works.
- **Org feedback survey links open through a short redirect** that keeps the
  link's code out of the address bar, the page and analytics. Links keep
  working after an organization renames its slug, each answer is capped at
  2,000 characters, and your answers stay in the form if sending fails.

### Fixed

- The internal platform organization no longer appears on the referral page
  or in social preview images, including through an old slug.
- A signed-out return from Checkr goes to the login page instead of a missing
  page.
- A repeated `org` parameter on the survey page, or an unusual survey type,
  shows the invalid-link page instead of an error.

### Tests

- Organization context from memberships in the request context, the session
  callback and server pages; session-cookie selection for each `NEXTAUTH_URL`
  shape; the Checkr connect state, role and sign-in redirect; the survey link,
  cookie, page, action and length cap; platform-organization guards; an e2e of
  the survey link, a reload and answers kept after a refusal.

### Docs

- `docs/post-deploy-checks.md`: sign in on production as an org owner right
  after the deploy and confirm the dashboard, settings and billing load.

## [0.43.12.0] - 2026-10-03

**Sentry now alerts when a scheduled job fails or stops running. Nothing changes for anyone using the site.**

The last P3 from the Sentry 11 upgrade: cron monitors had never covered the
App Router crons.

### Added

- **A Sentry cron monitor for each of the 8 scheduled jobs.** `withCronAuth`,
  the wrapper every cron route already uses, runs each job inside
  `Sentry.withMonitor`: a check-in when the job starts and an ok or error
  check-in when it ends. The schedule comes from `vercel.json`, so the monitor
  and Vercel's scheduler always agree. Check-ins are sent only after the
  CRON_SECRET check, so a request that fails it never reports to a monitor.
  The closing check-in is flushed (about two seconds at most) before the job
  responds, so a run is never lost to the function being suspended.

### Changed

- **Sentry's automatic Vercel cron monitoring stays off.** It starts a
  check-in before any app code runs, on anything carrying Vercel's user agent,
  and only for traced requests. The dead `webpack` block (including the old
  `automaticVercelMonitors`, which Turbopack ignores) is gone from
  `next.config.ts`.

### Tests

- `withCronAuth`: no check-in for a refused request; the monitor and its
  vercel.json schedule for an authenticated one; a failing job reported as a
  failure; a flush after every authenticated run; a failed flush never
  changes the response. `scripts/cron-monitor-schedules.test.ts` checks every
  cron route's job name against vercel.json. `scripts/next-config-sentry.test.ts`
  keeps the automatic monitoring and the webpack block out.

### Docs

- `docs/post-deploy-checks.md`: a check that all 8 monitors appear with
  check-ins after the deploy.
- `docs/TODOS.md`: the cron P3 closed.

## [0.43.11.0] - 2026-10-03

**The billing page tells an organization what to do when its subscription is stuck, and the Stripe reconcile tool can no longer time out.**

Two follow-ups left open by the 0.43.8.0 billing fix.

### Changed

- **`/app/billing` asks Stripe which subscriptions could still bill**, using
  the same rule checkout refuses on (`getOrgBillingStatus()`). An organization
  whose subscription is unpaid, paused, incomplete or past due now sees a line
  saying what to do, instead of Upgrade buttons that checkout would refuse. The
  page shows a loading state and an error card rather than briefly offering
  upgrades. It asks Stripe at most once a minute per tab, and falls back to the
  stored subscription if Stripe cannot be reached. Only this page calls
  Stripe: the plan gate and the background-checks page keep reading the plan
  from the database (`billing.getBillingStatus`); the billing page has its own
  `billing.getBillingPageStatus`. The billing router no longer queries the
  database directly.
- **The admin Stripe reconcile processes 50 events per click** and offers
  Continue while events remain in the window. A failed batch can be retried
  from where it stopped. The window start stays fixed across batches and never
  reaches back more than 720 hours. The window cannot change while a batch is
  running.

### Tests

- `getOrgBillingStatus` for each status, an unknown future status, the
  paying-subscription-first rule and the Stripe-error fallback. Reconcile
  batches, the cursor, a failed replay mid-batch, an empty page and the
  720-hour limit. The router forwarding the cursor. The billing page's
  guidance, loading and error states. Each was checked by reverting it and
  watching a test fail.

### Docs

- `docs/post-deploy-checks.md`: a check that the billing page's Stripe call
  works after deploy.
- `docs/TODOS.md`: both follow-ups closed.

## [0.43.10.0] - 2026-10-03

**Error monitoring no longer receives the private links people use to join, claim or check on things. Nothing changes for anyone using the site.**

Invite links, credential-claim links, application-status links and a few
sign-in and unsubscribe links carry a one-off token in their URL. Sentry
recorded those URLs in several places, as Sentry 10 did before the 11 upgrade.
This was the P2 left open by that upgrade.

### Changed

- **One scrubber for every URL Sentry records** (`src/lib/sentry-url-scrub.ts`).
  It masks the token in `/invite/…`, `/invite/company/…` and
  `/credentials/claim/…` paths, including percent-encoded copies inside
  another URL. It also masks the values of `token`, `code`, `state`, `email`,
  `callbackUrl` and tRPC `input` query parameters, including prefixed and
  HTML-escaped forms. Stack-trace bundle paths are left alone, so source maps
  keep working.
- **Server and edge** error events have their request URL, query string,
  headers, `contexts` (where Next puts the raw request path), extras, tags,
  breadcrumbs and exception messages scrubbed. A new `beforeSendSpan` scrubs
  every span's name and attributes. Two request headers that carry route
  parameters in an encoded form are no longer collected.
- **Browser** error events, breadcrumbs, spans and replay events go through the
  same scrubber. Session replay is not recorded on a page whose URL carries a
  token, and stops before an in-app navigation to one. A logged error object is
  copied before its message is scrubbed, so the app's own error is never
  changed.

### Tests

- `src/lib/sentry-url-scrub.test.ts` covers every pattern and event shape.
  `src/instrumentation-client.test.ts` pins the browser config, including
  replay staying off on token pages. `scripts/sentry-data-collection.test.ts`
  pins the server and edge scrubbers and streamed spans. Each scrubber, pattern
  and rule was checked by removing it and watching a test fail.

### Docs

- `docs/post-deploy-checks.md`: browser and server checks that a token page's
  events show `[Filtered]` and have no replay.
- `docs/TODOS.md`: the P2 is closed.

## [0.43.9.0] - 2026-10-03

**Billing problems that used to fail silently now tell someone. Nothing changes for anyone using the site.**

Two follow-ups from the 0.43.8.0 billing fix.

### Changed

- **A Stripe price the app cannot map now alerts the platform admins.** This
  is usually a missing or wrong `STRIPE_PRICE_ID_*` env var, or a customer on
  an older price. The webhook still answers 500, so Stripe keeps retrying for
  up to three days and the plan catches up on its own once the price maps. Now
  an email names the price, the event and the Stripe customer, so someone
  knows to fix it. It goes out for events under an hour old, so a retry days
  later does not email again. Every delivery is also logged under
  `[billing] unknown-stripe-price`, which stays visible if the email cannot
  be sent.
- **A webhook whose signature does not verify is now logged** (never the
  request body). If every delivery fails, the log points at
  `STRIPE_WEBHOOK_SECRET`. There is no email for this: anyone can send an
  unsigned request to the endpoint.
- The webhook route comment no longer claims Stripe skips retries on a 400;
  it retries any non-2xx response.

### Tests

- The alert fires for a fresh unknown-price event and not for an old retry
  or any other failure. The error is still rethrown, and the tagged log line
  is written on every delivery. The alert names the price, event, customer
  and env vars and is sent as critical. The signature warning never contains
  the request body. Each was checked by reverting it and watching a test fail.

### Docs

- `docs/post-deploy-checks.md`: the webhook troubleshooting paragraph names
  the new log lines and the alert email.
- `docs/TODOS.md`: the two follow-ups are closed.

## [0.43.8.0] - 2026-10-03

**Paid plans now always match what the organization is actually paying for in Stripe.**

Found while reviewing the `stripe` 23 upgrade (#249). The plan tier was taken
from each webhook's own copy of the subscription, so the tier could end up
wrong whenever Stripe events arrived out of order, a subscription stopped
paying, or an organization held more than one subscription. Nobody was on a
paid plan when this shipped, so no existing plan needed correcting.

### Fixed

- **The plan comes from every subscription the customer holds.** Each
  subscription event lists the customer's subscriptions from Stripe and applies
  the best paying one (active, trialing or past due; highest tier, then
  newest). Anything else, including unpaid, paused and incomplete, means Free.
  Event order no longer matters, for live webhooks or the admin reconcile tool.
- **Paused and resumed subscriptions now change the plan.** Stripe's
  `customer.subscription.paused` and `.resumed` events were previously ignored.
- **Two events for one customer apply one after the other**, under a
  per-customer database lock, so an older Stripe listing can never overwrite a
  newer one.
- **A paying organization can no longer start a second subscription.** The
  billing page sends it to Manage subscription to change plans, and checkout
  refuses while any subscription could still bill. Checkout also expires the
  customer's other open checkout pages first, and runs under the same lock, so
  two checkouts at once cannot both be paid.
- **Two first checkouts at once store one Stripe customer**, not two; the
  request that loses the race deletes the customer it created.
- **Only a repeated event counts as a duplicate webhook.** Any other database
  conflict now answers 500, so Stripe retries instead of dropping the event.

### Changed

- The upgrade email goes out whenever a Free organization reaches a paid tier,
  from any subscription event, and the cancellation email only when a
  cancellation actually drops a paid tier.
- Stripe calls on the webhook and checkout paths time out after 10 seconds, so
  a slow Stripe API turns into a retry rather than a hung request.

### Tests

- `billingService.test.ts` covers every subscription status, stale and
  concurrent events, several subscriptions on one customer, paused and resumed
  events, the checkout refusals (including an unknown future status), session
  expiry and the lock ordering. Each fix was checked by reverting it and
  watching a test fail.
- Two integration tests run against Postgres: the first-checkout customer
  claim, and the per-customer lock (a second transaction for the same customer
  waits; another customer's does not).

### Docs

- `docs/post-deploy-checks.md`: the three Stripe dashboard settings this
  depends on (portal plan switching and cancelling; the webhook endpoint
  sending paused and resumed events; failed-payment retries ending in cancel or
  unpaid), and test-mode checks for checkout, plan switching and cancellation.
- `docs/ARCHITECTURE.md` and `CLAUDE.md` record the per-customer tier rule and
  the `lockStripeCustomerTx()` lock.
- `docs/REQUEST_FLOW.md` and `docs/SYSTEM_DIAGRAM.md` describe the new checkout
  and webhook flows. `docs/TODOS.md` records four smaller follow-ups.

## [0.43.7.0] - 2026-10-03

**Error monitoring moves to Sentry 11. Nothing changes for anyone using the site.**

`@sentry/nextjs` goes from 10 to 11. Sentry 11 removed the single privacy
switch the app relied on and replaced it with per-category settings whose
defaults collect more, so each runtime now states what it sends.

### Changed

- **`@sentry/nextjs` 10.74 → 11.4.** The config wrapper now comes from
  `@sentry/nextjs/config`, and the `enableLogs` and `sendDefaultPii` options
  (removed in 11) are gone. Spans are now streamed, Sentry 11's default.
- **Server and edge error reports are narrower.** They carry no user details,
  request or response bodies, database query data, queue arguments, local
  variables or request cookies. IP-bearing and webhook signature headers are
  filtered, and so are `email`, `code` and `state` query parameters.
- **The edge runtime now scrubs error events** with the same `beforeSend` as the
  Node server.
- **The browser keeps its previous collection level**, now stated explicitly.

### Removed

- Three root-level Sentry files (`instrumentation.ts`,
  `instrumentation.client.ts`, `sentry.client.config.ts`) that Next never
  loaded. This closes the P3 TODO that recorded them as dead.
- The `@opentelemetry/core` pnpm override. Sentry 11 no longer installs that
  package.

### Tests

- `scripts/sentry-data-collection.test.ts` checks the options the server and
  edge configs actually pass to `Sentry.init`, and that their `beforeSend`
  scrubs credentials and cookies.

### Docs

- `docs/post-deploy-checks.md`: source-map upload, per-runtime delivery and
  event contents after the upgrade.
- `docs/TODOS.md`: a P2 for secrets in URLs that still reach Sentry (as they
  did under Sentry 10), and a P3 for cron monitors, which have never covered
  the App Router crons.

## [0.43.6.0] - 2026-10-03

**The Stripe library moves to version 23. Nothing changes for anyone using the site.**

### Changed

- `stripe` 22.6.2 to 23.0.0. Version 23 pins Stripe API version
  `2026-09-30.endive`, so the billing service now sends its own calls
  (customers, checkout, billing portal, event listing) at that version instead
  of `2026-08-26.dahlia`. None of the 23.0.0 breaking changes reach the code:
  checkout never sent `payment_method_types`, and webhook verification never
  passed a tolerance, so the 5-minute replay window still applies.
- A comment at the pin records that it covers outbound calls only. Stripe
  sends webhooks at the API version set on the endpoint in the Stripe
  dashboard, and lists past events at the version each was created with.

### Added

- A webhook test that runs the real route, the real billing service and the
  real Stripe library against offline-signed payloads. Every earlier test
  mocked the signature check away. It covers a valid event (accepted and
  recorded), plus a tampered body, the wrong secret, a stale timestamp, a
  missing signature and an unset `STRIPE_WEBHOOK_SECRET` (each refused with
  400 and nothing recorded).

## [0.43.5.0] - 2026-10-03

**A security exception that no longer applied is gone. Nothing changes for anyone using the site.**

The dependency audit had been told to skip one image-processing advisory
because the fixed version was out of reach. The app has been on a fixed version
for a while now, so the exception was only hiding the check.

### Removed

- The `pnpm audit` ignore for GHSA-f88m-g3jw-g9cj. `sharp` resolves to 0.35.5,
  past the 0.35.0 fix, and both `pnpm audit` and the CI advisory gate pass
  without it. No advisory is ignored now.

### Changed

- `docs/dependency-overrides.md`, the comments in
  `scripts/next-config-images.test.ts` and the pull request template no longer
  describe the advisory as dismissed. The image-config test keeps all five of
  its checks: allowing remote image origins would still let `sharp` process
  bytes we did not write, so a future image advisory could become reachable.
- The pull request template pointed at a test file that does not exist. It now
  names `scripts/next-config-images.test.ts`.

## [0.43.4.0] - 2026-10-03

**Routine dependency updates. Nothing changes for anyone using the site.**

Sixteen packages move to their latest minor or patch release. The three
pending major upgrades (`@sentry/nextjs` 11, `stripe` 23 and the Prisma 8
release candidate) are left for their own changes.

### Changed

- App runtime: `next` 16.3.8, `@tanstack/react-query` 5.104.1,
  `react-hook-form` 7.89.0, `lucide-react` 1.51.0, `pg` 8.23.1, `resend`
  6.32.0, `nodemailer` 10.0.14 and `@vercel/functions` 3.9.11. That last one
  brings `@vercel/oidc` 4.0.0 with it, a new major, which the app does not
  call directly.
- Tooling: Biome 2.5.15 (with the `biome.json` schema URL to match),
  Storybook 10.6.1, Vitest 5.0.3, `dotenv` 18.0.5 and `@types/node` 26.6.4.
- `docs/TODOS.md` records the unexplained image-loading hang one E2E run hit
  on the previous release, with the steps to diagnose it if it happens again.

## [0.43.3.0] - 2026-10-03

**Two dependency security updates. Nothing changes for anyone using the site.**

`pnpm audit` flagged four advisories (two high, two moderate) in two packages
we already pin, before GitHub had raised Dependabot alerts for them. The CI
security gate would have failed the next pull request.

### Fixed

- `fast-uri` is held at 3.1.8 or later and `brace-expansion` at 5.0.12 or
  later. Both arrive indirectly (form validation and the Sentry build plugin),
  so the fix is a raised floor in `pnpm.overrides`, not a direct upgrade.
  `pnpm audit` is clean again.

### Changed

- The override guard test now also fails when someone lowers a security
  override's range while the lockfile still holds a patched copy, a case it
  used to miss until a later reinstall pulled a vulnerable version back in.
  Overrides with a security floor must be written as `^x.y.z`, `~x.y.z` or an
  exact version, so the test can read the floor.
- `docs/dependency-overrides.md` records both raises and the stricter guard,
  and corrects two stale lines about the earlier floors.

## [0.43.2.0] - 2026-09-28

**Claude Code loads the project instructions again. Nothing changes for anyone using the site.**

`CLAUDE.md` had grown to 152k characters, past Claude Code's 150k limit, so
every session opened with a size warning. It is now 42k.

### Changed

- `CLAUDE.md` keeps a short rule for every entry, with the "never do X" part
  intact, and points to where the full story lives.
- The long explanations (the incident histories, "shipped wrong first" notes
  and verification details) moved word for word into ten topic files under
  `docs/conventions/`: commands, testing, releases, access control, roster,
  copy and disclosure, CI and deploy, errors and email, background checks and
  credentials, and UI patterns. Nothing was deleted.
- Fixed a few places where condensing had blurred a rule: the parallel-cleanup
  rule applies to e2e specs, not the integration suite, and the data-access
  rules (raw SQL, no Prisma in routers, writes through services) sit with the
  layer rules again.

## [0.43.1.0] - 2026-09-28

**Production deploys work again. Nothing changes for anyone using the site.**

Two dependency updates merged a few seconds apart, their two production
builds tried to update the database at the same time, and every deploy after
that failed. The update step was supposed to use a direct database connection
but had been quietly going through the shared connection pool, which can leave
the update lock stuck. It now uses the direct connection.

### Fixed

- Production deploys no longer fail with Prisma `P1002` (timed out waiting for
  the migration lock). `prisma.config.ts` set `directUrl`, a field Prisma 7's
  config no longer has, and a type cast hid the error, so `migrate deploy` ran
  through Neon's PgBouncer pooler. That strands the session-level advisory
  lock. The CLI now connects through `DATABASE_URL_UNPOOLED`
  (`scripts/cli-database-url.ts`).
- Two overlapping production builds now wait for each other: `vercel-build.sh`
  retries `migrate deploy` up to three times on a lock timeout, and on nothing
  else. The lock stays on.

### Changed

- The Prisma CLI refuses to run when `DATABASE_URL` and
  `DATABASE_URL_UNPOOLED` name different databases (host, port, user, database
  or schema, including a `?host=` override). Without that, a direct URL left in
  `.env.local` would beat a `DATABASE_URL` typed in the shell, pointing
  `migrate reset` or `db execute` at the file's database, which can be
  production after a `vercel env pull`.
- A production build now fails if `DATABASE_URL_UNPOOLED` is missing or is a
  `-pooler` host, instead of silently falling back to the pooler. This runs
  when the config loads, so it fails at `prisma generate` during install.

## [0.43.0.0] - 2026-09-14

**Security-process hardening. Nothing changes for anyone using the site.**

`main` had carried two critical, unauthenticated Next.js vulnerabilities
unpatched for a month, because the automated check that watches for exactly
that kind of thing had quietly stopped working — and nothing on the pull
request checklist looked any different from a normal, passing run. A green
check and "the check didn't actually run" are supposed to be distinguishable;
they weren't.

Three separate ways that check could go dark, each closed: the check itself
now says so loudly, in a place a reviewer actually sees, when it can't
produce a real result instead of quietly passing; a new automated guard
watches the check's own configuration so it can't be silenced by a stray
setting without anyone noticing; and because the original month-long gap
happened while nobody was merging anything at all, the check now also runs
on its own schedule, independent of whether a pull request exists to trigger
it — with a second, independent trigger that can revive that schedule if
GitHub's own automation ever turns it off from inactivity. The repository
also now requires this and the other release checks to actually pass before
anything can merge, including for the one person who can normally overrule
that.

Separately: an internal alert function used for security notices (a new
admin flagged if a background job breaks, and an existing one for
impersonation activity) was discarding whether the email it sent actually
went out — a failed send looked identical to a delivered one. Both now log
loudly when a security notice fails to send.

### Added

- The security-advisory check now runs on a weekly schedule in addition to
  every pull request, so an idle `main` branch still gets checked for new
  vulnerabilities.
- Required status checks on `main`, enforced for every merge including by
  repository admins.

### Fixed

- The security-advisory check could silently stop enforcing anything, with
  no visible difference from a normal pass. It now surfaces that state
  loudly, and a new automated guard watches the check's own configuration
  for accidental silencing.
- An admin security-alert email (impersonation activity, and a new one for
  the scheduled advisory check itself) could fail to send without anyone
  finding out. Failed sends are now logged.

## [0.42.3.0] - 2026-09-14

**Maintenance and a bug fix. Nothing changes for anyone using the site.**

The test framework moved from Vitest 4 to Vitest 5, deliberately rather than
under pressure — the CVE that made this urgent was already closed by a same-day
patch release, so the major-version move itself got its own pass. Vitest 5
changes a default (mocks now clear themselves before every test, which used to
be opt-in); this repo pins the old behavior explicitly for now rather than
accepting a change that would silently alter what hundreds of existing tests
verify. Adopting the new default is its own future step.

A new check now catches something that had been invisible for as long as it
existed: the test suite's own files were excluded from the project's type
checker, so a test could hold a stale assertion — checking a field or a value
shape that production code had already moved past — and nothing would ever
say so. Closing that gap surfaced 191 real mismatches across 39 files, mostly
mock helpers whose types had drifted from what they actually mock, plus a few
genuinely stale test fixtures.

### Added

- A type check that runs over test files too, not just application code, so a
  test can no longer silently drift from the code it's meant to verify.

### Fixed

- Credential share-link expiry emails: the cron job that warns a volunteer
  their share link is about to expire was marking the notice as sent even
  when the email failed to go out. It now only marks a notice sent once the
  send actually succeeds, so a failed one gets retried instead of silently
  disappearing.

## [0.42.2.0] - 2026-08-17

**Maintenance and a security fix. Nothing changes for anyone using the site.**

A high-severity advisory was published against `deepmerge-ts`, a small library
the Prisma command-line tool uses when it reads this project's configuration
file. Nobody could have exploited it here: the only data that library is ever
handed is our own config file, and nothing arriving from the outside world
reaches it. But the fix exists only in a new major version, and the package that
depends on it asks for the vulnerable version by exact number, so there is no
update to wait for. The version is forced here instead.

That makes it the first pin in this project that overrules what a dependency
asked for, rather than picking among versions it already accepts — which is
worth more care than the other eight, not less. The same command-line tool runs
on every install and every deploy, so a wrong answer would not surface as a
stale advisory; it would stop the site from being deployable at all. The
replacement was checked by running the tool rather than by reading a changelog.

Separately, the checks on the main branch had been failing since two releases
ago, because an automated dependency update moved the code formatter to a new
version without updating the version its own config file records. One line.

### Added

- A check that the forced pin is still acting on the package it was written for.
  Every existing check asks whether the installed version is acceptable; none
  asked whether the same package was still the one asking for it. Those are the
  same question only while a pin stays inside a range its dependency already
  permits. This one does not, so if the dependency ever stops pulling that
  library and something unrelated starts, the pin would go on forcing a major
  version onto a package nobody had looked at, with every other check still
  green.

### Fixed

- The advisory above (CVE-2026-40345, GHSA-ggr8-5vv4-36mx). The project's own
  security gate had been failing on it, so the branch was already red.
- The version recorded in the formatter's config file now matches the formatter
  actually installed, which is what the guard for it has always required.

## [0.42.1.0] - 2026-08-10

**Maintenance. Nothing changes for anyone using the site.**

The Node version the site runs on is now declared in the repository instead of
being whatever the hosting platform happened to default to that day. Those two
agreed by coincidence, not by declaration, and the day the default moved the
site would have started running on a Node release nothing here had ever been
tested against — with every check still green.

Every dependency that had a compatible update took it, seventeen in all, and one
of the nine pinned dependency overrides was retired. The other eight stay: they
look inert, because the tree resolves to a patched version with or without them,
but that is only because a version range picks the newest match. They are what
turns that coincidence into a guarantee, and `docs/dependency-overrides.md` now
carries the one-minute check that tells the two apart — along with the finding
that two of them cannot be retired at all until VitePress 2 ships.

### Added

- A check that the Node version agrees across the three places that declare it,
  and clears the highest version any installed package actually requires. The
  first version of it compared only major versions, which would have stayed
  green while a component-test dependency ran on a Node release it refuses.

### Changed

- Seventeen dependencies updated to their latest compatible releases.
- `docs/dependency-overrides.md` records how to test whether an override still
  does anything, why the ones that look redundant are not, and which four lack
  the assertion that pins them above their advisory's fix.

### Removed

- The `@types/pg` dependency override. It was never a security floor, and the
  reason it was written for had expired.

## [0.42.0.0] - 2026-08-07

**Your team now gets an email and an in-app alert 30 days before a volunteer's
credential expires.**

Until now a lapsing background check was something you found out about by
noticing. The volunteer saw a warning on their own dashboard; the organisation
that carries the compliance exposure saw nothing at all. Every OWNER and ADMIN
now gets one summary per organisation — the volunteers affected, what each
credential is, and how many days are left — 30 days out. Each person can turn
either the email or the in-app notice off from their notification settings, and
that switch now does something; it has been on the settings page for months
attached to a notice that never fired.

The 30 days is one number in one place now. It was previously written out
separately in the volunteer's dashboard, in the code behind it, and on the
`/screening` page, with nothing keeping them in step.

### Added

- Nightly warning to organisation OWNERs and ADMINs, 30 days before a volunteer
  credential expires. One summary per organisation, delivered as both an email
  and an in-app notification, each honouring that person's own preference.
- `pnpm credentials:reset-notice` — clears the record of a warning so a batch
  can be sent again, for the case where a night's notices went out to nobody.
  Dry run by default; a live run against a non-local database also asks for the
  organisation's slug to be typed back.

### Changed

- `/screening` leads with expiry warnings again, and the "no single place
  showing what has lapsed" pain point is now "finding out only when someone
  shows up for a shift".
- A credential that gets renewed is warned about again on its new expiry date,
  rather than once in its lifetime.
- Organisations are notified whole: an organisation is either told about all of
  its expiring credentials or waits until the next night, never sent a partial
  list that reads as complete.
- Suspended organisations are skipped.

### Fixed

- Notification emails sent directly are no longer repeated by the daily digest.

## [0.41.18.0] - 2026-08-07

**The offline cache now stores only the app's own static files, and it clears
itself when a new version ships.**

If you use VolunteerReady on a shared device — a front desk tablet, a laptop
several coordinators sign into — this is the one that matters. The offline cache
used to keep a copy of pages it had loaded, including pages belonging to whoever
was signed in at the time, and including the address of a one-time email link if
someone had opened one. Those copies stayed on the device. It now keeps nothing
but images, fonts and code files, which are the same for everybody and identify
nobody.

The same cache had never once cleaned itself up. It was stamped with a version
number that no release ever changed, so the step that clears out old files ran
once when you first visited and never again — on some devices that has been
accumulating since launch. Each release now stamps it properly, and a new
version clears the old files once you have closed the tabs still using them.

One thing this takes away: pages no longer open with no connection. The public
site used to, and the installed app appeared to but was showing whatever the
last person on that device had loaded. Proper offline support needs a real
offline page, which is a separate piece of work.

The service worker was also loading two extra pages in the background on every
visit — pages nobody had asked for. That is gone, which makes a first visit
slightly cheaper. We thought it explained a browser test that has been switched
off since the previous release; it did not, and that test stays off while we
keep looking.

## [0.41.17.0] - 2026-08-07

**The browser tests now run on every pull request.**

Nothing about the product changes here. What changes is how much has to be true
before a change reaches you: the tests that drive a real browser — the roster on
a phone, the staff tables at every screen width, the public pages, the update
notice — used to run only when someone remembered to run them by hand. They now
run automatically on every proposed change, and a failure blocks it.

That gap had a cost, and the release right before this one paid it. A change to
the update notice quietly broke both of its own browser tests, and every other
check stayed green; it was caught by a person running the suite manually. The
same change would now stop at the gate.

When a browser test does fail, the run keeps the report and a recording of what
the browser did, so the failure can be read rather than reproduced.

### Added

- E2E job in CI: Postgres, migrations, seeded demo data, a real Chromium, and
  the Playwright suite on every PR and every push to `main`. Blocking. One test
  of 69 is quarantined in CI (it fails only on a slow runner and cannot be
  reproduced locally); it still runs locally and is reported as skipped in every
  CI run rather than disappearing quietly.
- Playwright report and traces uploaded when the suite fails.
- `scripts/e2e-ci-gate.test.ts` — guards the job's own shape, since a CI gate
  that has been quietly disabled looks exactly like one that is passing.

### Changed

- Playwright emits both GitHub annotations and an HTML report under CI, and
  allows a cold runner longer to boot the dev server before calling it dead.

### Fixed

- **The gate found a real bug on its first run.** While impersonating a user,
  the countdown in the yellow banner was rendered on the server and again in the
  browser, a second apart, so the two disagreed. React responded by throwing away
  the page and rebuilding it — and any click during that moment did nothing. The
  countdown now starts in the browser, where it belongs, so nothing disagrees and
  nothing is thrown away.
- Recorded that a local production build reads the **production** database:
  `.env.production.local` outranks `.env.local` for `next build` / `next start`,
  and no guard objects. Verified by running the loader; documented in
  `docs/TODOS.md` with the two corrections the first report got wrong.

## [0.41.16.0] - 2026-08-07

**When VolunteerReady updates, the notice now tells you what changed.**

Until now it said only that a new version was available. That is a bad trade to
offer someone: reload and lose whatever you had half-typed, in exchange for
nothing you can weigh. The notice now leads with a plain sentence describing
what is different, and the "reload when you're ready, anything unsaved will be
lost" warning stays exactly where it was.

If more than one update went out while you were away, you see the most recent
one and a count of the rest rather than a wall of text. The count includes
updates from further back than the notice can show, so it never tells you there
was one other change when there were nine.

**Most releases still say nothing at all, and that is the point.** A lot of what
ships here is behind-the-scenes work with nothing you would ever notice, and a
notice that appears three times a day stops being read inside a month — at which
point it is worse than useless, because the attention is gone on the day
something really does matter. A release only interrupts you when someone decided
it was worth your attention. What is new is that making that decision now also
means writing down the reason: a release can no longer claim to be worth
interrupting you over while leaving the "why" blank.

Two cases where you will see the notice with no summary, both deliberate. If a
release is rolled back, there is no "what's new" to describe — you are moving
backwards. And if the exact same release is redeployed, the running code changed
but the release did not, so there is genuinely nothing to report.

Nothing here changes for volunteers; this notice has always been for staff
accounts only.

## [0.41.15.0] - 2026-08-07

**Nothing changes for anyone using the site.** This finishes the update-notice
work by writing down what it does, checking one thing it was assuming, and
recording the parts that can only be verified after a release goes out.

The update notice is meant to belong to the signed-in app and never to the
public site. That was true, but only the *visible* half was being checked —
that no notice appears on a marketing page. The stronger half is that no
**request** is made: the check that asks "what version is live" is deliberately
uncacheable, so a stray one on every marketing page view would be real work
done for a notice that could never appear, and nothing on the page would look
wrong. That is now checked directly, and the check was confirmed by
deliberately breaking it.

**Three things about this feature cannot be tested before release**, and
pretending otherwise would be the more dangerous outcome. They are now written
down as a short post-release checklist: that the version endpoint really is
uncached in production, that it reports a genuine build identity rather than
quietly falling back to the release number, and that pressing Reload actually
lands on the new version. The last one is impossible to reproduce locally
because a development server only ever runs one version of the site at a time.

**The notice's design is now part of the design system** rather than living
only in the code that happens to use it, including the two ways it is easy to
get wrong — both of which were hit while building it, and neither of which
would be visible in a mockup.

## [0.41.14.0] - 2026-08-07

**The update notice works.** A coordinator who leaves the app open now finds
out when a newer version has been deployed, and can reload into it when they
choose to.

It is a slim band below the top bar: one line of text, a Reload button, and a
"Not now" button. It scrolls away with the page rather than following you down
it, and dismissing it is safe — an "Update available" item stays in the account
menu for as long as the update is pending, so "not now" means "stop
interrupting me", not "forget this happened".

**Most releases will still show nothing, on purpose.** This project ships
several times a day and most of those are internal. Only a release marked as
worth interrupting someone over raises the band; the rest quietly update the
account menu. That decision is made per release, and a check added a few
releases ago makes sure it gets made rather than assumed.

**It stays out of the way.** It never appears to volunteers, who have no use
for a version number. It never appears on the QR check-in screen used at live
events. It will not pop up over an open dialog — and, just as deliberately, it
will not vanish from underneath one either: once shown it stays put, because a
band that disappears when you open a form makes the page jump under your hands.

**Nothing about it interrupts your work.** It never reloads on its own, the
reload button says plainly that unsaved work will be lost, and if the version
check cannot reach the server it stays silent rather than showing an error
about a thing nobody asked for.

One bug was caught by looking at it rather than by testing it: on a narrow
phone the sentence was being squeezed into a column a few words wide while the
buttons kept the full row — and every automated width check passed, because
nothing was technically overflowing the screen. The buttons now move to their
own line, and the text's readable width is checked directly from now on.

## [0.41.13.0] - 2026-08-06

**Nothing visible changes.** This is the plumbing for the update notice, built
so the visible part can be assembled next.

Three pieces. The site can now be asked what version it is currently serving,
by a request designed to be cheap and impossible to cache — a cached answer
would report last week's version forever, which is precisely how the notice
this replaces stayed broken for eight releases without anyone noticing. The
"don't show me this again" behaviour used by several small prompts is now one
shared piece rather than four hand-written copies that had drifted apart. And
there is a way to tell whether a dialog is currently open, so the notice can
avoid appearing over someone mid-task.

**Two bugs were found and fixed while doing it, both in existing code.**

The first would have been introduced by this change if it had gone unnoticed:
two of those four prompt copies remembered a dismissal using different stored
values, so consolidating them naively would have made the "install this app"
prompt reappear for everyone who had already dismissed it — a problem that
lives in real people's browsers and that no test starting from a clean slate
would ever have caught.

The second was already there: the install prompt used a single flag to mean
three different things at once — "the person said no", "the app is already
installed", and "the install succeeded". Those are now separate, so accepting
an install no longer looks identical to refusing one.

One planned field was deliberately left out: a release timestamp in the version
response. Nothing displays it, there is no reliable source for it, and a value
nobody maintains is exactly the kind that quietly goes wrong. It can be added
later without breaking anything, which is why leaving it out costs nothing.

## [0.41.12.0] - 2026-08-06

**First-time visitors are no longer told to reload the page they just opened.**

Since March, a small box had been appearing in the corner for people arriving
at the site for the first time, saying "New version available" and offering a
Reload button. There was no new version. The notice was reacting to the moment
the site finishes setting itself up in a new browser, which it could not tell
apart from an update — so the people most likely to see it were the ones who
had never been here before, and the first thing the site said to them was that
something needed reloading.

The same notice could never do the job it was built for. It watched for a
signal that, because of how the site is packaged, does not change between
releases — so on an actual new version it stayed silent. Wrong in both
directions, for eight releases.

**It has been removed rather than repaired.** The replacement is designed and
partly built, and it works a different way: it asks the server what version is
live rather than watching the browser's cache. Until that lands, the honest
state is no notice at all, which is strictly better than a notice that speaks
only when it has nothing to say.

Two safeguards ship with the removal so this cannot come back quietly. One
checks the code itself and runs on every change. The other drives a real
browser through a genuinely first-time visit and fails if any reload prompt
appears — and it was confirmed by putting the old notice back and watching the
check fail, so it is known to catch the original problem rather than merely
assumed to.

One thing this does not fix: a related note about how the site stores files on
a phone, where a cache is never cleaned up. That is recorded separately and is
deliberately untouched here, because changes of that kind install themselves on
people's devices and are much harder to take back.

## [0.41.11.1] - 2026-08-06

**This release changes nothing about how the site behaves.** It corrects a note
version 0.41.10.1 got wrong, and replaces it with the real problem that the
wrong note was hiding.

That release wrote down a list of deferred work. One item said a
protection offered by the hosting platform was switched off and should be
turned on. **It is switched on, and it always has been.** The note reasoned
that the project was too old to have received it automatically; the project is
in fact five months newer than the cutoff. Nobody had checked, and the note
said so — but it said so underneath a confident headline, which is the half a
future reader would have believed.

**Checking properly turned up something more useful.** The protection exists to
keep a browser tab that has been open a while working correctly after a new
version of the site goes out, instead of failing in confusing ways. It does
that for the parts of the page the framework fetches on its own. It does *not*
do it for the requests the app writes itself — which, in this app, is every
request the app makes to its own data layer. So the exact problem the old note
credited this feature with solving is still there, across the whole data layer,
and the incorrect headline was the reason nobody was looking at it.

The corrected note explains the two ways to close it, and flags that one of
them would break the reload-prompt work described in the previous release —
so whoever picks it up does not solve one problem by undoing another.

Everything in the corrected note was verified against the running production
site and the platform's own records rather than inferred from the code, and it
says so, because the entry it replaces is a reminder of what inference costs.
## [0.41.11.0] - 2026-08-06

**Nothing changes for anyone using the site.** This adds one piece of
groundwork for a feature that is not built yet, and it changes the release
routine slightly.

The planned feature is a small notice telling a signed-in coordinator that a
newer version of the site is available, so they are not working in a tab that
has quietly fallen a week behind. The open question was never how to show that
notice — it was **when**. This project ships around three times a day, and most
of those releases are dependency updates and internal plumbing that no
coordinator would care about. Interrupting someone three times a day teaches
them to dismiss the notice without reading it, and then it is worthless on the
one day it matters.

So each release now carries an answer to a single question: is this one worth
interrupting someone over? The answer is stored next to the release it
describes, and an automated check refuses to let it go stale — if the version
number moves and the answer does not, the checks fail until someone decides.
**The usual answer will be no**, and that is fine; the point is that it gets
answered rather than assumed.

**What this deliberately does not do is pretend a test can make that
judgement.** The plan originally called for a check that would catch a release
that *should* have been announced. No such check can exist — whether a release
matters to a coordinator is a fact about what changed, not about the version
number, and a test claiming otherwise would look like a safeguard while
verifying nothing. That claim has been withdrawn and replaced with the narrower
one a machine can actually make. The check was then deliberately broken ten
different ways to confirm it fails when it should, including the two ways this
project has previously been caught out: a check that quietly stops running, and
a check that scans nothing and reports success.

## [0.41.10.1] - 2026-08-06

**This release changes nothing about how the site behaves.** It records what a
planning review found, so the findings stop living in one person's head. Read
the next paragraph anyway, because one of them is a bug that is live right now
and is *not* fixed by this release.

**Every first-time visitor to the site is being told to reload the page they
just opened.** There is a small notice built into the site whose job is to say
"a newer version is available" — and it has been getting the question backwards
since it shipped, eight releases ago. It stays silent when a new version
actually goes out, because of a technical detail that means the browser never
notices anything changed. And it speaks up on a brand-new visitor's very first
page load, because the moment the site finishes setting itself up in their
browser looks, to this notice, exactly like an update. So a first impression of
the marketing site includes a box asking the visitor to reload.

That this went unnoticed for eight releases has a specific cause worth
recording: the tooling that captures marketing screenshots had been hiding the
notice on every run, under a comment describing it as a development artifact.
It was not a development artifact. A fresh browser is exactly the first-visit
case, so the screenshot pipeline had been quietly papering over the live bug
every time it ran.

**The fix is planned and specified, and is deliberately not in this release.**
It is a real piece of work — it turned out to need a different mechanism, a
different place on the screen, and a decision about which releases are even
worth interrupting someone over. Shipping the plan as if it were the fix would
have been the wrong kind of tidy.

**Eight other pieces of deferred work are now written down**, each with enough
context for someone to pick it up cold months from now. The ones with the
clearest consequences: the short, plain-language summary of what changed in
each release, which is the whole reason a reload prompt is worth having; a
detail of how the site stores files on a phone, where a cache is never cleaned
up and grows for as long as someone keeps using the app; the fact that the
browser-based tests still run only when a person remembers to run them; and two
places where two notices are positioned to land in the same spot on screen, so
one covers the other.

Nothing above is a behaviour change. The version moves because every release
does.

## [0.41.10.0] - 2026-08-05

**A green set of checks now means the site can actually be deployed. Until this
release it did not.** The automated checks that run on every change tested the
code in every way except the one that matters most at the end: actually
assembling the site the way the hosting platform does. So a change could pass
every check, get merged, and then fail at deployment, where the only person who
finds out is whoever notices the site did not update.

That is not a hypothetical risk being pre-empted. It happened two releases ago.
A routine automated dependency update moved the project to a new version of its
type checker, passed all three sets of checks, was merged, and broke the
deploy. The reason it slipped through is worth stating plainly: the existing
type-checking step and the assembly step use the same tool in two different
ways, and only the second way was broken. Nothing in the checks exercised the
second way. The response at the time was for a person to run the assembly by
hand before merging, which works right up until the change is made by an
automated dependency robot, where no person runs anything.

**The checks now run the deployment sequence itself** — set up a throwaway
database, load the small amount of reference data every deployment loads, then
assemble the site — on every proposed change and every merge. It runs alongside
the existing checks rather than after them, so it does not make anything slower
to find out about.

**It started as assembly only, and an independent review was right that this
was half a fix.** The deployment does three things, and the first version of
this gated the last one. The middle step loads reference data, and if that step
were ever broken it would break every deployment, silently, with every other
check still green — the same failure this release exists to close, one step
earlier. It is now covered too, which cost about eleven seconds. The first step
is deliberately left out: it is a safety check against real customer data, and
against the empty throwaway database used here it can only ever pass, so gating
it would buy a reassuring green tick and nothing else.

Four things about the sequence were settled by running it under the real
conditions rather than by reading the code, and each one is a way this could
have shipped looking finished while testing nothing:

- It needs a working database, because assembling the sitemap looks up
  organisations. Without one the assembly dies about three-quarters of the way
  through.
- It needs exactly one setting that was not previously configured, without
  which the sign-in machinery refuses to load at all. None of the other forty
  or so settings in the project turned out to matter.
- The reference-data step has two modes and picks between them automatically.
  Run it the obvious way and it loads demonstration data instead of the real
  thing, testing a path that is never deployed. It looks complete and proves
  nothing.
- Fixing that in the obvious place breaks the assembly outright, because the
  same switch also tells the installer to skip development tools, removing the
  assembly tool itself.

**The rules above are themselves protected, because none of them fail loudly.**
Deleting the new step, pointing it at the wrong command, taking away its
database, reordering it, or marking it "allowed to fail" would each leave every
other check green — which is exactly the shape of problem this release is
about. A test now pins each one. It was checked by deliberately breaking it
thirteen different ways and confirming each break was caught; two of those
attempts found real holes in the test itself, including one where deleting the
step under test made the entire test file quietly vanish from the run rather
than fail.

Still not covered, and worth knowing: the browser-level tests continue to run
only on demand, not automatically.

Checked by: a full production build under the exact conditions the automated
checks use, all 3,075 automated tests (2,638 unit, 218 integration against a
real database, 219 script), formatting, type checking, documentation build, and
an independent second-opinion review from a different AI model.

## [0.41.9.0] - 2026-08-05

Moves the underlying web framework from Next.js 16.2 to 16.3. Nothing here
changes what the site does or looks like; it is a minor release with no
breaking changes, and everything it improves is either automatic or something
we chose not to opt into yet.

**The upgrade quietly fixed a bug we had given up on.** Since mid-July, building
the site for production on a developer's own machine crashed partway through,
for reasons traced to a defect inside the framework itself and reported upstream.
Nothing could be done from this end, so the workaround was to stop checking:
builds were verified only after deploying. That check is available again — a
build from a cleared cache now completes and renders all 92 pages, and the
distinctive warning that always accompanied the crash is gone. The practical
effect is that a broken build can once more be caught before it reaches the
site, rather than after.

What the site gets for free, measured here: builds got roughly twice as fast on
a repeat run, because compiled output is now reused between builds instead of
being thrown away — a local production build went from 28 seconds to 12.

Two further improvements are claimed by the framework's own benchmarks and were
not measured on this project: pages render faster under load (they cite 22%
more requests, from replacing an internal plumbing layer with the platform's
native one), and the development server uses far less memory over a long
session. Both are plausible and neither cost us anything, but nobody here has
put a number on them, so do not repeat them as our figures.

**One test had to be rewritten, and it was pinning the wrong thing.** A guard
that verifies our dependency-lockfile reader actually reads the lockfile did so
by asserting it finds Next.js version 16.2.12 — a literal. That is a correct
check exactly once. Every routine framework bump after it turns an unrelated,
already-passing guard red, which teaches whoever is doing the upgrade to edit
failing tests until they pass. It now reads the version range the project
declares and asserts the lockfile carries something satisfying it, so it still
fails if the reader is broken but no longer fails merely because we upgraded.

A second review pass then found that neither the old spelling nor the new one
actually proved the thing the test claims to prove. Both could be satisfied by
a reader that simply returned the right answer from memory without ever opening
the lockfile — because the answer it would have to invent is, unavoidably, one
the real file already contains. Checking the answer back against the real file
does not help, for the same reason. The test now also feeds the reader a small
hand-written fake lockfile whose contents nobody could guess, which is the only
version of this check that can tell a real reader from a convincing one.

**Two generated files that are tracked in the repository now change on their
own, and both belong in the commit.** The framework now writes its generated
route types to a different place depending on which command ran — building puts
them in one directory, running the development server puts them in another — so
the small tracked file that points at them flips back and forth as you work.
Both spellings are correct; neither is worth "fixing" into the other. Separately,
the development server now writes a block into `AGENTS.md` telling AI coding
agents to read the documentation bundled with the installed version rather than
whatever they memorised — which is directly useful here, since this project has
been bitten before by agents assuming an older framework's conventions. Both
are noted in `CLAUDE.md`, because the natural instinct on seeing an unexplained
diff is to revert it, and reverting this one just recreates it on the next run.

**A configuration flag became redundant and was deliberately kept anyway.** The
previous release added a setting that makes build-time type checking shell out
to the TypeScript command-line tool, which is the only way it works with the
version of TypeScript this project uses. 16.3 makes that the default. The
setting is now stating what would happen regardless — but the value we need is
not one we would get by accident, and the failure if it ever flips back is the
build refusing to run at all. It stays, with the comment corrected rather than
the flag deleted.

Checked by: a full production build, all 3,063 automated tests (2,638 unit, 218
integration against a real database, 207 script), formatting, type checking,
and a development server booted against all 23 public pages. The guard tests
above were additionally checked by deliberately breaking the code they cover,
four different ways, to confirm each one fails when it should rather than
passing for the wrong reason. The browser-driven end-to-end suite was
not run — it needs a database this workspace shares with another, and seeding
it would have disrupted work in progress there.

## [0.41.8.0] - 2026-08-05

Takes the eight remaining dependency updates — the ones the previous release
deliberately left alone because each crosses a major version and needed its own
assessment. Nothing here changes what the site does.

Five of them needed no code changes at all: the icon set, the analytics client,
the email client, a testing helper, and the Node.js type definitions. The other
three each turned up something.

One caveat is worth recording about that fifth one. The Node.js type
definitions jumped six versions to the newest available, while the project
itself runs on an older version of Node. Type definitions describe what the
language offers; they do not change what actually runs. So they now describe a
few newer capabilities that would not exist if something tried to use them —
nothing here does, but it is the kind of gap that is quiet until it is not.

**The payment library's pinned API date had to move forward.** The project
names the exact version of the payment provider's interface it speaks, so that
the provider cannot change behaviour underneath it without someone choosing to
accept the change. The new library only speaks the newer date, so that pin
moved. The five places the project actually calls the payment provider —
creating a customer, starting a checkout, opening the billing portal, verifying
a webhook signature, and replaying past events — were each checked against the
list of changes between the two dates, and none of them are affected.

**A browser-simulation upgrade broke twenty-eight tests, and the fix was to
delete code rather than add it.** The tests covering the add-a-volunteer form
carried a workaround for a gap in the simulated browser: it reported a styling
value as blank where a real browser reports "none", and a library the form uses
crashed on the blank. The workaround wrapped the browser's styling object in a
copy — and the new version rejects copies, because it now verifies that such
objects are genuinely its own before answering questions about them. That check
runs during every lookup of an element by its accessible name, which is how
those tests find anything, so all of them failed at once.

The new version also reports "none" correctly, so the workaround was not
repaired — it was removed, along with the problem it existed for. The note left
behind records what to do if a future version regresses, because the original
failure was the kind that fails the run while every individual test still
reports as passing.

**That same upgrade left a security override constraining nothing.** The
project pins a handful of indirectly-included packages to patched versions. One
of those packages was only ever present because the old browser simulation
required it; the new one does not, so the pin now reads as active policy while
having no effect. A guard test added two releases ago caught this immediately,
which is exactly what it was written for. The pin and its recorded rationale
were removed together, as that file's own instructions prescribe.

**The compiler upgrade broke the deploy in a way the test pipeline could not
see, and that is the part worth remembering.** The new compiler is a rewrite in
a different language and no longer offers the programmatic interface the web
framework uses to check types during a production build, so the build fails
outright. The framework's error message names two ways out; this takes the one
it suggests, which runs the compiler as a separate program instead. Type
checking is unchanged in strictness and got roughly twenty times faster.

The reason to flag it: the project's own type check passes on the new compiler,
because it invokes the compiler the same way — as a program. So all three test
jobs reported success on the proposed update while the deploy failed. A green
pipeline was not evidence the change was safe, and only building the way
production builds revealed it.

## [0.41.7.0] - 2026-08-04

Brings thirty-nine dependencies up to date. These are the routine updates that
had been silently piling up while the automated updater was misconfigured —
fixed in the previous release — and none of them change what the site does.

Everything here stays inside the version ranges the project already declared,
so these are corrections and small improvements rather than new major versions.
The eight dependencies that would require a major version jump are deliberately
left alone; each one needs its own assessment and its own release.

Two pins held exactly as intended, which is worth noting because it is the
first time they were tested. The web framework stayed on its security release
rather than drifting onto the newer feature release — the narrowed version rule
from two releases ago did its job. And the database type definitions stayed put
rather than moving by accident, because they are pinned deliberately.

That second pin then got fixed properly. It was written to match what the
database adapter asks for, and an upgrade in the previous release had moved the
adapter past it, so the pin was holding those definitions five versions below
what the adapter now requests. Nothing was broken — these are type definitions,
which never affect what runs — but the recorded reason had quietly stopped
being true. It now matches again.

The code-quality tool moved up a minor version, and that turned out to be the
most consequential change here — not for what it flagged, but for what it
quietly stopped flagging.

It reported two instructions in the code as unnecessary: notes telling it to
ignore a particular warning about how screen-updating logic declares what it
depends on. Taken at face value, the tool had simply got smarter and the notes
could go. That reading was wrong. The new version requires a project to declare
which frameworks it uses before it will run framework-specific checks, and this
project never declared any — so an entire category of checks had switched
itself off, and the "unnecessary" notes were the symptom rather than the point.
Confirmed by deliberately writing a fault the check exists to catch and
watching it pass.

The frameworks are now declared, the checks are running again — verified the
same way, by introducing a fault and confirming it is caught — and the two
notes are back, because they were never stale.

Two smaller things came out of the same upgrade. A redundant safety check was
written more simply, verified as behaving identically first because one of the
two sits on a permission check. And a genuine accessibility problem was fixed:
the cookie notice's link read "Learn more", which tells someone using a screen
reader nothing about where it goes. It now reads "Read our cookie policy".

Verified with the full browser test suite as well as the usual checks, because
this release moves the entire interface layer — the UI component library, the
styling engine, the forms library and the rendering framework — and automated
component tests run without a real browser and so cannot see layout or
rendering breakage.

### Changed
- Thirty-nine dependencies updated within their existing version ranges, covering the interface components, forms, styling, data-fetching, error reporting, testing tools and the database driver.
- The database type definitions now match what the database adapter asks for, restoring the reason the pin was created.
- The cookie notice's link now describes where it leads instead of reading "Learn more".

### Fixed
- **A category of code checks had silently switched off** in the upgraded quality tool, which now requires a project to declare its frameworks first. Declared, and confirmed working by introducing a fault and watching it get caught.
- A redundant safety check simplified after confirming identical behaviour.

## [0.41.6.0] - 2026-08-04

The security backlog is now at zero, and this release is about making sure it
does not build up again. Nothing here changes what the site does.

Three weeks ago there were twenty-three outstanding security warnings against
the project's dependencies. The previous three releases cleared them. The last
one is closed here: an image-processing library whose flaw is unreachable,
because reaching it would require the site to process images from somewhere
other than its own files, which it does not do. That reasoning is recorded
against the warning itself and is held in place by a test, so if the settings it
depends on ever change, the warning comes back rather than staying quietly
dismissed.

**The automated dependency updater was never running.** It was configured for a
package manager name that does not exist in the settings it was written in — the
correct value covers all three common package managers, and the file needed that
one instead. The failure was invisible: security warnings arrive through a
different channel that needs no configuration at all, so update notices kept
appearing and everything looked healthy, while forty-eight packages quietly fell
behind inside their own permitted version ranges with nothing raising it. The
configuration is fixed, and it now groups updates so a large batch arrives as a
few reviewable changes rather than twenty-three conflicting ones — which is what
caused the backlog to be ignored in the first place. Major version jumps are
deliberately left to arrive one at a time, because each needs its own
assessment.

**A build check now refuses work that carries a known, fixable, serious
vulnerability.** It only stops the build when a fix actually exists and the
severity is high — there is no point failing a build over something nobody can
act on yet. Everything else passes, but never silently: if the check cannot run
at all, it says so prominently rather than reporting success. That distinction
is the whole point. A check that cannot run and a check that passed otherwise
look identical, and the second one is a false reassurance.

That property immediately earned itself. The check was first built to read the
warnings from the code-hosting provider's own interface, which turned out to be
unreadable from inside an automated build without a hand-created access key. It
announced that plainly on its first real run instead of going quietly green,
which is how we found out within minutes rather than the first time it should
have caught something. It now reads the same underlying database through the
package manager, needs no key at all, and therefore also works on contributions
from outside the project.

A consequence worth stating: decisions to accept a known warning now live in
the project's own files rather than in the hosting provider's interface. They
are visible in the diff, argued about in review, and — like the version pins —
required to carry a written reason.

**Version pins now have to say why they exist.** The project holds eleven
dependencies at specific versions, and until now none of them recorded the
reason. That is not bookkeeping. One of those pins had been holding a package at
a version whose only available fix lived in the next major release — so a rule
written to keep something safe was the exact reason it could not be repaired,
and nothing about reading the rule revealed that. Every pin is now documented
with what it defends against, and a test fails if a pin is added without an
explanation, or if an explanation outlives the pin it describes.

One earlier note is corrected: two pins were described last release as
constraining less than they appear to, with the reason unrecorded. The reason
was recorded, in the change that introduced them — they hold those packages
inside their current major on purpose, to avoid moving the whole build onto new
major versions for no safety gain, and the copies that escape were checked at
the time and are themselves above the safe threshold. Nothing is wrong; the
earlier note overstated it.

### Fixed
- **The dependency updater now runs.** It had been configured with an invalid package-manager name, which silently disabled routine version updates while leaving security notices unaffected — so the breakage was hidden behind traffic that kept arriving through a different route.
- **The last outstanding security warning is closed**, dismissed as unreachable with the reasoning recorded and held in place by an existing test.

### Added
- A build check that refuses a known, fixable, high-severity vulnerability, and that announces loudly when it is unable to run instead of reporting success.
- Documentation of why every pinned dependency version exists, enforced by a test in both directions — a pin without a reason fails, and a reason without a pin fails.
- Update grouping, so a large batch of dependency updates arrives as a few reviewable changes instead of dozens of conflicting ones.

## [0.41.5.0] - 2026-08-04

Clears the last ten security alerts, and does it mostly by removing code rather
than patching it.

Three of the ten were in a small web-server library and its server adapter,
pulled in by the database tooling. Upgrading that tooling replaces the library
with a different one entirely, so those packages leave the project altogether
and the two version rules that had been written to hold them in place are now
pointless and were deleted. An alert you no longer have any code for is better
than an alert you have patched.

One of those two rules had been doing harm. It was written to hold the server
adapter at a safe version within its current major release, and the fix for its
alert only ever arrived in the *next* major release — so the rule was, in
effect, holding the package permanently on the vulnerable side. Nothing about
reading it suggested that. It is gone now, along with the problem.

The remaining seven are in supporting libraries — a URL parser, a stylesheet
processor, a filename-pattern expander — reached through the build tooling
rather than through anything the site serves. Each is now held at or above its
fixed version. The URL parser needed a new rule of its own because it arrives by
two independent routes, and upgrading the database tooling only removed one of
them.

The database tooling upgrade was the part that needed care, and the reason is
worth recording. The database layer looked like it was split between a
build-time tool and a separate runtime library, which would have made this a
build-only change. It is not. Nothing in this codebase uses that runtime library
directly; the code that talks to the database is *generated* by the build-time
tool and carries its own copy of everything it needs. So upgrading what looked
like a build tool also moves the database code that runs in production.

Left half-done, that produces a quiet mismatch: the generated code states
outright which version of its support library it requires, and upgrading only
the tool leaves a different one installed. Every test still passed in that
state, which is precisely why it was worth catching — passing tests would have
been the only evidence, and they would have been wrong. The whole set moves
together instead.

Because production database code did move, the upgrade was checked by running
the development server and exercising the hand-written database queries through
it — the ones that only misbehave under the development bundler, never in tests
and never in a production build. All three variants of the search query returned
correct results, including the one that filters by location type and the one
that does not.

### Fixed
- **Ten security alerts closed.** Three by removing the affected packages from the project entirely, seven by holding supporting libraries at their fixed versions.
- **A version rule that was preventing a fix from ever arriving** has been removed. It capped a package inside a major release whose successor contained the only available fix.

### Changed
- The database tooling moved up one minor release, as a set rather than piecemeal, so the generated database code and the support library it names now agree.
- Two version rules that no longer refer to anything in the project were deleted, and a new one was added for a library that arrives by two separate routes.

## [0.41.4.0] - 2026-08-04

Takes the security patch for the web framework the platform is built on,
closing nine flaws at once. Four are rated high. None of them are known to have
been used against this platform, and none required any action from you.

The most serious let a request reach an internal address it should never have
been able to name — the kind of flaw that turns a public form into a way of
knocking on doors inside the network. Two others let one visitor be served a
response body prepared for a different visitor. One let the list of the
platform's internal function endpoints be read without signing in. One let a
single request tie up the image service indefinitely. One let the sign-in gate
in front of every logged-in page be stepped around.

Alongside the patch, three parts of the platform that this class of flaw lands
on directly now have tests, because none of them had any.

The first is that gate itself — the check that sends a signed-out visitor to
the login page instead of into the application. Writing its tests turned up
something worth saying plainly: the gate identifies protected pages by the
letters their address starts with, and the public volunteer application form
starts with the same four letters. It is not affected today, and the reason it
is not is a second, stricter rule that keeps the gate away from it entirely.
But the two rules disagree, and the disagreement is the sort that surfaces years
later as applications quietly vanishing. It is now pinned by a test that names
the exact page at risk, so anyone who changes the stricter rule is told
immediately rather than finding out from a volunteer who could not apply.

The second is the two background-check webhooks. These carry results back from
the screening providers, and each one is signed — the platform recalculates the
signature over the exact bytes that arrived and refuses anything that does not
match. Three of the nine flaws concern how request bodies are handled, so the
tests now check that the bytes handed to the signature check are the bytes that
were sent, unchanged, including sequences that are not valid text and that a
careless rewrite would silently replace. Two of the four webhooks already had
tests; these were the two that did not, and they are the two carrying personal
information.

The third is the image settings. One of the nine flaws is in image handling,
and a separate open alert against the image library was set aside on the
grounds that the platform serves only its own images and so never hands that
library anything an outsider supplied. That was true, but it was true by
configuration, and configuration changes quietly. Adding a single outside image
source would have undone the reasoning without touching any code a reviewer
would connect to it. A test now holds that setting in place and, if it is ever
changed, says exactly which alert needs revisiting.

Finally, pull requests now carry a verification checklist. Some things cannot
be checked automatically here — the production build and the browser tests are
not part of the automatic checks — so each one is now written down as a step to
perform by hand rather than remembered, or not, per release.

### Fixed
- **Nine security flaws in the underlying web framework are closed** (Next.js 16.2.6 → 16.2.12). Two allowed requests to be aimed at addresses inside the network, two allowed a response prepared for one visitor to be served to another, one exposed the platform's internal endpoint list without sign-in, two allowed a single request to exhaust the server, one allowed the image service to be tied up with a crafted image, and one allowed the signed-in-only gate to be bypassed.

### Added
- The signed-out redirect gate, both background-check webhooks, and the image settings now have tests. Each covers a behaviour one of the nine flaws lands on, and each was checked by deliberately breaking the code to confirm the test notices.
- A pull request checklist covering the steps the automatic checks cannot perform: the production build, sign-in by emailed link, sign-in with Google onto an existing account, the webhook signatures, and the images on the location pages.

### Changed
- The framework version now accepts corrective releases but not feature releases. Left as it was, the routine update command would have taken a newer feature release instead of the security fix — it said so on screen while installing. Narrowing it this way keeps future corrective releases arriving automatically, which pinning to a single version would have stopped.

## [0.41.3.0] - 2026-08-04

Closes a critical flaw in the sign-in link. Anyone who knew your email address
could have had your sign-in link delivered to their own mailbox instead of
yours, and used it to sign in as you. Nothing was required of you for this to
work. The flaw was in the authentication library the platform uses, and it is
closed twice over: by taking the vendor's patch, and by adding our own check
that does not depend on it.

### Fixed
- **Sign-in links can no longer be redirected to someone else's mailbox.** An address can be written using a character that looks like an ordinary `@` but is not — until a mail service rewrites it, at which point the address quietly becomes two addresses and the link goes to the wrong one. Addresses are now converted to their plain form *before* being checked, so these are refused rather than delivered. Ordinary addresses are unaffected, including plus-addressing and international ones.

### Changed
- The platform now supplies its own copy of this check instead of relying on the authentication library's. It behaves identically to the fixed library version, so the two agree on every address, and the protection stays in place even if a future library release loses it.

## [0.41.2.0] - 2026-08-03

The lint step now actually fails when something is wrong with the code.

It did not before. `biome check` exits 0 on warning and info diagnostics and
fails only on errors, so `pnpm lint` had been printing "Found 3 warnings" and
passing for months. Four real problems sat on the main branch that whole time,
behind a green check mark. `--error-on-warnings` is what turns the step into a
gate, and it is now on for both the CI run and the pre-commit hook.

The lint step also now reads the `scripts/` directory, which it never had. That
is where the maintenance tooling lives: the concierge roster importer that
creates volunteer records inside an organization and emails those people, the
script that grants platform administrator access, and the one that rewrites
stored encrypted tokens. None of it had ever been checked. Bringing it in
surfaced nineteen problems; all but three were mechanical.

The four original problems are fixed. Two were unsafe non-null assertions in the
marketplace routes, and Biome's own suggested repair for those was wrong — it
would have broken the type checker — so they use the pattern the rest of the
codebase already uses. The other two were harmless leftovers.

The pre-commit hook no longer tells you your commit passed when it did not.
Biome repairs files in your working directory, but Git commits from the staging
area, so a repaired file could be fixed on disk and still committed broken,
with the hook reporting success. The hook now notices this and stops, telling
you which files to review and re-stage. It will not re-stage them for you: a
partly-staged file would have unreviewed edits swept into the commit.

A test covers all of it, so removing the gate, narrowing what it reads, or
letting the Biome config drift out of sync now fails the build instead of
quietly disabling the check.

## [0.41.1.0] - 2026-08-03

Every public page now describes what the product actually does. An audit read
all twelve marketing pages against the code behind them and found thirteen
places where the words had drifted from the software — most of them selling
less than we ship, several selling something you could not receive at all.

The pricing page changes the most. Plans now differ by capability, never by
headcount: the "up to 3 opportunities" and "up to 3 team members" caps are gone,
because nothing in the product ever enforced them. Your volunteer roster exports
to CSV on every plan including Free, which the page previously said was a Pro
feature — the exact opposite of a deliberate promise that you should always be
able to get your data back out. Two things you were already paying for but never
saw advertised, reusable shift templates and the advanced analytics dashboard,
are now on the table.

### Fixed

- Pricing no longer advertises limits on volunteers, opportunities or team
  members. There are none, and there never were.
- The volunteer roster CSV export is correctly shown as free on every plan,
  and says plainly that the roster is still rolling out organisation by
  organisation, so nobody hunts for a button their account has not been given.
- ESG reporting is no longer sold as part of a nonprofit's Pro plan. It belongs
  to a company sponsor account, which is priced separately — four surfaces
  offered nonprofits an upgrade that would not have delivered it.
- The matching engine is described accurately: it ranks opportunities against
  the skills on a volunteer's profile. Four pages claimed it also weighed
  certifications, location and availability, and one sold it as a paid upgrade
  when it has always been free.
- Marketplace browsing says what it offers — keyword search plus a remote or
  in-person filter — instead of promising filters by cause, location and
  schedule that do not exist.
- `/screening` no longer promises a notification before a credential lapses.
  Nothing sends one. It now describes what you actually get: expiry dates on
  your credential list, and a 30-day warning on the volunteer's own dashboard.
- `/screening` states that background checks require the Pro plan. The page is
  entirely about background checks and never mentioned a tier.
- Corporate ESG figures are described precisely: shifts, hours and active
  employees honour the date range you pick, while the credential count is
  point-in-time. Four copy blocks implied all four were date-filtered.
- The credential list includes the tenure badges awarded at one, three and five
  years, which were missing.
- `/security` describes the real sign-in methods (emailed magic links and
  Google) and the real roles (owner, admin, staff, read-only).
- The in-app upgrade card shows everything an upgrade buys, including limits
  that improve without crossing a tier — a Starter organisation could not
  previously see that Pro lifts the shift-template cap.

### Changed

- `/about`'s recently-shipped list covers the last two dozen releases instead of
  stopping at v0.17.8, including volunteer-initiated access revocation, the
  concierge roster import and background-check disclosure.
- `/for/nonprofits` describes the Free plan the same way the pricing page does.

### Added

- Guards so this class of drift fails a test rather than a reader: the pricing
  table is generated from the same definition the plan gates use, a new plan
  gate must be declared before it can ship, a paid row with nothing enforcing it
  is rejected, and a company-scoped feature can no longer appear on the
  nonprofit tier table. The roster's "rolling out" caveat is tied to the feature
  flag's real default, so it disappears by itself when the rollout completes.

## [0.41.0.0] - 2026-08-03

Makes the "send us your spreadsheet" onboarding safe to point at real data.
Volunteers loaded from a spreadsheet get exactly one message telling them they
are on an organisation's roster, and it carries the only link to the page where
they can remove that access — so this release is mostly about making sure that
message actually arrives, and that a load can never land on the wrong
organisation.

### Fixed
- **Emails that were never delivered are no longer reported as sent.** When the mail provider rejected a message — most often for sending too fast — the platform recorded it as delivered anyway. A sixty-person roster load could report sixty notices sent with none of them arriving, and nobody would know. Rejections are now detected and reported, and a message that did not go out no longer leaves a record saying it did. This affects every email the platform sends, not only roster notices.
- **A roster load can no longer be aimed at the wrong organisation by a repeated option.** Naming the organisation twice used to quietly use the second one, so a single slip could add people to a stranger's roster and email them. Any option given twice is now refused outright.
- **Loading a roster into a live database now asks you to type the organisation's name back first.** The confirmation cannot be skipped from a script, and a rehearsal run never asks for it.
- **A spreadsheet where someone's name contains a comma now imports correctly** in the volunteer-application importer. Previously every column after the name shifted across by one. Files exported from Excel, files with blank or whitespace-only rows, and files saved on older Macs all read correctly now too, and the line numbers reported for bad rows point at the real line in your file.

### Added
- **A way to send the notices an interrupted load never sent.** If a roster load is stopped partway, the people already added have no idea they were added. Re-running the load could not fix this — it correctly saw them as already on the roster and sent nothing. Feeding the same file with the new recovery option finds exactly the people that load added, and tells only them. Anyone who has since left that organisation is skipped, and reported, rather than being told they were just added.
- **Progress is now shown while notices are going out.** A large load previously sat silent for a minute after the rows finished, which invited stopping it partway — the very thing that caused the problem above.

### Changed
- Volunteers who have left an organisation and revoked its access are refused by the roster recovery tool the same way they are refused everywhere else on the platform.

## [0.40.1.0] - 2026-08-02

Makes sure a background check is filed against the person whose details were
entered. Until now nothing checked that the volunteer you picked and the details
you typed described the same human.

### Fixed
- **A background check can no longer be filed against the wrong volunteer.** The initiate form asks for a volunteer and, separately, for a name, email, date of birth and Social Security number. Nothing checked that the two matched, so picking the wrong row sent one person's Social Security number and date of birth to the screening company while the report came back attached to someone else — and the authorization confirmation recorded a coordinator as having sworn they held a signed form for a report about a different person. The email you enter must now match the address on that volunteer's account, or the check is refused before anything is sent.
- **The screening company is now sent the address on the volunteer's account**, not the one typed into the form. The email field confirms who the volunteer is; it no longer decides where the screening company writes to them.
- **The notice telling a volunteer a check has started now goes to a cleaned-up version of their address**, matching what the screening company receives. An address stored with stray spacing could previously miss delivery entirely, which meant losing the only message that tells someone a check is happening.
- **An address pasted with a trailing space is accepted** instead of being rejected with an unexplained error.

### Changed
- If the name you enter shares nothing with the name on the volunteer's account, the check still runs — legal names and account names differ for good reasons — but the discrepancy is recorded against it, so a later dispute can see it. Names written in any script are compared, not only names written in the Latin alphabet.
- A check is refused if the volunteer has no email address on file, because there is then no way to confirm who the details belong to and nowhere to send them their notice.

## [0.40.0.0] - 2026-08-02

Tells you when an organization runs a background check on you. Until now, the
one person a check was never disclosed to was its subject.

### Added
- **You are now emailed when an organization starts a background check on you.** The message names the organization and the screening company, says that your Social Security number and date of birth went to that company and are not stored here, and states your right to dispute the result. Previously the only background-check email went to the organization's staff, and you heard from us only if the report came back badly *and* the organization chose to act on it. A clean check on someone who had never agreed to one was invisible to them.
- **The email tells you what to do if you did not agree to it.** It names the organization to reply to first, and gives you an address to write to us at. If you have an account, it also links to your profile, where removing an organization stops future checks. It is honest that this cannot stop a check already underway.
- **Volunteers added from a spreadsheet get this email too.** They are the people least likely to know a check is happening, so the notice is deliberately not suppressed for accounts that have never been signed into.
- **Coordinators now confirm they hold the volunteer's signed authorization** before a check can be run, and that confirmation is recorded against the check with who made it and when. The platform cannot see a paper form, so this does not verify anything; it puts a name and a date on an obligation that was previously assumed. Records from before this release are left blank rather than backfilled.

### Changed
- The terms of service now state that we email you when a check is started on you, so the promise is written down where you would look for it.
- Running a background check is refused, with a clear reason, until the authorization confirmation is ticked.

### Fixed
- An administrator acting on a coordinator's behalf is now recorded as the person who confirmed the authorization, rather than the confirmation being attributed to the coordinator.

## [0.39.0.0] - 2026-08-02

Stops the platform showing you the inside of its own database when something
goes wrong, and makes the failures you *are* meant to read clearer rather than
vaguer.

### Fixed
- **Error messages no longer expose internal database detail.** When a request failed unexpectedly, the raw error — including database table and column names — was sent to your browser and, on around seventy screens, printed on the page. Those failures now read "Something went wrong. Please try again." The fix is on the server, so the detail no longer leaves it at all rather than merely going unprinted.
- **Refusals you are meant to act on now say what they are.** Eighteen messages were being replaced by that generic text as a side effect of the change above — "Cannot remove yourself.", "Cannot change the owner's role.", "This person cancelled.", "End time must be after start time." and others across team management, shifts and reporting. All eighteen now reach you intact.
- **A background-check provider outage reads as temporary again**, instead of as a permanent failure. It also now alerts us, which it did not before.
- **Nine screens that failed silently now say so.** A failed load used to fall through to a normal-looking empty state: "No shifts found" when the schedule could not be read, "No credentials yet" to a volunteer whose background check was verified, an unchecked marketplace switch implying your organization was not listed, and "UTC (default)" for an organization whose shift times are not in UTC. Each now shows the failure and a Try again button.
- **The application detail page keeps its heading when it fails to load**, and the credential-claim page offers a retry instead of only telling you the link is dead — which it could not actually know.
- **Ending an impersonation session no longer prints the server's raw response** into the admin banner.

### Changed
- Failures a user is meant to read are now told apart from faults we need to investigate, and the two are handled separately: the first are shown, the second are recorded for us with the detail intact. Recording is capped per operation so an outage cannot drown out everything else, and rare one-off warnings are never sampled away.
- Error wording on volunteer-facing pages matches the rest of those pages rather than the staff voice ("We couldn't save that preference. Try again.").
- Several error messages that were announced to screen readers on some pages and not others are now announced consistently.

## [0.38.6.0] - 2026-08-01

Closes a permissions hole in team management. If your organization has more than
one administrator, this changes what they can do.

### Fixed
- **An administrator can no longer make someone else an administrator.** Only the organization owner can now grant the Admin role — by invitation or by changing an existing member's role. The Team settings page has only ever offered the Admin option to the owner, but that was the only thing stopping it: the server accepted the change from any administrator, so anyone able to send the request directly could spread administrator access without the owner's involvement. The server now decides, and the page's behaviour is unchanged for everyone.
- **Losing your access now takes effect immediately when inviting someone or changing a role.** If an administrator is demoted while they still have the Team page open, both of those are refused on their next attempt. Permission used to be decided once, when the page's session was established, so a demoted administrator could still carry it out. Removing a member is not yet covered by this and is being fixed separately.

### Changed
- An administrator who re-submits the Admin role for someone who is already an administrator now gets a clear refusal rather than a silent success. Nothing was being changed in that case, but the refusal is deliberate: the rule is that an administrator never grants Admin, regardless of who they are pointing at.

## [0.38.5.0] - 2026-08-01

Nothing in this release changes the product. It repairs the project's own
documentation, which had two competing copies of two files and a docs site that
had not built since March.

### Removed
- **The duplicate `TODOS.md` and `DESIGN.md` in the repo root and `docs/`.** There were two of each, they had drifted apart, and neither was a superset — so reading one and concluding you had the full picture was a mistake anyone could make and several people did. There is now exactly one of each: `DESIGN.md` in the repo root, `TODOS.md` under `docs/`. Rules and open items that existed only in the deleted copies were merged into the survivors first, not dropped.

### Fixed
- **The documentation site builds again.** It had been failing outright since a `{{ … }}` in prose was read as template syntax, and its entire navigation pointed at six pages deleted on 2026-03-09 — so every link was dead for about five months. Nothing caught it because nothing built the site.
- **The docs site was titled with a competitor's name** ("VolunteerMatch" rather than "VolunteerReady") from the day it was created.
- The design system no longer overstates how consistent the app is. Three rules described as settled — the focus ring, the disabled state, and explicit transition lists — are each honest now about the parts of the codebase that do it differently, so nobody reads an aspiration as a description of what ships.

### Added
- **CI now builds the documentation site,** so the failure above cannot silently return.
- **A test that every navigation link resolves to a page that exists.** Building the site is not enough on its own: the site builder only checks links written inside pages, and stays green when a link in the navigation config points at a file that was deleted — which is precisely how the dead navigation survived five months unnoticed.

## [0.38.4.0] - 2026-08-01

### Added
- **Applications, Opportunities, Shifts and Team now work on a phone.** Each of those pages was a wide table that you had to drag sideways to read; below a laptop width they are now lists of cards you can scan and tap with one thumb. The Volunteers page got this treatment last week — the other four have caught up, so every staff list in the product now works the same way on a small screen.
- Each card keeps the actions that live only on that list, so nothing you could do at a desk becomes impossible on a phone: publish or close an opportunity, mark a shift complete, cancel or delete it, change a teammate's role or remove them. Tapping an application opens it; tapping a shift's title opens its details.
- The shift details panel now names the opportunity a shift belongs to, which previously appeared only in the desktop table.

### Fixed
- **The top bar no longer runs off the side of the screen.** On every signed-in page it was pushing the account menu past the right edge — barely noticeable on a phone, but about 126px off on a tablet or a narrow window, where the wordmark and both switchers are all on screen at once. Organization and company names now shorten to fit instead of shoving everything along.
- Page headings with a filter and a button beside them no longer push those controls flush against the edge of the screen; on a narrow window the button now wraps onto its own line. This was most visible on **Opportunities**.
- **Acting on two rows at once no longer re-enables the first one.** Changing one teammate's role while another change was still saving made the first row look ready again, so it could be submitted twice and the two saves could land in either order — a teammate could end up with the role from the first click. Every row you are part-way through is now held until its own save finishes. This affected Opportunities, Team and the Volunteers roster; Shifts had no such protection at all and now does.

### Changed
- On a phone, each card shows what you need to scan for and drops the rest: an application leads with who sent it, its status and any screening flags; a shift leads with when it runs and how many places are filled; an opportunity leads with its title, status and where it is. The full detail is one tap away.

## [0.38.3.0] - 2026-07-31

### Added
- Click any volunteer on the **Volunteers** page to open their record. It shows their email and phone, the date you added them and why they are on your roster, whether they have an account yet, and every shift they have worked with you — each with its date, time and hours — plus the total. Until now the roster was the only list in the product that went nowhere when you clicked it.
- On a phone or tablet, tapping a volunteer's card opens the same record as a sheet that slides up from the bottom.
- The shift history and hours are **your organization's only**. If a volunteer also works with another organization, none of that appears here, and the totals match the shift count already shown in their row.
- A volunteer with a long history shows their fifty most recent shifts, and says so. The totals above the list still count all of them.

### Changed
- On a phone, **Remove** has moved off the volunteer's card and into their record. Tapping the card opens the record; removing someone is one step further in, which makes a mis-tap on a list you are scrolling much less likely. On a desktop, **Remove** stays on the row.

### Fixed
- A volunteer with no email address on file now shows a dash in the roster instead of a blank line.

## [0.38.2.0] - 2026-07-31

### Changed
- Adding volunteers is now built for a list. The form stays open after each person is added: the boxes clear, the cursor goes back to **Name**, a running count shows how many you have added, and the button becomes **Add another** next to **Done**. Typing in a sign-up sheet or a spreadsheet of twenty names no longer means reopening the form twenty times.
- When you close the form, a note above your roster says how many volunteers were added. If a search filter is hiding the people you just added — which is easy to hit if you searched for someone, did not find them, and added them there and then — the note offers to clear the search so you can see them.

### Fixed
- **Done** can no longer be pressed while someone is still being saved. Previously, ending a batch quickly could drop the last person from your roster on screen even though they had been added, with nothing to indicate anything was wrong.
- Rotating a tablet, or resizing a window, while the form is open no longer wipes what you have typed and resets the count to zero.
- On a phone, a long form now scrolls inside the sheet instead of running off the bottom of it.
- The running count no longer nudges the form as it appears. On a phone the name box used to jump 20 pixels at the exact moment your cursor landed in it and you started typing the next name.
- Screen readers now say "Adding…" while a volunteer is being saved and read the running count as it changes, so the moment when both buttons are unavailable is explained rather than silent.

## [0.38.1.0] - 2026-07-30

### Changed
- The Volunteers page now works on a phone. It used to be a five-column table that ran off the side of the screen, so checking your roster on a Saturday morning meant scrolling sideways to read anybody's name. On anything narrower than a laptop — phones and tablets alike — it is now a list of cards: name and account status on one line, email and a quiet **Remove** on the next. The columns that only matter at a desk — when someone was added, how many shifts they have done — drop away rather than being squashed.
- Adding a volunteer on a phone or tablet opens a sheet that slides up from the bottom instead of a box floating in the middle of the screen, so the on-screen keyboard no longer fights the form. Every field, and the wording, is identical to the desktop version.
- **Undo** now appears on the toast after you remove someone, and the toast stays up long enough to reach for it. If that person has since asked your organisation to stop contacting them, the undo is refused and says so, rather than quietly doing nothing.

### Fixed
- When something goes wrong loading your applications, opportunities, team members or shifts, you now get a clear "we couldn't load this" message with a **Try again** button. Before, these pages could show raw internal error text — including database detail that should never reach a screen.
- The Shifts page no longer claims you have no shifts when it simply failed to load them. That was the worst possible answer to give someone checking whether Saturday is covered: a broken page that looked correct.
- Screen readers now announce removals and undos by name, and every **Remove** button announces who it removes instead of reading as "Remove" over and over down the page. Errors in the add-volunteer form are announced when they appear — including the common, harmless "already on your roster", which previously made a working form seem to do nothing.
- Removing one volunteer no longer greys out the **Remove** button on every other row while it saves.

## [0.38.0.0] - 2026-07-29

### Added
- Organisations on the volunteer roster pilot can now download their whole roster as a spreadsheet. There is an **Export CSV** button above the list on the Volunteers page, and it works on every plan including the free one — an organisation that cannot get its data back out has not really chosen to stay. The file has one row per volunteer: name, email, phone, whether they have signed in yet, how they joined you, when they were added, and how many shifts they have attended.
- Sending us your volunteer spreadsheet is now a real offer rather than an intention. We can load a `name,email,phone` CSV straight onto your roster, through exactly the same path as adding someone by hand — so a volunteer who previously asked an organisation not to add them back is still refused, and you are told which row and why. Column headings are flexible ("Full Name", "E-Mail" and a dozen other spellings all work), rows go in one at a time so a single bad row cannot cost you the other fifty-nine, and running the same file twice adds nobody twice.
- Everyone loaded from a spreadsheet who already has an account gets the same email they would have got if a coordinator had added them by hand — the one naming the organisation and linking to the page where they can revoke its access. They go out one at a time rather than all at once, and any that fail are reported by name instead of disappearing.
- The dashboard checklist now carries an "Add your volunteers" step, complete once ten people are on your roster — the same number at which we stop offering to import your spreadsheet, so the product cannot congratulate you for finishing something it is still nudging you about. Organisations outside the pilot do not see the step at all, rather than seeing one they are not allowed to complete.
- Platform admins get a fifth bar on the onboarding funnel for organisations whose roster has filled up, a per-organisation roster count in the table, and a separate "Roster activation" figure for the launch metric that actually matters: organisations that added ten or more volunteers themselves within a week of signing up.

### Fixed
- A volunteer's own display name could carry a hidden carriage return that broke out of its column in an exported spreadsheet, letting the text after it land in the first column of a new row — where it skipped the protection that stops a spreadsheet treating a cell as a formula. Names and phone numbers are now quoted whenever they contain one, and a formula hidden behind a leading tab or newline is caught too.
- Exporting a roster and importing it again could quietly corrupt it. Values we defend against spreadsheet formulas — anything beginning with `@`, `=`, `+` or `-`, which includes every international phone number — came back with an extra apostrophe on the front and were saved that way. The importer now undoes that, so a roster survives the round trip.
- One unbalanced quote mark in a spreadsheet used to swallow every line after it into a single field. A sixty-row file would report "0 valid, 1 invalid" and blame a missing email address, with nothing to suggest fifty-nine people had been dropped. The importer now refuses the file and names the line the quote started on.
- Looking an organisation up by either its id or its web address had no rule about which won when the two collided, and an organisation's web address is allowed to look exactly like another organisation's id. Ids now always win.

### Changed
- The roster download is rate limited, and refuses anyone who is not staff at that organisation, whose organisation is suspended, or whose organisation is not in the pilot — answering all three with the same "not found", so the address cannot be used to discover which organisations exist.
- A roster download interrupted part-way now ends with a line saying the file is incomplete and must not be used, instead of stopping mid-way and looking finished.

## [0.37.2.1] - 2026-07-29

### Changed
- The privacy policy names the background check providers where it matters and refers back everywhere else. It had started naming both in four separate places, which is four places to forget when the list changes. Both are now named where you are actually handing over a Social Security number, and in the table of everyone we share data with; the storage and retention sections point at that table instead of repeating it. Nothing is disclosed less clearly — the storage section sits directly beneath the table it refers to.

## [0.37.2.0] - 2026-07-29

### Changed
- The privacy policy and terms now name both background check providers. They named only Checkr, and had since launch, while Sterling has been live the whole time — organisations connect it from their settings, and it receives the same Social Security number and date of birth Checkr does. The marketing pages had been advertising both providers for months, so the two halves of the site disagreed about who handles the most sensitive data we touch. The privacy policy goes to version 1.2.
- The terms of service said "you authorize Checkr to conduct the check" and "you have the right to dispute the accuracy of background check results directly with Checkr". For anyone screened through Sterling, both sentences named the wrong company — the second being the sentence that tells you where to go to correct a report that could cost you a volunteer position. Section 6 now says the check is run by whichever provider the requesting organisation uses, and that if you do not know which one holds your report, you can ask them or ask us and we will tell you.
- The security page said the adverse action workflow belongs to the Checkr integration. It does not: it lives in the platform and runs identically whichever provider a check goes through. It also said only Checkr tokens are encrypted before storage; Sterling API keys are encrypted the same way, and the page now says so.

### Added
- A test that reads the list of background check providers the platform can actually route to and fails if the privacy policy does not disclose one of them. This gap was found by a person reading the page against the code; adding a third provider without disclosing it is now a failing test rather than something somebody has to notice.

## [0.37.1.0] - 2026-07-28

### Changed
- The privacy policy now describes how the platform actually works. It said your data reaches an organisation "when you apply" — which stopped being the whole story when organisations gained the ability to add volunteers to a roster directly, from an email address, before you have applied and before you have an account. That path is now written down, along with what an organisation can do once it holds you: see your volunteer profile, schedule you for shifts, and request a background check. The section on who your data is shared with previously named only our suppliers and not organisations at all, which had become the largest omission in the document.
- Leaving an organisation is now listed as a right you hold, alongside access, correction, deletion and portability. It is the only one you exercise yourself, from your profile, without emailing anyone and without waiting thirty days — and the policy says so, rather than routing every right through the same contact address.
- The policy is explicit that revoking is not deleting. An organisation you leave keeps your application, the shifts you were already booked on, and the hours you volunteered. It can also still record whether you turned up to a shift you had already agreed to, which nothing previously told you.
- Both limits on leaving are stated plainly wherever leaving is described. A profile you have set to Public stays publicly visible until you change that, so leaving one organisation does not hide you from anyone. And if you are on that organisation's staff as well, leaving its volunteer list does not touch your staff access. The in-app confirmation had been saying both for a release; the public pages had not.
- Rejoining an organisation you left requires signing in first. Applying while signed out submits an application that is not linked to you, so it cannot lift the block you placed — the pages that suggested plain "apply again" were describing a route that quietly does not work.
- New questions on the volunteer and how-it-works pages cover leaving an organisation, what leaving does not undo, and what happens to an application you submitted before you had an account. The last of those had shipped with no public explanation anywhere, so anyone who applied anonymously met a consent prompt they had no way to look up.
- The security page now lists volunteer-controlled access revocation as a practice, and no longer says "if you leave, your data leaves with you" without qualification — "leave" now has a second, narrower meaning where the opposite is true.

### Fixed
- The six city pages now show the product screenshot beside the headline. They never have: the image pointed at a file that has never existed in the repository, and because a missing image is hidden rather than shown broken, the right-hand half of every one of those pages had simply been empty since they launched. The image now comes from the same catalogue as every other marketing screenshot, so a missing file fails CI instead of quietly blanking the page.
- The volunteer profile screenshot was captured before the "Organisations you volunteer with" card existed, and its caption promised things the picture did not show. It has been retaken and the card is called out directly.
- Several image descriptions read aloud by screen readers named things that are not in the picture. They now describe what is actually there.

## [0.37.0.0] - 2026-07-28

### Changed
- Leaving an organisation now actually removes its access to you. Version 0.36.0.0 added the Leave button and was honest that it did little: it took you off their list, and the confirmation said in as many words that nothing stopped them adding you straight back. That was true, and it meant the button did not really do the thing people pressed it for. An organisation could put you back with two clicks, and in the meantime it could still see your volunteer profile, give you credentials, and request a background check on you — the last of those being the one that collects a Social Security number and date of birth and sends them to a background-check company. Leaving now closes all of that. They cannot add you back, and no-one at the organisation can undo it.
- You can still go back if you want to. Applying to them again, or signing up for one of their shifts, restores the relationship — and the confirmation says so, rather than promising something permanent and letting you find out later it was not. Coming back is always your move, never theirs.
- The list now shows every organisation that holds your details, not only the ones that have you on a list right now. This closes the way around the whole thing: an organisation that saw you leaving could simply take you off its list first, and you would have had nothing left to press — while the shift it had signed you up for kept its access alive indefinitely. Organisations that only have an application you sent, or a shift you were signed up for, now appear too, each saying which it is.
- The section says plainly what these organisations can do — schedule you for shifts, see your volunteer profile, and request a background check — instead of only describing the list. Background checks were left out of that sentence at first, on the grounds that most organisations never use them and naming it would worry people for no reason. That had it backwards: the people who most needed to know were the ones deciding whether to stay, and they were the only ones who never saw it.
- If you are on an organisation's staff as well as its volunteer list, leaving the volunteer list does not touch your staff access, and the confirmation now says that rather than telling you access was removed when it was not.
- Anyone who left an organisation before this release has been given the same protection, without having to do anything. Organisations that legitimately added someone back after they left are left alone.

### For organisations
- If a volunteer leaves you, you cannot add them back, and Undo will not restore them. You will see "This person left your roster and asked not to be added back. They can rejoin by applying or signing up for one of your shifts." Nothing you already recorded is affected: their application is still yours, every hour they volunteered is still in your reports, and any credential you issued is still there and can still be revoked. What ends is your ability to act on them going forward.
- Approving an application from someone who has left you will no longer put them back on your list. The application is still approved and still yours; it just does not re-create the connection they ended.

## [0.36.0.0] - 2026-07-28

### Added
- You can now leave an organisation's volunteer list yourself. An organisation can put anyone on its list by typing in an email address, and the email we send to say so has always ended "if this wasn't expected, you can leave their roster from your profile" — but there was nowhere to do it. There is now: an **Organizations you volunteer with** section at the top of your profile, listing every organisation that has you on its list, each with a Leave button. It also says how you got there, so "why am I on this list?" has an answer — either their staff added you, or they approved an application you sent.
- Leaving asks you to confirm first, and the question is honest about what leaving does not do. An application you already sent stays sent, the hours you have already volunteered stay recorded with them, and nothing stops them adding you again. It takes you off the list; it is not a way to make an organisation forget you.

### Changed
- If that list fails to load, the page now says so instead of showing an empty section. On a page whose job is telling you which organisations hold your details, "we couldn't check" and "nobody has you" must not look the same. Leaving your last organisation likewise leaves the section in place, saying nobody has you on a list, rather than the card vanishing out from under you the moment you press the button.

Nothing changes for organisations. Removing someone from your volunteer list, and everything that list feeds, works exactly as before — a volunteer leaving looks the same to you as a coordinator removing them, and every hour they recorded stays in your reports.

## [0.35.1.0] - 2026-07-28

### Changed
- The sign-in path a staff-added volunteer takes to claim their account is now tested for real, from end to end. Version 0.33.0.0 fixed two problems here — people whose email address an organisation had typed in were locked out of "Sign in with Google", and signing in did not clear the "never signed in" mark that holds back their email. Both fixes were correct, but the tests behind them stopped short of the thing that actually decides the outcome: they confirmed the right settings were in place, not that signing in produced the right result. Every existing test of a signed-in page skips signing in altogether. The tests now walk the whole way through — a volunteer is added to a list, a sign-in link is opened in a browser, and the list is checked afterwards to confirm it has stopped saying "No account yet" and now says "Has account".
- The same for the promise the volunteer list is meant to keep. A volunteer who has never signed up is added, put on a shift, marked as having attended, and then found in the organisation's own report as hours worked — the figure checked against the length of the shift rather than merely confirming a row appeared. Each half of that journey was already tested; nothing had tested that it joins up.
- "Sign in with Google" cannot be reached by a test browser, because it depends on Google itself. Those checks instead run the real sign-in machinery directly against a real database, which has the side benefit of running on every proposed change — the browser-based tests still have to be started by hand.

No change to how anything behaves.

## [0.35.0.0] - 2026-07-28

### Added
- Volunteers on your list can now be put on a shift. Until now that list was somewhere to record people and nothing else — you could add someone and then do nothing with them. Open a shift and there is now an "Assign volunteer" box that searches your own list; choosing someone puts them on the shift. Anyone already on that shift is left out of the search, so you cannot pick a name whose selection would only fail. Someone who signed up and later cancelled can be put back on, and someone waiting for a place can be given one.
- Adding one more person to a full shift now asks first, and says how full it is: "Saturday Morning Sort is full — 9 of 9 spots taken. Add Maria Garcia anyway?" You can go over the limit — you just have to mean it. Afterwards the shift reads "10 / 9" in amber rather than quietly looking normal again, so a shift you deliberately overfilled keeps saying so.
- Shift screens now show which volunteers will not get an automatic reminder. Version 0.33.0.0 stopped sending automatic emails to people who have never signed in, and said at the time that shift screens did not yet show this — so a coordinator had no way to tell a reminder had been withheld, and would reasonably assume the volunteer had been reminded. Those volunteers are now marked "No account yet" wherever they appear on the shift, and a line above the list reads "3 volunteers won't get an automatic reminder — no account yet." Assigning someone usually happens weeks ahead; this is what you see on the Friday afternoon you are checking Saturday is covered, which is the last point at which you can still phone them. The same mark appears beside each name in the assign box, so you know before choosing rather than after.

### Changed
- Shift and attendance statuses now read as words. They were previously shown exactly as they are stored inside the system, so the screen said WAITLISTED, NO_SHOW and COMPLETED. They now say Waitlisted, No Show and Completed, as every other status in the product already did.
- All of the above is still switched on one organisation at a time while the volunteer list is being trialled. Organisations without it see their shift screens exactly as before, and the assign box is not merely hidden from them — the underlying actions refuse as well, so it cannot be reached by another route.

## [0.34.0.0] - 2026-07-28

### Added
- Approving someone's application now adds them to your volunteer list. Until now that list only held people a coordinator had typed in by hand, so everyone who applied and was accepted was missing from it — it could not honestly be called your list of volunteers. Approving is the moment an organisation accepts someone, so that is the moment they appear. People who applied before ever signing in are added when they confirm the application is theirs, which is the point their account and their application first become connected.
- Removing someone from your volunteer list now sticks. Re-saving an application that was already approved no longer quietly puts them back. Genuinely approving them again does, because that is a fresh decision.
- "Not mine", on the card offering you applications submitted under your email address. Previously the only button was "Add to my account", and the card stayed until you pressed it — so in exactly the situation the card exists to protect you from, where a stranger has used your address, you were left with a notice that would not go away and a single button that handed them access. Declining asks you to confirm, then removes the application from the card for good and does not offer it again.

### Fixed
- Applications submitted under your email address by someone else no longer appear on your dashboard as your own pending applications, and no longer influence which opportunities are recommended to you. Attaching such an application already required your confirmation; showing it did not, so an organisation you had never applied to could still put itself on your dashboard. Only applications actually connected to your account are shown.
- Someone signing in on your behalf from a support session no longer sees their own unattached applications on your dashboard. The two halves of "who is this" disagreed while support was acting as you.
- Confirming an application is yours when you had already applied to the same opportunity now tells you so, instead of failing with an unexplained error and leaving that application permanently stuck.
- Accepting an invitation to join an organisation or a company now checks the invitation against the account actually being joined. While support was acting on someone's behalf those were two different people, so an invitation addressed to the support account could have added the person they were helping to an organisation instead. Both kinds of invitation were affected.
- Accepting a company invitation while support is acting on someone's behalf is now recorded against the support account too, so it is clear who actually clicked.
- The list of applications offered to you is now found using an index. It previously read the whole table on every visit to your applications page.

### Changed
- Tests now run automatically on every proposed change and on every change to the main branch. The checks confirming that an application cannot be claimed by someone with a merely similar email address need a real database and a separate command, so nothing was obliged to run them. They now run on every change.

## [0.33.1.0] - 2026-07-28

### Fixed
- Applications you submitted before signing up are no longer added to your account automatically. Anyone could send in an application using someone else's email address, and the next time that person signed in it was silently attached to them — handing the receiving organisation the same access to their volunteer profile as if they had genuinely applied. You now see anything submitted under your address and decide, one by one, whether it is yours. Nothing is attached until you say so, and the card tells you plainly that confirming lets the organisation see your profile.
- The organisation an application belongs to could not be seen or claimed by anyone whose email address merely resembled yours. An earlier version of this fix compared addresses in a way that treated `_` and `%` as "match anything", so somebody registered as `j_smith@example.com` could have claimed an application belonging to `j.smith@example.com`. Addresses are now compared exactly.
- Someone signing in on your behalf from a support session can no longer attach their own applications to your account. The two halves of "who is this" disagreed while support was acting as you, so an application belonging to the support account would have been filed under yours.
- An application can no longer be pushed out of reach by a flood of newer ones. The list of applications offered to you is capped, and it now keeps the oldest — the one you are most likely to actually have submitted — rather than the newest.
- Applying anonymously with capital letters in your email address ("Jane@Example.com") no longer slips past the duplicate check and creates a second application.

### Changed
- Opening your applications page no longer quietly writes to your account. It only reads.

## [0.33.0.0] - 2026-07-27

### Fixed
- Anyone whose email address an organization had typed into the system was locked out of "Sign in with Google", permanently and with no way to recover. Signing in produced an error saying an account already existed — which was true, because the organization's action had created one — but nothing could be done about it, and the person had never taken any action themselves. The same lockout also hit anyone who originally signed up with a sign-in link and later tried Google. Google confirms an address belongs to you before telling us about it, so both now sign in to the account that is already there.
- "Sign in with Google" now refuses to proceed when Google does not confirm the address belongs to the person signing in. Google normally does confirm it, but not always — on organisation accounts whose domain ownership was never verified it says so explicitly, and we were not reading that. Since a Google sign-in can now join an account that already exists, accepting an unconfirmed address would have meant joining someone else's. Signing in with a link is unaffected.
- Volunteers added by staff stayed marked as never-signed-in even after they signed in. Nothing anywhere changed that mark, so it would have stayed wrong forever — and every automatic email described below would have kept being withheld from someone who had clearly turned up. Signing in, by link or by Google, now marks the account as claimed, once, recording when it first happened.

### Changed
- Automatic bulk emails are no longer sent to people who have never signed in. When staff add a volunteer by typing their email address, that person has not asked to hear from us, so weekly digests, opportunity round-ups, "we miss you" nudges, and shift reminders are held back until they sign in for the first time. Everything a person asked for, or needs to receive, is unaffected: sign-in links, application updates, invitations, credential requests, and the notice telling them an organization added them all still go out.
- Each withheld email is now recorded, so it is possible to answer later whether a particular volunteer was sent a particular reminder. Previously only successful sends were recorded, which would have left a withheld reminder indistinguishable from one that was never due.
- Shift reminders withheld this way are silent to staff for now. A coordinator should assume a volunteer who has never signed in has not been reminded, and contact them another way. Showing this in the shift screens is separate work that has not landed yet.
- Three settings were added so each of these behaviours can be switched back off without a code change, in case any of them causes an unforeseen problem. Switching off the sign-in mark also switches off the email hold, because otherwise the people being held would have no way to stop being held.
- Added `pnpm check:stranded-unclaimed`, a read-only check to run before deploying. It finds anyone marked never-signed-in who has in fact already signed in — they would otherwise start silently losing bulk email — and prints the correction to apply.

## [0.32.4.0] - 2026-07-27

### Fixed
- The cap of 10 volunteer invitations per organization per day could be exceeded by sending several at the same moment. Each request counted the day's invitations and then created one, and nothing stopped two requests from counting before either had finished — so all of them saw the same number, all decided there was room, and all went through. Tested against a real database, an organization with 9 invitations already sent could land 5 more at once, for 14 against a limit of 10. Requests for the same organization are now processed one at a time, so the count each one sees includes every invitation that came before it. Different organizations are unaffected by each other.
- A code comment claimed this was already prevented. It was not, and that claim is the reason the gap survived earlier review.

## [0.32.3.0] - 2026-07-27

### Fixed
- A shift or recurring template could be linked to an opportunity belonging to a different organization. An opportunity's title is shown alongside every shift in your own lists, so staff could attach another organization's opportunity to one of their own shifts and read that organization's title back out of a list that was otherwise correctly limited to them. The previous release's fix did not cover this, because the exposed record was reached through the link rather than by its ID. Creating a shift, creating a template, and editing a template were all affected, and shifts generated from an affected template inherited the same bad link. Links of this kind that already exist are cleared automatically on deploy.
- Shifts can now be linked to a different opportunity, or unlinked, after they are created. Previously the link could only be set when the shift was created and never changed afterwards.
- Any signed-in person could learn whether an arbitrary shift existed, what state it was in, and whether it was starting within 24 hours, by requesting a check-in code for a shift ID that was not theirs. The ownership check ran last, after the responses had already given those answers away. It now runs first, and a shift you have no signup for is reported exactly the same way as one that does not exist. Self check-in had the same problem, and now verifies the check-in code before looking the shift up at all.
- Signing up for a shift, joining a waitlist, cancelling a signup, and leaving a waitlist no longer reveal whether a shift exists, or that staff cancelled it. A shift that was cancelled or completed now reads as "not found", the same as one that was never real. Messages about a shift being full, or about a signup you already have, are unchanged — those describe a queue you are in or a decision you already know about, rather than something private to the organization.
- Those same actions previously reported every refusal as an unexpected server error instead of a normal one.

### Changed
- Signing up for a shift and joining a waitlist are now rate limited per person. Each one puts your name and email address on an organization's roster, and neither requires any prior connection to that organization.
- Tests that run against a real database are serialized again. The setting meant to do this was removed in a newer version of the test runner and had been silently ignored since, so those tests had in fact been running at the same time against a single database, avoiding interference only by coincidence.

## [0.32.2.0] - 2026-07-27

### Fixed
- Staff at one organization could read and change another organization's shifts by using a shift ID that wasn't theirs. Eleven actions took a shift or template ID from the browser and never confirmed it belonged to the organization making the request. The read side exposed a shift's full signup roster — every volunteer's name and email address. The write side was worse: another organization's shift could be renamed, have its capacity changed, be cancelled, be force-marked complete, have attendance recorded against it, or be **deleted outright**, which also destroyed the attendance history attached to it. Editing or deleting a recurring shift template had the same hole. In every case the audit log recorded the change under the organization that made it rather than the one it happened to, so the record pointed at the wrong place. All eleven now confirm the shift or template is yours before reading or writing anything.
- Inviting a volunteer to apply no longer accepts an opportunity belonging to a different organization. Staff could send an invitation naming another organization's opportunity, and the email that went out carried *that* organization's name — so the volunteer saw an invitation apparently from an organization that never sent it.
- A request for a shift or template that isn't yours now reads as "not found" rather than "not allowed", matching the volunteer-record behavior from 0.32.1.0, so a response cannot be used to work out whether a record exists. Generating shifts from a template already checked ownership but reported the failure as an unexpected server error; it now matches the rest.

### Changed
- Attendance can be recorded two ways — a coordinator marking someone present, or a volunteer checking themselves in with a QR or location code — and the two are permitted on completely different grounds. The code now requires every caller to state which of the two applies rather than leaving it implied, so a later change cannot quietly give a staff action the volunteer's weaker check.

## [0.32.1.0] - 2026-07-27

### Fixed
- Staff could act on **any** person in the system by pasting their user ID into a form, even someone belonging to an entirely different organization. Four staff actions took a user ID and never checked that the person had any connection to the organization making the request: viewing a volunteer's profile, issuing a credential, revoking a credential, and starting a background check. The background-check case was the most serious — it sends a person's Social Security number and date of birth to a paid third-party service, and the only interface for it is a free-text "Volunteer User ID" box. User IDs are not secret; they appear in public profile links. Every one of these actions now confirms the person actually belongs to your organization first, and the check runs before anything is written or sent to an outside service.
- Removing a volunteer from your roster no longer strands their credentials. Their credential stayed visible in your organization's list, but the Revoke button beside it would fail permanently — exactly when revoking matters most.

### Changed
- Issuing or revoking a credential, and starting a background check, now record in the audit log *why* the action was permitted — roster membership, an application, a shift signup, staff membership, or (when revoking only) an existing credential. When reviewing what happened after the fact, the record of who was allowed to do something is the hardest part to reconstruct, because a roster entry can be removed later. Note that issuing a credential as part of resolving a background check does not yet record this.
- A request for a volunteer who isn't part of your organization now reads as "not found" rather than "not allowed", so the response cannot be used to confirm whether an account exists.

## [0.32.0.0] - 2026-07-27

### Added
- Organizations can now keep a roster of their volunteers directly, without waiting for each person to sign up first. Staff add someone by name and email, and that volunteer can immediately be scheduled for shifts and have their hours recorded and reported on. This is the foundation of the feature and ships behind a per-organization switch that is **off by default**, so no organization sees it until it is turned on for them. The roster page shows who is on the list, whether they have an account yet, and how many shifts each person has worked with your organization.
- Someone who already has a VolunteerReady account now gets an email when an organization adds them to its roster, telling them who added them and where to leave the roster if it was unexpected.

### Changed
- Email addresses are now stored in one consistent form. Previously the same person could exist as `Bob@shelter.org` and `bob@shelter.org`, which meant a lookup by address could silently miss the account — including the check that decides whether someone should receive automated mail. Addresses are normalized on every write and existing records were converted, including the addresses stored on applications, invitations and status-lookup links, so nothing becomes unmatched. Signing in with Google normalizes the address the same way, so an account is never duplicated because of capitalization.

### Fixed
- QR check-in tokens are now compared in constant time. The previous comparison could reveal, a character at a time, how much of a guessed token was correct.
- `DESIGN.md` described a forest-green staff sidebar and a 220px width the application does not have, and omitted the top bar entirely. Every contributor is told to read that file before making a visual decision, so the stale description was actively producing wrong work; it now matches what ships.

## [0.31.0.0] - 2026-07-21

### Added
- Volunteers now see opportunities filtered to the ones they're qualified for by default, on both an organization's public listing page and the signed-in cross-org browse page (`/app/browse`). A "Show opportunities I'm not qualified for" checkbox reveals everything again, and anyone who hasn't set up their skills yet still sees the full list along with a nudge to add skills for a better match.

### Fixed
- A user who set up a company account but not a nonprofit organization no longer gets redirected back to the "getting started" screen when visiting an organization-only page like Opportunities — they're sent to their company page instead, since they'd already onboarded, just not as a nonprofit.
- The "Add company" link and the company-creation page now make clearer that a company account is a separate, corporate-sponsor concept from setting up a nonprofit organization, with a direct link to organization setup for anyone who lands there by mistake.

## [0.30.0.0] - 2026-07-20

### Added
- When impersonating a user who belongs to more than one company, you can now pick which one to view. Previously, impersonation always landed you on the person's oldest company with no way to reach the others — closing the company half of the known limitation called out in v0.29.3.0 (the equivalent gap for connecting a background-check provider while impersonating is still open). The company page now shows a list of every company the person belongs to when there's more than one, and the sidebar's "Company" link takes you there instead of guessing one.

### Fixed
- Actions taken on a company while impersonating someone (switching the active company, inviting a member, linking or unlinking a nonprofit) now correctly record in the audit log that an admin was impersonating, instead of attributing the action solely to the impersonated person.

## [0.29.3.1] - 2026-07-20

### Fixed
- Bumped three transitive dependencies flagged by GitHub security alerts, with no application-facing changes: `brace-expansion` (denial-of-service via exponential-time pattern expansion), `ws` (memory exhaustion from crafted WebSocket frames — dev/build tooling only), and `uuid` (a buffer bounds check gap in unused code paths).

## [0.29.3.0] - 2026-07-20

### Fixed
- **Platform-admin impersonation ("act as this user" for support) now works consistently everywhere, not just inside the main app.** Previously, impersonation was only honored by the core app's data queries — a few specific pages and actions still saw the admin's own identity instead of the person they were supporting: the ESG report CSV/PDF export, the company dashboard's access guard and its "which company am I in" redirect (which could loop indefinitely for an impersonated user), the Checkr background-check connection flow, and accepting a company invite while impersonating (which previously always failed). All of these now correctly act on behalf of the impersonated user.
- Fixed a redirect loop on `/app/company` for an impersonated user who isn't a member of the admin's own company.
- Accepting a company invite while impersonating a user no longer fails — it now checks the invite against the impersonated person's email instead of the admin's.
- If impersonation lookup itself fails (a rare, transient error), affected pages and actions now safely stop and ask you to retry instead of silently falling back to the admin's own account or data.
- Audit logs for ESG report generation, Checkr account connections, and company invite acceptance now record when the action was taken by an admin impersonating another user, not just who it was attributed to.
- Known limitation: if the person you're impersonating belongs to more than one organization or company, these fixes always act on their oldest one — there's no way yet to pick a different one while impersonating.

## [0.29.2.0] - 2026-07-15

### Fixed
- **Fixed a bug where managing more than one company account could show you the wrong company's data.** If your account belonged to two or more companies, viewing a specific company's page while a different company was active in your session could display — or let you act on — the wrong company's ESG report (including its CSV/PDF export), linked nonprofits, or team invites. Company pages now always reflect the company named in the page's URL, and switching companies from the header now takes you to the equivalent page under the newly selected company instead of leaving the URL and the data out of sync.
- Company pages now show a clear error message with a retry button instead of a misleadingly empty page when data fails to load.

## [0.29.1.0] - 2026-07-15

### Fixed
- Fixed a flaky test that could report the ESG dashboard as broken when it wasn't. No visible product change — the dashboard itself was never broken. Root cause: the end-to-end test suite's own cleanup logic could delete one test's still-in-progress data while another test was using it, when tests ran in parallel. The suite now tracks exactly which records each test created and only cleans up those, closing a race that had shown up as three different-looking failures over the past few days.

## [0.29.0.0] - 2026-07-14

### Added
- **The "how it works" and screening pages now show real product screenshots with numbered callouts**, matching the homepage treatment — the application queue dashboard and the screener question builder, each pointing at the exact UI that does the work.
- **The animal shelter audience page now has a product screenshot too** — the applications queue, showing a mix of submitted, flagged, and rejected volunteers so shelters can see the screening workflow at a glance.
- **Marketing screenshots now match your system's light or dark mode.** Every screenshot except the homepage's hero image (kept light-only to avoid a double image load) renders the correct variant instantly, with no flash of the wrong theme.

### Fixed
- The homepage's hero screenshot could be invisible on common laptop screen heights — a scroll-reveal animation never triggered for images already in view on page load.
- A marketing screenshot could go permanently blank if one theme's image failed to load, even though the other theme's copy of the same image was fine.
- The "how it works" page's dashboard screenshot stayed in light mode even when the rest of the page switched to dark.

## [0.28.0.0] - 2026-07-13

### Added
- **The homepage now shows the product doing what it claims.** (#139) The three "What it does, day to day" pillars — background checks, portable credentials, funder-ready reports — are real product screenshots with numbered callouts pointing at the exact UI that does the work, replacing the text-only list. Each callout's text is real HTML (readable by screen readers and search engines), and the layout adapts cleanly to phones: markers stay on the image, the legend stacks below.
- **The nonprofit, volunteer, and employer pages' screenshots now carry the same numbered callouts**, so each audience sees what to look at instead of guessing.
- Two new product views are shown publicly for the first time: the volunteer credential wallet (verified badges with issuing org and expiry) and the impact report (applications, approvals, shifts, and credentials tallied automatically).
- **`pnpm screenshots`** — a one-command pipeline that regenerates every marketing screenshot from seeded demo data at a fixed 1280×720 frame, so product screenshots can never silently rot again (the previous manual set had drifted badly enough that 5 of 6 needed recapture). It signs in as the right demo account per shot, waits for real data to render, and refuses to run against anything but a local database.

### Changed
- If a marketing screenshot ever fails to load in production (e.g. a transient image-optimizer error), the page now retries the raw image before giving up — a network blip degrades to a slightly heavier image instead of silently deleting the section.
- Screenshot images now tell the browser their true display size, trimming oversized image downloads on desktop and mobile.

### Fixed
- A screenshot asset going missing or being renamed is now caught by CI (existence + exact-dimension checks) and by e2e tests that verify the images actually load pixels on every marketing page — previously a missing image made its section vanish with no error anywhere.
- Marketing captures no longer show the cookie banner, dev-tools badges, or an unselected org switcher in the app header.

## [0.27.5.0] - 2026-07-13

### Fixed
- **The `/locations` page's row descriptions no longer depend on marketing copy containing well-placed periods.** (#142) Each location's short summary is now an explicit, hand-authored field instead of being derived by splitting the hero paragraph on its first period — a future copy edit containing an abbreviation like "U.S." or "Inc." could previously have shipped a truncated, garbled row description with nothing to catch it. No visible change today; all six locations render the same text as before.

## [0.27.4.0] - 2026-07-13

### Changed
- Internal: corrected a stale location count in `docs/designs/geo-landing-pages.md` (the design doc still said "5 locations" — Fresno shipped 2026-07-07, bringing the live count to 6). No user-facing change.

## [0.27.3.0] - 2026-07-13

### Changed
- **The `/for` and `/locations` pages' clickable row lists (the audience picker and the location listing) now share one underlying component instead of duplicated code.** (#140) No visible change on either page — this is a maintenance follow-up to the #128 design fix, which introduced the same row-link pattern independently on both pages. The new `LinkRowList` component ships with its own unit test suite. Also closes a test-coverage gap: the `/locations` page's navigation previously had no automated coverage at all — e2e smoke coverage now visits the `/locations` index and every one of its 6 location pages, up from a single hardcoded slug.

## [0.27.2.0] - 2026-07-13

### Changed
- **The small uppercase label above headings ("eyebrow" text like "Pricing", "Our story", "Customer stories") now looks the same everywhere on the public site.** (#129) It previously had 3+ competing treatments across public pages — some in a monospace font (reserved for data/tables per the design system), tracking values ranging from 0.15em to 0.25em or Tailwind's `tracking-widest`, and inconsistent colors. Every public page now shares one component and one look, with brand-green used for page-level kickers and a quieter gray for secondary in-page labels — including every page that renders through the shared hero components (homepage, about, pricing, screening, security, search, how-it-works, /for and its sub-pages, privacy, terms, and all six location pages), plus the direct sweep on stories, opportunities, marketplace, apply, the volunteer profile page, and the site footer.

## [0.27.1.0] - 2026-07-13

### Changed
- **The homepage and `/for` page no longer look like generic AI-generated SaaS templates.** (#128) The homepage's "What it does, day to day" section and the `/for` audience picker both used a 3/4-up icon-in-a-colored-circle card grid — a pattern DESIGN.md explicitly bans. The homepage now presents "What it does" and "Three things you won't find in the rest of the category" as matching editorial lists; `/for` now presents its four audiences (nonprofits, volunteers, employers, animal shelters) as a clickable row list matching the existing `/locations` page, with a clear hover state and arrow instead of a card grid.

## [0.27.0.0] - 2026-07-13

### Added
- **Organizations can now edit their name and public apply link.** (#127) The new Organization settings page (`/app/settings`) shows the live apply URL with a copy button and lets owners and admins rename the org or change its URL slug. Renaming the slug is a guarded flow: a confirmation dialog names both the old and new URL before anything changes, and every previously printed QR flyer or shared link keeps working — old slugs redirect to the new address across the apply page, public opportunity listings, impact stories, referral links, and social-share images. Slugs are validated as you type (lowercase, hyphens, 3–60 chars), platform routes like `status` and `refer` are reserved, freed slugs can't be claimed by other organizations (anti-squatting, with self-reclaim allowed), and slug changes are limited to 3 per day. Staff below admin see the profile read-only; volunteers are redirected. Editing is protected against losing work: unsaved changes prompt before any in-app navigation, org switching, or tab close.
- Settings hub "Access & setup" section links to Team, Onboarding, and Background checks from one place.

### Fixed
- **Sidebar navigation goes where it says it goes.** (#127) "ESG Report" now lives at `/esg` instead of a route confusingly named "team"; "Settings" points at the new settings hub instead of the background-check credentials page (now at `/app/settings/background-checks`, retitled to match); old URLs redirect. Exactly one sidebar item highlights at a time — previously "Company" and "ESG Report" lit up together, and near-miss URLs could false-match.
- **Multi-company users see the right company in the sidebar.** Company nav links now follow the company page you're actually viewing instead of always pointing at your default company.
- **Connecting Checkr no longer reports failure on success.** A pre-existing bug sent every successful Checkr OAuth connection to an error banner (the token was saved, the UI said it wasn't); successful connects now land on the success state.
- **In-app feedback from company pages is no longer misfiled under a nonprofit org**, and feedback from the ESG page is labeled "ESG Report" instead of a raw URL fragment in the admin triage view.
- Renaming an org under platform-admin impersonation now edits the impersonated org (not the admin's own) and audit-logs the real admin as the actor.

### Changed
- Org profile changes are audit-logged with before/after values; concurrent edits from two sessions are detected and rejected with a clear retry message instead of silently losing one edit.

## [0.26.4.0] - 2026-07-12

### Fixed
- **The ESG dashboard loads real numbers instead of failing on every visit.** (#126) The employer ESG report query 500'd under the dev server ("invalid input syntax for type boolean") because composed SQL fragments lose their class identity across Turbopack's module graphs and get sent to Postgres as literal text. Both ESG aggregate queries were rewritten as single parameterized statements (with index-friendly `COALESCE` range bounds); a production-build test confirmed deployed builds were never affected — the breakage was development-only. The same fragile pattern in marketplace remote-filter search was fixed before it could bite.
- **Employers see a real error instead of fabricated zeros.** When the report query failed, the page showed $0-everything stat cards and "No volunteer activity recorded yet" — fabricated data on a paid reporting feature — and a failed company lookup showed an "Upgrade to PRO" prompt to already-paying customers. Both failures now show a clear error card with a retry button (spinner while retrying), exports disable while errored, and raw internal error details are never rendered — only human-readable messages for expected error types.
- **Date filters include the full end day.** Picking "To: Jan 31" previously cut the report off at midnight, silently dropping every shift on the chosen end day from the dashboard, CSV, and PDF. Date-only end bounds now cover the entire day; an inverted range (From after To) shows an inline validation message instead of an empty-looking report, and the CSV/PDF endpoints reject inverted ranges instead of returning a legitimate-looking all-zeros file.
- **Company admins without a nonprofit role can reach their company pages.** Users who only administer a company (no nonprofit membership) were bounced to onboarding from every company page; company routes are now exempt from the no-org redirect (per-company membership is still enforced). A related lockout was fixed: being removed from your selected company no longer strands your session pointing at it — it self-heals to your remaining membership instead of redirect-looping.
- The `/for/employers` marketing screenshot now shows the ESG dashboard with real activity data (it previously shipped as an empty zero-state pending this fix).

### Added
- First authenticated end-to-end test suite (`pnpm e2e`): a Playwright harness signs in via a seeded database session and loads the ESG dashboard against the real dev server — the only environment that reproduces this bug class — plus a companion test proving non-members are still turned away. The harness refuses to run against non-local databases.

## [0.26.3.0] - 2026-07-12

### Fixed
- **Marketing pages now show the real product, not broken states.** All six product screenshots on the public site were misleading: `/screening` showed a half-loaded skeleton, `/for/employers` showed a locked "Upgrade to Pro" paywall, `/for/volunteers` showed an empty zero-stats profile, and `/for/nonprofits` referenced an image that didn't exist — so the page silently shipped with no product visual at all. Five of the six screenshots were recaptured from a fully loaded app with realistic demo data (the ESG screenshot ships as a clean zero-state pending an upstream query fix), and demo personas now use reserved example domains so no real person's email can appear next to a screening outcome.
- **Dark mode no longer breaks the savings calculator on `/screening`.** The result card kept a hardcoded white background while its text switched to light tones, making the "$X/year" figure unreadable. The card now follows the theme.
- **Screen-reader users get a proper `<main>` landmark on every public page.** Public layouts now wrap page content in a single `main` element (previously most public pages had none, and a few had their own).
- Fixed a visible grammar error in the Fresno FAQ ("are a export" → "are an export") that was also serialized into search-engine-facing structured data.

### Changed
- **About and Security pages now give visitors a next step.** Both heroes previously ended with a headline and no action; they now carry "Book a setup call" plus a secondary link, matching the homepage.
- Platform stats bar renders its impact numbers in the display typeface (Fraunces), per the design system.
- Removed a stray Playfair Display font load on public opportunity pages — Fraunces is the only display face now, which also drops an unnecessary Google Fonts request.
- Application form no longer repeats "Volunteer Application" twice at the top of the apply page.

## [0.26.2.6] - 2026-06-29

### Security
- **Resolved 20 of 21 open Dependabot alerts (all transitive dependencies).** Every alert traced to a transitive dependency — zero direct deps were affected, and the production blast radius was effectively nil (the highest-severity items, e.g. the hono CORS-wildcard advisory, descend from `@prisma/dev`, a dev-only server that never runs in production; the rest come from test/build tooling like `jsdom`→`vitest`, storybook, and vitepress). Fixed via `pnpm.overrides` (the pattern this repo already uses) pinned conservatively to the patched version within each package's current major, plus a `@sentry/nextjs` bump (`^10.49.0` → `^10.62.0`) to pull `@opentelemetry/core` ≥ 2.8.0. Cleared packages: `hono` (≥4.12.25), `@hono/node-server` (≥1.19.13), `form-data` (≥4.0.6), `postcss` (≥8.5.10), `@babel/core` (≥7.29.6), `vite` (≥7.3.5), `esbuild` (≥0.28.1), `@opentelemetry/core` (≥2.8.0). Lockfile-verified with a scan confirming no vulnerable versions remain. All 1201 tests, the Next.js build, and the Storybook build pass under the new versions.
- **Deferred:** the `uuid` alert (8.3.2, bounds-check in v3/v5/v6 when `buf` is provided) is consciously not fixed — it is not reachable on the only path that pulls it (`next-auth` v4, which uses uuid v4 random), and forcing the 8→11 major bump risks next-auth's CJS/ESM interop. Revisit at the Auth.js v5 migration.

## [0.26.2.5] - 2026-06-29

### Fixed
- **Google Analytics tag now actually detectable by Google's verification tool.** The previous fix (0.26.2.4) loaded the gtag script unconditionally but gated data collection with the `ga-disable-G-8EYQH68KXC` flag set to `true` by default. That flag suppresses *all* measurement hits, so Google's "Test Installation" bot — which looks for a real beacon to `google-analytics.com/g/collect`, not just the script download — still saw nothing fire and reported the tag as undetected (confirmed via headless browser: gtag.js loaded 200, but no `/g/collect` request). Replaced the `ga-disable` approach with **Google Consent Mode v2**: gtag now loads with `analytics_storage: 'denied'` (and ad storage denied) by default, which still sends a privacy-safe cookieless ping that Google's detector recognizes, without setting cookies or collecting analytics. When the user accepts the cookie banner, `gtag('consent', 'update', { analytics_storage: 'granted' })` upgrades to full measurement. This both fixes detection and aligns with Google's recommended EEA consent pattern.

## [0.26.2.4] - 2026-06-29

### Fixed
- **Google Analytics tag now detectable by Google's verification tool.** The `ConsentedAnalytics` component previously rendered nothing until the user granted cookie consent, which meant Google's "Test Installation" bot (which visits the page fresh, with no consent) could never find the tag. The gtag script now loads unconditionally on every page load, with the `ga-disable-*` flag set to `true` by default inside the inline init script. The flag is cleared only after consent is confirmed from localStorage. This makes the tag visible to Google's detection tool while preserving the existing GDPR-compliant behavior: no analytics data is collected or sent until the user explicitly accepts cookies.

## [0.26.2.3] - 2026-06-11

### Fixed
- **Login page attribution renders correctly.** An encoding pass that updated curly quotes in the login and verify-request pages accidentally double-encoded the em-dash in "— Mahatma Gandhi" and box-drawing characters in JSX comments, producing visible mojibake (â characters) in browsers. The correct Unicode codepoints are now restored.
- **Theme toggle no longer causes layout shift on load.** The SSR skeleton placeholder was 32px while the hydrated button is 44px, creating a 12px cumulative layout shift (CLS) on every page load containing the theme toggle. The skeleton now matches the 44px button size.
- **Marketplace empty state links to org discovery.** When no volunteer opportunities are published yet, the marketplace page now shows a "Browse organizations" action instead of a dead-end message.

### Changed
- **Typography system applied globally.** The Geist Sans body font is now applied in the CSS `@layer base` so all pages inherit it correctly instead of falling back to the system-ui stack.
- **Pricing page excluded-feature contrast improved.** Excluded feature rows now use full `text-muted-foreground` rather than a faded 60% opacity, making them easier to read at a glance.
- **Design tokens replace ad-hoc Tailwind colors throughout.** Hardcoded palette classes (`amber-700`, `blue-700`, `green-500`, `warm-50`, `orange-500`, etc.) have been replaced with semantic design tokens (`warning`, `info`, `success`, `muted`, etc.) across the marketplace listing, org browsing, apply flow, admin health page, and company team pages.
- **Touch targets meet 44px minimum.** The theme toggle and mobile hamburger buttons now meet the WCAG 2.5.5 recommended 44×44px touch target size on all screen sizes.
- **Display font (Fraunces) applied to apply-flow headings.** Page and section headings in the volunteer application flow now use the intended display typeface for visual consistency with the rest of the marketing site.
- **Admin feedback drawer animation wired up.** The `slideInLeft` keyframe animation referenced by the admin feedback drawer is now defined in `globals.css`, so the panel animates in on open instead of appearing instantly.
- **Curly quotes on login blockquote.** The Mahatma Gandhi quote on the login page now uses typographic curly quotes ("…") for polished rendering.

## [0.26.2.2] - 2026-06-08

### Fixed
- **Admin and maintenance scripts now connect to the database correctly.** Running `pnpm admin:grant`, `pnpm seed:platform-admins`, or other `scripts/` utilities against a real database (local or production) no longer throws `PrismaClientInitializationError`. Root cause: Prisma 7.x requires a `PrismaPg` adapter — bare `new PrismaClient()` fails without one. A shared `scripts/prisma-client.ts` helper now constructs the client correctly with the `pg` pool adapter, and all four affected scripts import from it.

### Changed
- Added `pnpm test:scripts` command and `vitest.scripts.config.ts` to run unit tests for files under `scripts/` (excluded from the main Vitest suite by design). Covers `scripts/prisma-client.ts` guard and adapter wiring.

## [0.26.2.1] - 2026-06-08

### Fixed
- **Vercel build advisory lock race condition.** Production deployments were failing with Prisma `P1002` (postgres advisory lock timeout) because `prisma migrate deploy` ran on every build — including preview builds that run concurrently with production. The fix wires `scripts/vercel-build.sh` (created in v0.26.1.0 for this exact purpose but never activated) as the Vercel `buildCommand`. Migrate now runs only on `VERCEL_ENV=production`; preview builds skip it. Updated `package.json` build script to match.

## [0.26.2.0] - 2026-06-08

### Added
- **Admin signup notifications.** Platform admins now receive an email whenever a new user signs up, a new nonprofit organization registers, or a new corporate partner account is created. Emails include the name, ID, and a deep-link to the relevant admin page. Set `PLATFORM_ADMIN_ALERT_EMAIL` in Vercel to activate.
- **Shared admin recipient resolver** (`admin-recipients.ts`). A single `getAdminEmails()` helper, used by all alert functions and feedback notifications, resolves recipients from `PLATFORM_ADMIN_ALERT_EMAIL` (env override) or the `isPlatformAdmin` DB flag with `PLATFORM_ADMIN_IDS` fallback. Results are cached for 5 minutes.

### Changed
- Feedback notifications now use the shared `getAdminEmails()` helper instead of a duplicate resolver. `PLATFORM_ADMIN_ALERT_EMAIL` now controls both feedback and signup alert recipients (replaces `FEEDBACK_NOTIFY_EMAIL`, which still works if set).

### Fixed
- Email subject lines in all admin alert emails now strip `\r\n` characters to prevent SMTP header injection.

## [0.26.1.1] - 2026-06-03

### Added
- **Tag-aware full-text search.** Opportunity tags are now included in the PostgreSQL `searchVector` column. Searching for "animals" or "environment" returns opportunities tagged with those cause areas, not just opportunities that mention the word in the title or description.
- **`orgMarketplaceService`** extracted from the tRPC router. Marketplace settings (visibility, description, location, cause-area tags) are now updated through a dedicated service layer instead of raw Prisma calls in the router.
- **Test coverage** for the unsubscribe endpoint (GET/POST paths), `orgMarketplaceService`, and `suspendedAt: null` guards across all marketplace queries.

### Changed
- Unsubscribe endpoint (`GET /api/unsubscribe/digest`) now shows a confirmation form instead of immediately mutating. `POST` performs the unsubscribe. This prevents email link prefetchers (Apple Mail, Gmail) from silently unsubscribing users who never clicked.
- `getMyInterests` now filters out opportunities from suspended organizations (same guard applied to all other marketplace queries in v0.26.0.0).
- Map page (`listForMap`) now excludes opportunities from suspended organizations.
- Interest toggle atomically wraps both the interest create and the digest preference upsert in a transaction. A P2002 error on the create no longer silently suppresses the preference upsert.
- GIN index creation for `searchVector` split into a separate migration that can be run with `CREATE INDEX CONCURRENTLY` to avoid locking the `VolunteerOpportunity` table during deploys.
- `searchVector` trigger now fires on all column updates (not just `title` and `description`), so publishing a DRAFT opportunity makes it immediately discoverable in full-text search.

### Fixed
- Newly published opportunities were invisible in marketplace search until a title or description edit. Fixed by broadening the trigger column list.
- A P2002 error during concurrent interest toggling could roll back both DB writes but still return `{ interested: true }` — leaving the user's digest preference un-enrolled silently.

## [0.26.1.0] - 2026-06-03

### Fixed
- **Vercel deployment no longer fails on TypeScript type errors.** The `source` prop on the apply form client was typed as `string` but tRPC expected `'DIRECT' | 'MARKETPLACE'`. Both the client component and the page now use the narrowed type.
- **Session non-null assertion in marketplace router.** The `protectedProcedure` middleware guarantees `ctx.session` is non-null; added `!` assertion to satisfy TypeScript's post-compilation type check (which Turbopack skips but `next build` does not).
- **Prisma advisory lock race condition on concurrent Vercel deployments.** `prisma migrate deploy` now runs only on production builds (`VERCEL_ENV=production`). Preview builds skip migration to prevent competing for the same Postgres advisory lock when both deployments target the same Neon database.
- **`DATABASE_URL_UNPOOLED` now takes precedence over legacy `DIRECT_DATABASE_URL`** in `prisma.config.ts`. Previously the legacy env var silently shadowed the new canonical name set by the Neon Vercel integration.

### Changed
- Build script extracted to `scripts/vercel-build.sh` and wired into `package.json`'s `build` command. Preview builds now log explicitly that migration is skipped.

## [0.26.0.0] - 2026-06-03

### Added
- **Weekly opportunity digest emails.** Volunteers who have hearted at least one marketplace opportunity now receive a branded email every Monday with up to 5 fresh opportunities tailored to their interests — excluding ones they've already applied to or hearted.
- **One-click unsubscribe for digest emails.** Each digest email includes an unsubscribe link secured with an HMAC-SHA256 token. Clicking it immediately sets digest frequency to OFF — no login required. Token validation uses timing-safe comparison to prevent attacks.
- **Application source tracking.** Applications now record where they originated (`DIRECT`, `MARKETPLACE`). Clicking Apply from the public marketplace automatically tags the application as `MARKETPLACE`, making attribution accurate in the admin dashboard.
- **New DB indexes** on `UserMarketplacePreference(digestFrequency, lastDigestSentAt)` and `VolunteerOpportunity(status, createdAt)` for efficient digest and marketplace queries.

### Changed
- `toggleInterest` moved to a dedicated `marketplaceService` (extracted from the tRPC router). Behavior is unchanged; the router is now a thin wrapper.
- Marketplace tRPC procedures and services now use typed Prisma enums (`OpportunityStatus.PUBLISHED`, `DigestFrequency.WEEKLY`) instead of raw string literals.
- Source input on the public apply form is now restricted to `DIRECT` and `MARKETPLACE` — other enum values can no longer be set via URL manipulation.

### Fixed
- Apply-from-marketplace links now correctly pass `?source=MARKETPLACE` (was `?source=marketplace` lowercase, which caused Zod validation to silently reject the application).
- Digest cron now processes all eligible users per run instead of stopping after the first 100 — resolves a pagination bug that would have caused most users to never receive a second email.
- Unsubscribe endpoint now returns a human-readable HTML confirmation page instead of raw JSON when opened in a browser from an email client.
- Unsubscribe URL now applies `encodeURIComponent` to userId and token parameters.

## [0.25.0.0] - 2026-06-03

### Added
- **Public volunteer marketplace at `/opportunities`.** Anyone can now browse and search published opportunities across all marketplace-visible organizations — no login required. Full-text search with 300ms debounce, remote/in-person filter, cursor-based "Load more" pagination, and a "This Weekend" strip for opportunities starting within 3 days.
- **Organization discovery page at `/organizations`.** Lists nonprofits participating in the marketplace with verified-only filter, location, cause-area tags, and opportunity/member counts. Each org card links to its public opportunity listing.
- **"I'm interested" heart toggle.** Authenticated volunteers can express interest in any marketplace opportunity. The heart button appears only for logged-in users and persists interest in a new `OpportunityInterest` table (unique per user/opportunity, cascades on delete).
- **Marketplace settings on team settings page.** Org staff can enable their org on the marketplace, set a description, location, and cause-area tags — all from `/app/settings/team`.
- **Org activation banner on the staff dashboard.** A dismissible banner nudges orgs that haven't enabled the marketplace to set up their listing.
- **`ApplicationSource` enum on `VolunteerApplication`.** New applications now track where they originated: `DIRECT`, `MARKETPLACE`, `REFERRAL`, or `WIDGET`. Marketplace apply links pass `?source=marketplace`.
- **Analytics events for marketplace interactions.** Page views, search queries, opportunity clicks, interest toggles, and org clicks are all tracked via the consent-aware `trackEvent()` utility.
- **Schema additions:** `Organization.marketplaceVisible`, `description`, `location`, `causeAreaTags`, `verified`; `VolunteerOpportunity.searchVector` (tsvector GIN-indexed for full-text search); `OpportunityInterest` model; `UserMarketplacePreference` model.
- **`/opportunities` and `/organizations` added to sitemap, footer, and OG image config.**

### Changed
- Marketplace tRPC procedures (`searchOpportunities`, `getThisWeekend`, `getOrganizations`) are rate-limited at 120 req/min per IP. Interest procedures (`getMyInterests`, `toggleInterest`) are rate-limited at 60 req/min per user.
- `toggleInterest` validates that the target opportunity is PUBLISHED and marketplace-visible before recording interest, and handles concurrent toggle races (P2002/P2025) idempotently.
- `getMyInterests` filters to only return interest records for currently PUBLISHED, marketplace-visible opportunities.

## [0.24.0.0] - 2026-05-19

### Added
- **Interactive volunteer map at `/map`.** Volunteers can now browse all geocoded opportunities on a Leaflet map. The page shows a filter toolbar (by tag), a "Use my location" button that sorts the sidebar list by distance, and popup cards linking to each org's opportunities page. The map re-centers imperatively via `useMap()` when the user grants location access.
- **Geocoding pipeline for opportunities.** When an opportunity is created or updated with a location, the address is geocoded via OpenCage in the background (fire-and-forget). Results (`lat`, `lng`, `geocodeStatus`) are stored on `VolunteerOpportunity`. Status can be `PENDING`, `SUCCESS`, `FAILED`, or `SKIPPED` (no key or blank address).
- **Mini location map on public opportunity cards.** If an opportunity has a geocoded location (`geocodeStatus: SUCCESS`), a compact Leaflet mini-map is rendered on its card in the `/opportunities/[orgSlug]` listing — no marker click required, just a visual pin on the address.
- **Geocode backfill script** (`scripts/geocode-backfill.ts`). Processes all published opportunities with `geocodeStatus: PENDING` in configurable batches with a per-request delay to respect API rate limits.
- **`/map` added to public nav, footer, and sitemap.** Change-frequency `daily`, priority `0.8`.

### Changed
- `createOpportunity` and `updateOpportunity` in the tRPC router now route through `opportunityService` (new service layer) instead of calling `opportunityRepo` directly, so geocoding fires automatically without router changes.

## [0.23.2.1] - 2026-04-21

### Fixed
- **Platform admin: audit log now shows both actor and subject rows.** The user detail page previously only showed rows where the user was the actor. It now uses a bidirectional `subjectId` filter returning rows where the user acted or was acted upon (e.g., had their admin status changed). New `@@index([actorId])` and `@@index([entityId])` indexes added to `AuditLog` for query performance.
- **Platform admin: impersonation session expiry no longer loops.** The countdown banner previously called `window.location.reload()` on expiry, which could loop if the cookie hadn't cleared yet. It now uses a one-shot `useRef` guard to navigate to `/app/admin/platform/users` exactly once.
- **Platform admin: impersonation context errors are handled gracefully.** Errors in `resolveImpersonation()` (called from both the tRPC context builder and server component helpers) are caught, reported to Sentry, and fail open — the request continues as if the user is not impersonating rather than returning a 500.
- **Platform admin: sensitive key detection in audit metadata now alerts via Sentry.** The `console.warn` call in `auditQueryService` is replaced with `Sentry.captureMessage` so sensitive-key detections surface in the monitoring dashboard rather than disappearing into server logs.
- **Platform admin: admins cannot revoke their own platform admin status.** `setPlatformAdmin` now throws `BAD_REQUEST` when the actor and target are the same user and `value` is `false`. The UI button is disabled with a tooltip in the same scenario.

## [0.23.2.0] - 2026-04-21

### Added
- **Volunteers can now withdraw their applications.** A "Withdraw application" button appears on `/app/my-applications/[id]` for applications in SUBMITTED or REVIEW status. Clicking it opens a confirmation dialog; on confirm, the application moves to WITHDRAWN status, the volunteer receives a confirmation email, and org admins receive an in-app notification.
- **WITHDRAWN application status.** New `WITHDRAWN` enum value added to `ApplicationStatus`. DB migration adds the value and recreates the dedup partial unique index to exclude both REJECTED and WITHDRAWN from the active-application constraint, so volunteers can re-apply after withdrawing.
- **Public customer stories index at `/stories`.** Lists all orgs that have consented to a case study with their logo, name, and application count. Includes JSON-LD breadcrumb and a CTA to be featured.
- **Withdrawal service and tRPC procedure.** `volunteerApplicationService.withdrawVolunteerApplication()` owns the withdrawal business logic (status guard, audit log, fire-and-forget email + in-app notification). Exposed via `screener.withdrawApplication` protected procedure.
- **17 new tests.** Service unit tests for all withdrawal paths (NOT_FOUND, FORBIDDEN, SUBMITTED success, REVIEW success, audit log); component tests for the withdrawal dialog (button visibility per status, dialog open/cancel/confirm/error/loading states); one new impersonation banner test for the error path.

### Fixed
- **Platform admin: impersonate error parsing now reads the response body.** The impersonation endpoint returns JSON (Zod issues) or plain text; the user-facing UI now surfaces the actual message instead of silently swallowing the failure.
- **Platform admin: impersonation banner shows an inline error instead of silently failing.** When "End session" fails (non-2xx), an error message appears below the banner and the button re-enables so admins can retry.
- **Platform admin: audit log page shows an error state.** Previously rendered an empty list on query failure; now shows a destructive card with the error message.
- **Platform admin: org detail page differentiates 404 from load errors.** `isError` shows "Failed to load organization. Please try again." in destructive styling; `!data` (not found) shows "Organization not found." in muted styling.

## [0.23.1.3] - 2026-04-20

### Changed
- **For Nonprofits page refreshed to the V2 editorial voice.** The `/for/nonprofits` page now matches the homepage rhythm: asymmetric 7/5 hero with an "Audit-ready by default" side note, mono-eyebrow pain band that names "The quiet crisis in volunteer management", divided feature list with bumped headings, outcomes trimmed to three pillars (Hours saved, Fewer no-shows, Grant-ready reports), 5/7 testimonial grid with italic emphasis on "actually training volunteers", and a refreshed CTA banner that asks "Ready to build your volunteer team?" with a secondary "See pricing" link.
- **Applications queue replaces the dashboard screenshot on /for/nonprofits.** The screenshot caption now reads "Your application queue — always current, always exportable." The image asset (`/marketing/applications-queue.png`) is a pre-merge follow-up; `ScreenshotSection` already hides the section via its `onError` fallback until the asset lands, so no visual breakage in the interim.

### Added
- **Smoke test coverage for /for/nonprofits.** `e2e/for-nonprofits.spec.ts` locks in the hero heading (with italic "from a spreadsheet." emphasis), both hero CTAs, the "Audit-ready by default" side-note label, and the bottom CTA's `/pricing` link.

## [0.23.1.2] - 2026-04-19

### Changed
- **Design tokens realigned to DESIGN.md hex spec** — every OKLCH color variable in `src/app/globals.css` is now a faithful conversion of the hex values canonicalized in `DESIGN.md`, with inline hex comments on each line so future drift is catchable in diff review. Most visible shifts: `--accent` is now the intended burnished gold `#C4A882` (previously ~2.5× over-saturated, rendering closer to mustard), `--success` now the darker forest `#2D7A4F` (previously too light), `--primary-hover` now matches the lighter hover green the spec calls for. Dark-mode tokens follow the DESIGN.md dark table (`#111110` bg, `#3D8B5F` primary, etc.). No component files touched; changes propagate via `var(--…)`.
- **Semantic `-foreground` tokens stay dark on muted backgrounds** — `--success-foreground`, `--warning-foreground`, and `--info-foreground` intentionally remain dark-in-light-mode / light-in-dark-mode so that the codebase's primary usage (`bg-{color}-muted text-{color}-foreground` in `src/components/ui/badge.tsx` and `bg-{color}/XX text-{color}-foreground` in inline status indicators) renders with adequate contrast. Added a comment block at the light-mode status tokens explaining this pairing rule.

## [0.23.1.1] - 2026-04-19

### Changed
- **V2 home editorial consolidation** — homepage rewritten to the post-review 7-section scope: hero (7/5 with content-bearing "What makes it work" side note), dashboard screenshot, platform stats bar, "What it does" 3-pillar grid (Background checks, Portable credentials, Funder-ready reports), "How we're different" 5/7 diff band, dark-primary CTA banner. Cut: editorial testimonial section and Volunteer Record / Dana Lindstrom mock card (deferred; testimonial returns once consented copy lands in DB).
- **Hero side label is content-bearing** — "What makes it work" replaces the prior "Built for X" pattern (DESIGN.md anti-pattern).
- **Pillar grid breakpoint** — `grid-cols-1 md:grid-cols-3` so tablets get the 3-up grid instead of stacking until `lg`.
- **External booking CTAs open in a new tab** — both "Book a setup call" buttons now carry `target="_blank" rel="noopener noreferrer"` since `FOUNDER_BOOKING_URL` points at Google Calendar.
- **Pillar/differentiator titles use `<h3>`** for proper a11y heading hierarchy under the section `<h2>`.

### Added
- **`PublicHero` regression test** — `src/components/public-hero.test.tsx` locks in the `isStructuredSide()` branching: undefined `side` → single-column, `{ label, note }` → mono label + accent-bordered note, arbitrary ReactNode → 7/5 right column with no border treatment.

## [0.23.1.0] - 2026-04-19

### Changed
- **V2 asymmetric 7/5 hero layout** — `PublicHero` now accepts an optional `side` prop (ReactNode or `{ label, note }`). When provided, the hero renders a 7/5 grid with left-aligned copy on the left and a context note on the right bordered in accent with a mono uppercase label; collapses to single column under `md:`. Default single-column variant is now left-aligned (no more centered hero text) to align with DESIGN.md.
- **`CTABanner` adopts the same 7/5 rhythm** — heading and description on the left (max-widths 560/520), actions bottom-right, with the accent radial-gradient overlay preserved on the dark-primary background. Collapses to single column on mobile.
- **`TestimonialSection` offsets content into the right 7 columns** of a 5/7 grid so the whitespace sits left, matching DESIGN.md's "no centered-everything" rule.
- **`FaqSection` heading left-aligned** — removed `text-center` from the section heading.

## [0.23.0.0] - 2026-04-19

### Added
- **Impersonation alerting (Tier 3)** — platform admins who start an impersonation session now trigger an email notification to `PLATFORM_ADMIN_ALERT_EMAIL`, creating an auditable out-of-band signal in addition to the `IMPERSONATION_STARTED` audit row. Centralized helper `src/server/lib/admin-alerts.ts` handles delivery; failures log and continue (alerting must never block admin workflows).
- **Org suspend / unsuspend (Tier 3)** — new `Organization.suspendedAt`, `suspendedReason`, and `suspendedById` columns, paired with suspend/unsuspend modals on `/app/admin/platform/orgs/[id]`. `orgProcedure` in `src/server/trpc/init.ts` now blocks suspended-org tRPC calls with a primary-key lookup, while still allowing platform admins through for unsuspend + triage. New `ORG_SUSPENDED` and `ORG_UNSUSPENDED` audit actions.
- **Per-org feature flags (Tier 3)** — `FEATURE_FLAG_REGISTRY` (`src/server/domain/feature-flags.ts`) defines the typed catalog; `featureFlagService.setFeatureFlag` updates `Organization.featureFlags` transactionally with an `FEATURE_FLAG_SET` audit row and required reason. `isFeatureEnabled(orgId, key)` reads per-org overrides with registry defaults. New Flags tab on the org detail page with toggle Switches + reason modal.
- **Billing delinquency view (Tier 3)** — new `/app/admin/platform/billing` page groups recent Stripe `invoice.payment_failed` webhook events by customer, showing org name, last-failure date, amount due, and a direct link to the Stripe customer. Backed by `platformBillingRepo.ts` + `platformBillingService.ts`.

### Changed
- **`orgProcedure` hardened** — switches from `findFirst({ where: { id } })` to `findUnique({ where: { id } })` for PK-scoped org lookups, and checks `suspendedAt` before returning the org context. Platform admins bypass the suspension block.
- **Audit action catalog** extends with `ORG_SUSPENDED`, `ORG_UNSUSPENDED`, and `FEATURE_FLAG_SET`.

## [0.22.0.1] - 2026-04-19

### Changed
- **Cleaned up biome warnings in test files** — replaced forbidden non-null assertions (`!`) on `res.headers.get('location')` with `?? ''` fallbacks in the case-study consent route tests, replaced `as any` casts with proper type assertions (`Awaited<ReturnType<...>>` for Prisma mocks, `ApplicationStatus` for screener-queries tests), removed unused `container` destructuring in platform-stats-bar tests, swapped `mock.calls[0]!` for `?? []` fallbacks in backgroundCheckService tests, and removed an unused `mockCreate` hoist in memberService audit tests. Zero biome warnings remain across `src docs prisma/schema.prisma`.

## [0.22.0.0] - 2026-04-17

### Added
- **Platform Admin Catalog Editor (Tier 2)** — new `/app/admin/platform/catalog` surface with tabs for Skill Families, Skills, and Default Screener Questions. CRUD on the reference-data catalog without shipping code, with audit rows for every mutation (`SKILL_FAMILY_CREATED/UPDATED/DEACTIVATED/REACTIVATED`, `SKILL_CREATED/UPDATED/DEACTIVATED/REACTIVATED`, `DEFAULT_QUESTION_CREATED/UPDATED/DEACTIVATED/REACTIVATED`).
- **Template screener questions** — `ScreenerQuestion.isTemplate` flag marks platform-org rows that serve as defaults for new-org onboarding. Admins edit templates in the catalog UI; new orgs created after an edit get the updated wording.
- **Catalog soft-delete** — `isActive` + `order` on `SkillFamily` and `Skill`; deactivating an entry removes it from active catalog views without losing audit history.
- **`platformCatalog` tRPC router** guarded by `platformAdminProcedure`: `getCatalog`, `createSkillFamily`, `updateSkillFamily`, `createSkill`, `updateSkill`, `getDefaultQuestions`, `createDefaultQuestion`, `updateDefaultQuestion`.
- **Name + slug uniqueness pre-checks** on skill families and skills with friendly `CONFLICT` error messages.

### Changed
- **`ensureReferenceData()` is now create-only** — boot-time seeding no longer overwrites admin DB edits, even across `CATALOG_VERSION` bumps. The TS constant (`SKILL_CATALOG`) becomes a bootstrap source only.
- **`seedDefaultQuestions()` reads templates from the DB** (`isTemplate=true, isActive=true`) instead of the TS constant, so admin edits propagate to new orgs immediately. Also guards against seeding onto the platform org itself (prevents `(orgId,key)` self-collision).
- **Boot guard seeds platform template questions** on first run from the TS constant, then never overwrites them.
- **Regular screener routes filter out template rows** — `listQuestions`, `getQuestion`, `getMaxOrder`, `updateQuestion`, `deleteQuestion`, `findAdjacentQuestion`, `swapOrders` in `screenerQuestionsRepo.ts` scope to `isTemplate: false` so platform-org admins cannot edit templates via non-catalog routes (bypassing audit).
- **Default-question backfill script** excludes the platform org to avoid collisions with template rows.

### Fixed
- **Inactive templates no longer leak into new orgs** — `seedDefaultQuestions()` filters `isActive: true` on the source query; deactivating a template in the catalog UI now honors the promise "inactive templates are not copied into new orgs."
- **Empty-template warning** — `seedDefaultQuestions()` emits a structured `console.warn` if no active templates exist (fresh install or all deactivated), instead of silently creating an org with zero screener questions.

## [0.21.0.0] - 2026-04-17

### Added
- **Platform Admin Console (Tier 1)** — new `/app/admin/platform` surface for platform admins with three tabs: Organizations, Users, and Audit log. Users and orgs support search and detail views; user detail shows memberships, sessions, submitted applications, and per-user audit history.
- **Platform admin actions** — grant/revoke the `isPlatformAdmin` flag on any user (with mandatory reason) and revoke all active sessions for a user. Every action writes an audit row with `selfAction` tracking.
- **Support impersonation flow** — platform admins can impersonate any non-admin user for up to 30 minutes. Impersonation emits `IMPERSONATION_START` / `IMPERSONATION_END` audit rows, binds a signed cookie to the admin, and shows a sticky `ImpersonationBanner` with a live countdown and End-session control.
- **`platformAdminProcedure`** — tRPC middleware that enforces platform-admin access, using `realUserId` so admins retain console access while impersonating another user.
- **REST `/api/platform-admin/impersonation/{start,end}`** — session-authenticated endpoints with platform-admin re-checks, Zod input validation, httpOnly cookie, and structured error mapping. Unexpected errors return 500 with a generic message (no internal detail leak).
- **Audit query service** — filterable log (actor/entity/action/org/date range/impersonation-only) with sensitive-key redaction before rows leave the server.

### Changed
- **tRPC context** resolves impersonation on every request: `realUserId` always points at the admin, `session.user.id` swaps to the impersonation target, and `platformAdminProcedure` checks `realUserId` so admin procedures still succeed.
- `getUser` (platform user service) now loads submitted application summary in parallel with user detail, surfaced on the user detail page's Applications tab.

### Fixed
- **SEC-1:** `endImpersonation` now rejects callers who are not the admin who started the session, preventing one platform admin from terminating another's active impersonation by passing a known session id.
- **SEC-2:** `/api/platform-admin/impersonation/end` clears the cookie even when the service throws, so a failed end request cannot silently leave the admin impersonating after the UI redirects them away.

## [0.20.0.1] - 2026-04-13

### Fixed
- **Sentry noise reduction** — added `ignoreErrors` and `denyUrls` filters to the client-side Sentry config to suppress false-positive alerts from browser extensions (password managers, ad blockers), ResizeObserver warnings, and network failures on visitor devices. Filters applied to the correct Next.js instrumentation file (`src/instrumentation-client.ts`).

## [0.20.0.0] - 2026-04-13

### Added
- **Animal shelter vertical page** at `/for/animal-shelters` — vertical-specific landing page with pain point acknowledgment, screening flow diagram, shelter-tailored FAQ, and custom lead form success state.
- **`/for` index page** with card grid linking to all audience pages (volunteers, nonprofits, employers, animal shelters).
- **UTM campaign attribution** — lead capture forms now read `utm_source`, `utm_campaign`, and `utm_content` from the URL and store them in the database. First-touch attribution preserves original source on resubmission.
- **Vertical slug registry** — `VERTICAL_SLUGS` array and `getValidLeadSlugs()` for Zod validation; `getLeadSourceLabel()` for human-readable display across admin and notifications.
- **Admin lead filter** — segmented control (All / Geo / Animal Shelters) replaces the location dropdown, with geo sub-filter for specific locations.
- **Screening flow diagram** — new `ScreeningFlowDiagram` component showing 4-step volunteer screening process (horizontal on desktop, vertical on mobile).
- **Cold email template** for shelter outreach in `docs/cold-email-template.md` with UTM link format and personalization placeholders.

### Changed
- **URL hierarchy** — `/for-volunteers`, `/for-nonprofits`, `/for-employers` moved to `/for/volunteers`, `/for/nonprofits`, `/for/employers` with permanent 301 redirects from old URLs.
- **Geo page CTAs** now use founding-organization positioning ("Be the first nonprofit in {location} on VolunteerReady").
- `ComparisonTable` and `FaqSection` accept optional `heading` prop for vertical-specific customization.
- `LeadCaptureForm` accepts `successContent` render prop for custom post-submission UI.
- Vertical lead notifications include follow-up guidance for higher-intent outreach.

## [0.19.1.1] - 2026-04-12

### Fixed
- "Book a Call" button on geo landing pages is now readable — added `bg-transparent` to override the outline variant's light background, matching the homepage CTA pattern.

## [0.19.1.0] - 2026-04-11

### Added
- **Atomic Review & Issue action** — CONSIDER background check rows now have a "Review & Issue" button that issues a VERIFIED credential and resolves FCRA in a single database transaction, eliminating the partial-success trap where one could succeed without the other.
- **Status transition on review** — Resolving a CONSIDER check now transitions it to COMPLETE, so the row no longer shows "Needs Review" after action is taken.
- **Tenure badge support** — Credentials issued via the Review & Issue flow now trigger tenure badge evaluation, matching the standard credential issuance path.

### Fixed
- Review & Issue button no longer appears on rows where adverse action was already sent (ADVERSE_ACTION_SENT or RESOLVED FCRA status).
- Expiration date picker now uses end-of-day local time instead of UTC midnight, preventing off-by-one date display in US timezones.
- Server-side validation rejects past expiration dates on credential issuance.

## [0.19.0.0] - 2026-04-11

### Added
- **Geo-targeted landing pages** — 5 location-specific pages for Stockton, Modesto, San Joaquin County, Stanislaus County, and Sacramento, each with unique content, pain points, comparison tables, FAQs, and local nonprofit data.
- **Location index page** — `/locations` directory page listing all available location pages with descriptions.
- **Lead capture system** — Public form with org name, email, volunteer count, current process, and pain points. Honeypot spam protection, rate limiting (5/hr/IP), and consent-aware analytics tracking.
- **Founder lead notifications** — Fire-and-forget email notification to founder on each new lead submission with full context (HTML-escaped for security).
- **Lead admin dashboard** — Platform admin page at `/app/admin/leads` with location filtering and lead triage.
- **Location OG images** — Dynamic Open Graph images for each location page via the existing OG image API.
- **Sitemap integration** — All location pages included in the dynamic sitemap.
- **Analytics utility** — Consent-aware `trackEvent()` function that respects cookie consent preferences before firing gtag events.
- **LeadCapture database model** — New table with upsert-on-duplicate (email + location), soft delete, and indexed queries.

## [0.18.0.0] - 2026-04-04

### Added
- **Design system implementation** — Porto warm palette (forest green, warm cream, gold accent) applied across all pages. Dark mode with warm hue-80 neutrals instead of cool blue-gray. Three-state theme toggle (light/dark/system) in both public header and app shell.
- **Storybook** — Component library with stories for Button, Badge, Card, Skeleton, EmptyState, and ThemeToggle. Configured with dark mode toggle and responsive viewports.
- **Centralized public page registry** — All public page metadata (nav links, footer sections, sitemap entries, OG image config) consolidated into `src/lib/public-pages.ts`.
- **Theme toggle test suite** — Unit tests for three-state cycling, SSR skeleton rendering, and keyboard accessibility.

### Changed
- **Dashboard redesign (staff)** — Replaced greeting banner and stat cards with compact KPI rail and 8/4 grid layout (primary workspace + sidebar context).
- **Dashboard redesign (volunteer)** — Replaced card-wrapped impact stats with inline KPI rail and region-based layout.
- **Typography dual personality** — Public/editorial pages use Fraunces (serif) for headlines; app/operational pages use Geist (sans) throughout. Font-display cleaned from ~10 app pages.
- **Homepage simplified** — Removed 3-card audience grid. Streamlined to hero + pillars + screenshot + CTA.
- **Error pages restyled** — not-found and error pages now use warm cream background with forest green Fraunces headline. global-error uses inline brand styles (CSS may not load).
- **Motion capped** — FadeInOnScroll limited to 1-2 intentional moments per page instead of per-item stagger.
- **246 hardcoded colors replaced** with semantic design tokens across 67+ files.
- **Email templates rebranded** — Warm cream body, Georgia serif header, consistent link and button colors. Fixed double-wrapping bug where callers pre-wrapped HTML before `buildEmailHtml()`.
- **Sidebar active state** — Border-left indicator replaces dark mode shadow glow.
- **Skeleton shimmer** — Custom warm-shimmer keyframes (cream tones in light, warm neutrals in dark).
- **OG image resilience** — Font loading wrapped in try/catch with system serif fallback.

### Fixed
- **Dark mode bg-white bugs** — ScreenshotSection, iOS install prompt, and onboarding checklist now use `bg-card` token.
- **CTA outline button readability** — Text now visible on dark backgrounds.
- **ScreenshotSection LCP** — Added optional `priority` prop for eager loading when screenshot is the hero image.
- **Search page discoverability** — `/search` added to header nav, footer, sitemap, and OG image API.

## [0.17.15] - 2026-03-31

### Changed
- **Centralized public page registry** — All public page metadata (nav links, footer sections, sitemap entries, OG image config) now lives in a single `src/lib/public-pages.ts` registry. Header, footer, sitemap, and OG image route all consume from one source of truth, eliminating drift when adding new pages.
- **Search page now discoverable** — `/search` appears in the header nav, the footer Platform section, the sitemap, and the OG image API. Previously it existed but was unreachable from navigation.

### Fixed
- **Feedback page SEO** — Added OG image metadata, JSON-LD breadcrumbs, and proper `noindex` for invalid/expired feedback links (using `generateMetadata()` instead of invalid `<head>` in page body).
- **OG image for `/search`** — `/api/og/page/search` no longer returns 404.

## [0.17.14] - 2026-03-31

### Added
- **Public search page** (`/search`) — Site-wide search powered by Google Custom Search Engine, with SEO metadata, JSON-LD breadcrumbs, and the standard public page layout.

## [0.17.13] - 2026-03-24

### Added
- **In-app feedback system** — Floating feedback widget (Dialog on desktop, Drawer on mobile) with 5-mood selector, message textarea, rate limiting (5/hour), and mood-aware success confirmation. Captures page context and org scope automatically.
- **Feedback admin triage page** (`/app/admin/feedback`) — Platform admin inbox with status/mood filters, collapsible insights panel (mood breakdown bar, top friction pages), responsive list/detail split layout (desktop side-by-side, tablet overlay, mobile full-screen), status dropdown auto-save, reply with email notification to user.
- **Feedback admin dashboard notice** — "N new feedback items" banner on staff dashboard for platform admins, linking to triage page.
- **My Feedback page** (`/app/my-feedback`) — Volunteer-facing feedback history with human-friendly status labels (Received, Being reviewed, We took action, Noted), expandable items showing admin replies.
- **Cookie banner + feedback pill coordination** — CSS custom property (`--cookie-banner-height`) on `:root` for smooth pill repositioning when consent banner is visible.
- **Platform admin flag in session** — `isPlatformAdmin` exposed in NextAuth session (DB column + `PLATFORM_ADMIN_IDS` env var fallback) for client-side admin UI gating.
- **Drawer UI component** (shadcn/vaul) — Mobile bottom-sheet component for feedback widget and future mobile-first interactions.

## [0.17.12] - 2026-03-23

### Added
- **Google Analytics (gtag.js) with consent gating** — Loads Google Analytics measurement tag (`G-8EYQH68KXC`) only when the user grants analytics cookie consent. Sets the `ga-disable-*` window flag to properly disable tracking in-memory when consent is revoked, preventing continued tracking after component unmount.

## [0.17.11] - 2026-03-22

### Added
- **Nonprofit discovery outreach conversation flow** — Complete conversation scripts for cold email (3-touch sequence), LinkedIn warm outreach, and volunteering-based relationship building. Includes 30-minute discovery interview script with 5 core questions and follow-up probes, conversation logging template, pattern recognition framework, and nonprofit sourcing guide.

## [0.17.10] - 2026-03-22

### Changed
- **Phase 11 plan placed ON HOLD** — All 12 Phase 11 PRs deferred pending first active org/user validation
- **Grant integration permanently removed** — Removed from Phase 11 plan and TODOS.md with tombstone explaining domain expertise rationale (grant APIs vary wildly by state/funder, integration outside CA/federal is prohibitively difficult)
- **TODOS.md cleanup** — Grant/Funding Tracker section replaced with permanent removal notice

## [0.17.9] - 2026-03-22

### Added
- **Shared `<FaqSection>` component** — Standardized FAQ accordion with `<details>/<summary>`, Fraunces heading, deep-link IDs, chevron animation, and automatic JSON-LD `FAQPage` structured data. Used on 5 pages.
- **Shared `<PlatformStatsBar>` component** — Async server component showing live platform stats (orgs, credentials, shifts, volunteers) with hide-on-zero filter. Extracted from homepage, now reused on for-nonprofits and for-employers.
- **Shared `<ScreenshotSection>` component** — Product screenshot with fade-in animation, configurable section/container backgrounds, caption, and graceful error handling. Used on 4 pages.
- **FAQ sections on audience pages** — Added 6-question FAQ blocks with JSON-LD to for-nonprofits, for-volunteers, and for-employers pages.
- **Product screenshots on marketing pages** — Added screener, dashboard, profile, and ESG dashboard screenshots to screening, for-nonprofits, for-volunteers, and for-employers pages.
- **Homepage competitive positioning** — Added "What makes us different" differentiator cluster (founder-led setup, real-time data) below platform pillars with sand left-border accent.
- **About page "Recently Shipped" section** — Grouped milestones into Platform Capabilities and Recently Shipped clusters with version badges.
- **`FOUNDER_BOOKING_URL` constant** — Centralized Google Calendar booking link in `src/lib/constants.ts`.
- **Testimonial teasers** — "More stories coming soon" text below testimonials on for-nonprofits and for-volunteers.
- **Test coverage** — 3 new test files (10 tests) covering FaqSection, PlatformStatsBar, and ScreenshotSection components.

### Changed
- **Marketing CTAs** — for-nonprofits and for-employers primary CTAs now link to founder booking instead of in-app onboarding. CTA labels vary per page (screening: "Get Set Up Free", nonprofits: "See It In Action", employers: "Schedule a Demo").
- **Sterling mentions** — Updated 6 pages to mention both Checkr & Sterling for background check providers.
- **FAQ standardization** — Refactored existing FAQ sections on how-it-works and screening pages to use the shared `<FaqSection>` component with consistent `{ question, answer }` data shape.
- **ISR caching** — for-nonprofits and for-employers pages converted to async with `revalidate = 3600` for platform stats.

### Fixed
- **False CSV export claim** — for-employers FAQ now correctly states CSV exports are available on Pro plans (was "all plans").
- **False screening claim** — Removed inaccurate per-opportunity screening form claim from for-nonprofits.
- **False document uploads claim** — Removed inaccurate document uploads claim from for-nonprofits apply flow description.
- **Hardcoded Calendly URLs** — Replaced 5 hardcoded `calendly.com` links with `FOUNDER_BOOKING_URL` constant across screening, stories, and referral pages.
- **Removed video placeholder** — Deleted "Founder demo video — embed URL here" placeholder section from screening page.

## [0.17.8] - 2026-03-22

### Added
- **Dynamic sitemap & robots.txt** — `sitemap.xml` now auto-generates URLs for all public pages plus per-org apply, opportunity, and story routes. `robots.txt` blocks authenticated app routes while allowing the OG image API.
- **Dynamic OG images** — `/api/og/[type]/[slug]` generates branded Open Graph images using Fraunces + Geist fonts with the VolunteerReady color scheme. Supports all 11 public pages (home, about, pricing, screening, how-it-works, for-nonprofits, for-volunteers, for-employers, security, privacy, terms) and org-specific images (apply, opportunities, stories).
- **JSON-LD structured data** — Added `BreadcrumbList` schema to all public pages and `FAQPage` schema to pricing, screening, and how-it-works pages. Organization schema added to root layout.
- **FAQ sections** — Visible FAQ blocks on pricing (5 questions) and screening (4 questions) pages with matching JSON-LD markup.
- **Centralized `BASE_URL` constant** — Extracted canonical production URL to `src/lib/constants.ts`, used by sitemap, robots, JSON-LD, OG images, and root layout metadata.
- **SEO metadata** — Added `openGraph.images` pointing to dynamic OG endpoints on all major public pages.
- **Test coverage** — 5 new test files (17 tests) covering OG image route, JSON-LD breadcrumb/FAQ components, sitemap, and robots.
- **Duplicate application prevention** — Volunteers can no longer accidentally apply twice to the same opportunity. The system enforces this at the database level, with a graceful fallback for race conditions.
- **"Already Applied" badges** — Opportunity listings now show your application status (Pending, In Review, Approved) with a "View My Application" link replacing the Apply button.
- **Apply form interception** — Navigating to an opportunity you've already applied to shows a friendly "You're already on the list!" card with a link to your existing application.
- **Anonymous email soft-block** — Unauthenticated applicants see a warning if their email was already used to apply to the same opportunity (advisory only, does not block submission).
- **Status notification emails** — You now receive branded email notifications when your application status changes to In Review, Approved, or Rejected, with a direct link to view your application.
- **Cross-org applied status** — The Browse Opportunities page shows your applied status across all organizations, not just the current one.
- **Safe migration** — Pre-existing duplicate applications are automatically cleaned up when the migration runs.
- **Comprehensive test suite** — 21 backend tests and 2 component test files covering the full dedup flow, race conditions, notification emails, and input validation.

### Changed
- **Biome config** — Added `noDangerouslySetInnerHtml: "error"` rule with targeted biome-ignore comments for legitimate JSON-LD usage.

### Fixed
- **Applied badges on Browse page** — Fixed a validation error that prevented applied-status badges from appearing on the Browse Opportunities page. The system was rejecting valid opportunity IDs due to an incorrect UUID format check.
- **Credential sharing on duplicate** — Duplicate applications no longer trigger phantom credential-sharing writes.

## [0.17.7] - 2026-03-22

### Fixed
- **Volunteer applications now submit correctly for new orgs** — Seeded screening questions had a malformed disqualifier config that caused a silent ZodError on every application submission. New orgs created after v0.17.6 would see applications silently fail to submit.

### Added
- **Backfill for existing orgs** — `pnpm backfill:default-questions` seeds the 5 default screener questions for any org that was created before v0.17.6. Safe to run multiple times — duplicates are skipped automatically. Also runs on every deploy via the build pipeline.

## [0.17.6] - 2026-03-22

### Fixed
- **Screener question form** — Fixed silent form submission failure when creating BOOLEAN or TEXT screener questions. The Zod schema validated option fields for all question types, but error messages were only visible for SINGLE_CHOICE, causing invisible validation failures.

### Added
- **Default screener questions** — New orgs are automatically seeded with 5 starter screening questions (age verification, background check consent, availability, prior experience, motivation). Seeded atomically inside the org creation transaction.
- **Test infrastructure** — Added React Testing Library + jsdom for component tests. 10 new schema/component tests for QuestionDialog, 8 new tests for default screener question catalog.

## [0.17.5] - 2026-03-21

### Fixed
- **Volunteer profile save** — Fixed `AuditLog_orgId_fkey` foreign key constraint error when volunteers save their profile. The audit log was using a bogus `'SYSTEM'` org ID instead of `null` for org-less actions.

## [0.17.4] - 2026-03-22

### Added
- **Reference Data Boot Guard** — Self-healing runtime check that ensures the skill catalog (13 families, 62 skills) and platform org exist before serving requests. Uses a module-level flag + promise lock for zero-cost after first check, with automatic re-seeding on cold starts.
- **Catalog version tracking** — New `ReferenceDataMeta` table tracks the seeded catalog version. Version mismatches (e.g., after a rollback) trigger automatic re-seeding with strict equality (`===` not `>=`).
- **Domain extraction** — `SKILL_CATALOG` moved from `prisma/seed-helpers.ts` to `src/server/domain/reference-data.ts` as the single source of truth, importable by both seed scripts and runtime services.
- **Startup instrumentation** — `instrumentation.ts` now runs `ensureReferenceData()` on Node.js startup as a belt-and-suspenders check alongside the runtime guard.
- **Empty catalog UI** — My Skills page now shows a friendly empty state with refresh button when the skill catalog is unavailable.
- **9 unit tests** — Full coverage for boot guard service: fast path, concurrent dedup, error retry, version mismatch re-seed, both-missing seeding, and logging.

### Changed
- **Matching router** — `getSkillCatalog` now routes through the service layer (with boot guard) instead of calling the repository directly.
- **Tenure badge service** — Now calls `ensureReferenceData()` before platform org lookup and imports `PLATFORM_ORG_SLUG` from the canonical domain module.
- **About page** — Replaced fictional team bios and origin story with the real founder story. Jason and Trisha Shultz are now featured as cofounders with authentic bios and photos from their 35 years of volunteering.

## [0.17.3] - 2026-03-21

### Added
- **RBAC Foundation** — Role-based permission checking via `hasPermission(role, permission)` with TypeScript constants as the source of truth. No DB tables in v1 — fast, in-memory lookups.
- **Advisory permission middleware** — Every API call now logs a warning if the existing role check and the new permission system disagree. Never blocks requests — just surfaces mismatches for safe migration.
- **DB-backed platform admin** — Platform admin status is now stored in the database instead of an env var. The old `PLATFORM_ADMIN_IDS` env var still works as a fallback during migration.
- **CLI escape hatch** — `pnpm admin:grant <email>` / `pnpm admin:revoke <email>` for platform admin management with transactional audit logging.
- **Seed migration script** — `pnpm seed:platform-admins` migrates `PLATFORM_ADMIN_IDS` env var to DB column (idempotent).
- **Auth change audit logging** — Inviting, removing, or changing a member's role now writes an audit log entry inside the same database transaction as the change itself — no more gaps between action and record.
- **Activity feed expansion** — `MEMBER_REMOVED` and `ROLE_CHANGED` events now appear in the admin activity feed.
- **18 RBAC tests** — Full coverage for permissions, platform admin, audit logging, business rules, and role hierarchy.
- **Magic link email tests** — 6 new tests covering subject line, branding, CTA link, design tokens, and template structure.

### Changed
- **ADMIN invite business rule** — Admins can only invite Staff or Read-only members (not other Admins). This rule is now enforced in the service layer with a proper FORBIDDEN error instead of the API layer.
- **TOCTOU fix** — Member removal and role changes now look up the target inside the transaction, closing a race condition where two concurrent requests could bypass each other's guards.
- **No-op role change guard** — Changing a member's role to their current role no longer writes a misleading audit log entry.
- **Branded magic link email** — The sign-in email now matches the VolunteerReady design system: forest green CTA button, warm neutral typography, and safety disclaimer.
- **Branded "Check your email" page** — After requesting a magic link, users now see a polished verify-request page with the same split-panel layout as the login page instead of an unstyled default.

### Fixed
- **Magic link emails now use verified domain** — Sign-in emails were sending from an unverified local domain (`volunteeermatch.local`), causing delivery failures. They now use the `RESEND_FROM_EMAIL` env var like all other emails.
- **Company invite emails now report delivery failures** — Invite emails use the shared `sendEmail()` helper for consistent bounce suppression and delivery tracking. Staff now see accurate feedback when an invite email fails to send.
- **Cleaned up stale env var docs** — Removed legacy `EMAIL_FROM` reference from README; only `RESEND_FROM_EMAIL` is documented.

## [0.17.2] - 2026-03-21

### Changed
- **Org feedback cron error visibility** — Real email failures are now tracked separately from idempotent skips, so you can tell the difference between "already sent" and "actually broken."
- **Shared `escapeHtml` utility** — Three copies of HTML escaping consolidated into one (`src/server/lib/html.ts`) with single-quote coverage for safer output.
- **Safer type handling** — Impact report baseline parsing and feedback pull-quote extraction now validate data at runtime instead of trusting unchecked casts.
- **Consistent feedback email URLs** — All org feedback email links now point to `volunteerready.org`.

### Fixed
- **Consent flow resilience** — If the database is unreachable during consent confirmation, orgs now see a clear "expired" page instead of a 500 error.
- **Feedback form error visibility** — If saving feedback fails, the form now shows an error message instead of spinning forever.
- **PDF generation debugging** — Case study PDF errors now log full stack traces for faster diagnosis.
- **Silent failure elimination** — Testimonial fetch, onboarding checklist dismiss, and feedback form failures now log errors instead of swallowing them.

### Added
- **Test coverage** — New test suites for `caseStudyService` (25 tests), `org-feedback-service` (10 tests), and consent route handlers (10 tests).
- **TODO** — P3 item for feedback form server-side length validation.

## [0.17.1] - 2026-03-21

### Added
- **Content Flywheel** — Case study generation pipeline that composes org usage data (applications, background checks, retention, fill rate, top volunteers) into shareable impact stories. Includes admin management UI at `/app/admin/case-studies`, public story pages at `/stories/[orgSlug]`, PDF export, and testimonial components on the screening landing page.
- **Two-step consent flow** — HMAC-signed email tokens with 7-day expiry. GET renders a confirmation page (safe for email prefetchers), POST sets consent via service layer with 303 redirect. Consent-expired and consent-confirmed static pages.
- **Testimonial section** — Live testimonials from consented orgs replace the social proof placeholder on the screening landing page.
- **Backfill script** — `scripts/backfill-consent.ts` parses existing DAY_30 feedback for affirmative consent strings and sets `consentToPublicize` on matching orgs.

### Fixed
- **Security: consent mutation on GET** — Consent endpoint split into GET (confirmation page) + POST (state change) to prevent email prefetchers from silently granting consent.
- **Security: public feedback auto-consent** — Removed unauthenticated consent grant from the public feedback form server action.
- **Security: XSS in consent HTML** — Org name and token are HTML-escaped in hand-built consent confirmation page.
- **Security: email HTML injection** — Org name and pull quote escaped in approval email HTML.
- **Security: timingSafeEqual crash** — Added length check and try/catch around `crypto.timingSafeEqual` to handle malformed hex signatures gracefully.
- **Graceful handling when CASE_STUDY_CONSENT_SECRET missing** — `verifyConsentToken` returns null instead of throwing when env var is not configured.

## [0.17.0] - 2026-03-21

### Added
- **Screening landing page** — New marketing page at `/screening` with pain-point messaging, feature highlights, social proof placeholder, and an interactive Switch Cost Calculator that shows nonprofits how much they're spending on manual volunteer management vs. VolunteerReady's $29/mo.
- **"Powered by VolunteerReady" footer** — Public apply pages now show a branded footer linking back to the screening landing page. Orgs can toggle this off via the `showPoweredBy` setting.
- **Onboarding checklist** — Staff dashboard shows a 4-milestone checklist (invite team, create opportunity, receive application, complete background check) with a progress bar. Dismissible once complete.
- **Referral prompt** — After an org completes their first background check, the dashboard shows a prompt to share a referral link. Copy-to-clipboard with localStorage-based dismissal.
- **Referral landing page** — `/apply/refer?from=[orgSlug]` displays the referring org's name and funnels new nonprofits to a Calendly booking.
- **Org feedback survey system** — Day-7 and day-30 feedback emails sent automatically to org admins. Public survey form at `/screening/feedback` with tailored questions per window (day-30 adds "would you pay?" and testimonial consent). Day-30 email includes an impact report link.
- **Org feedback cron** — Daily cron at 10:00 UTC (`/api/cron/org-feedback`) identifies orgs that have passed the 7-day or 30-day mark and sends branded feedback emails. Idempotent via `OrgFeedback` table with unique constraint on (orgId, type).
- **Onboarding baseline capture** — Settings page at `/app/settings/onboarding` where orgs record their pre-platform volunteer count, admin hours/week, and current tracking process. Data stored as JSON on the Organization model.
- **Impact report** — `/app/impact-report` shows baseline vs. platform usage metrics so orgs can see the value VolunteerReady delivers over time.
- **OrgFeedback Prisma model** — New `OrgFeedback` table with `OrgFeedbackType` enum (DAY_7, DAY_30), unique per org + type, with optional JSON responses field.
- **Organization activation fields** — `onboardingBaseline` (JSON), `showPoweredBy` (boolean), `onboardingComplete` (boolean), `referralSource` (string) added to the Organization model.

## [0.16.5] - 2026-03-21

### Added
- **Phase 11 design document** — Full vision for the Volunteer Marketplace & API Platform: 13-item scope across 3 sub-phases, 7 architecture decisions, 8 new data models, 12-PR implementation sequence, security model, and complete design specifications (information architecture, interaction states, responsive specs, accessibility). Reviewed via CEO review, eng review, and design review.

### Changed
- **Volunteer router guard** — Replaced non-null assertion with explicit session guard in the volunteer dashboard procedure for safer error handling.

## [0.16.4] - 2026-03-21

### Fixed
- **Discover page crash** — Fixed `<SelectItem value="">` crash on the Discover volunteers page. Radix UI's Select component forbids empty string values; replaced the "Any availability" option's empty string with a `_any` sentinel that gets converted back to `undefined` before the API call.

## [0.16.3] - 2026-03-21

### Added
- **Automated cron smoke tests** — 6 new test files covering all cron jobs: credential expiry, shift reminders, email digests, volunteer re-engagement, shift auto-close, and notification cleanup. Each route test verifies auth (no header, wrong header, empty secret → 401), happy-path service delegation with response assertions, and error handling (service throws → 500). Infrastructure test for `withCronAuth` wrapper covers CronJobRun recording for success/failure, duration tracking, and graceful handling when the recording itself fails.
- **Share token expiry service tests** — Service-level tests for `notifyExpiringShareTokens` covering email delivery, null-email skip, empty results, P2025 race condition handling, error isolation across multiple tokens, and credential type/org name in email body.

### Fixed
- **Dashboard role detection** — The dashboard now uses the resolved `session.orgId` (which includes fallback to first membership) instead of `session.currentOrgId` (raw DB value). This prevents org members from being incorrectly shown the volunteer dashboard when `currentOrgId` is unset.
- **Unlinked application visibility** — Volunteer dashboard now includes applications submitted before login (by email only, not yet linked to a user account) in the pending applications list and opportunity recommendations.
- **Session type completeness** — NextAuth session type declaration now includes all resolved auth fields (`orgId`, `role`, `companyId`, `companyRole`, `currentCompanyId`) that the auth callback populates.

## [0.16.2] - 2026-03-21

### Added
- **Volunteer dashboard** — Users without an org context now see a personalized volunteer dashboard at `/app` with impact stats (hours, orgs served, shifts attended, verified credentials), upcoming shifts, pending applications, expiring credentials, and recommended opportunities from previously interacted organizations. Impact stats use DB-side SQL aggregation for performance.
- **Onboarding funnel analytics** — Platform admins can view a 4-step org onboarding funnel at `/app/admin/onboarding` showing how many organizations have completed each step (account created → screener set up → opportunity published → first application received), plus a per-org detail table for the 20 most recent organizations.

### Fixed
- Dashboard no longer flashes the wrong view while the session is loading — a skeleton placeholder renders until the session resolves.
- Non-org users can now reach the dashboard at `/app` without being redirected to the welcome page.

## [0.16.1] - 2026-03-20

### Fixed
- Removed unused `beforeEach` and `vi` imports from `checkin-token.test.ts`.
- Replaced `as any` casts with proper Prisma enum types (`ApplicationStatus`, `ShiftStatus`, `SignupStatus`, `CredentialStatus`) in `orgAnalyticsRepo.integration.test.ts`.
- Renamed unused `shift` variable to `_shift` in analytics integration test.
- Added `biome-ignore` directive for `$transaction` mock callback in `volunteerDiscoveryService.test.ts`.

## [0.16.0] - 2026-03-20

### Added
- **Sterling background check adapter** — Full Sterling integration with API key authentication (Bearer token), HMAC-SHA256 webhook signature verification, and `screening.completed` webhook processing. Sterling orgs connect by pasting their API key in admin settings (no OAuth dance).
- **Admin Sterling settings UI** — New SterlingConnectCard on the Credentials settings page with Account ID + API Key form, connect/disconnect flow, and connection status badge. Mirrors the Checkr card pattern.
- **Adapter registry** — `getAdapter(provider)` factory returns the correct adapter (Checkr or Sterling) based on the `BackgroundCheckProvider` enum, enabling provider-agnostic service code.
- **Provider-agnostic service layer** — Refactored `initiateBackgroundCheck` and `handleCheckrWebhookEvent` into shared `initiateProviderCheck` and `handleProviderWebhookEvent` functions. Both Checkr and Sterling use the same DRY business logic with injected adapters and credentials.
- **Sterling webhook idempotency** — Sterling webhooks now use the same `CheckrWebhookEvent` idempotency table as Checkr, preventing duplicate processing on retries.
- **Sterling adapter tests** — 22 unit tests covering all error classes, API responses (401/403/422/429/503/timeout), HMAC signature verification (valid/invalid/empty/missing secret/length mismatch), payload parsing, and OAuth stub 501s.
- **Adapter registry tests** — 3 tests verifying factory returns correct adapter for each provider.

### Changed
- Renamed `mapCheckrResultToStatus` → `mapResultToStatus` and `sanitizeCheckrPayload` → `sanitizeWebhookPayload` for provider-agnostic naming.
- `BackgroundCheckRequest.provider` now defaults dynamically based on the adapter used (previously hardcoded to `CHECKR`).

## [0.15.0] - 2026-03-20

### Added
- **Email delivery tracking** — New `EmailEvent` and `EmailBounceStatus` Prisma models track email delivery lifecycle events (sent, delivered, bounced, complained) via Resend webhooks.
- **Resend webhook handler** — `/api/resend/webhook` endpoint with HMAC-SHA256 signature verification, event logging, and automatic bounce suppression after 3 bounces. Mirrors Stripe/Checkr webhook error routing pattern (400/200/500).
- **Unified webhook health dashboard** — Admin health page now shows webhook activity cards for Stripe, Checkr, and Resend with per-type event counts over a configurable time window.
- **Email bounce management UI** — Admin can view suppressed addresses, re-enable individual addresses, or reset all suppressions (platform admin override). Critical emails (e.g., FCRA notices) bypass suppression.
- **Encryption key rotation** — Dual-key decryption support in `crypto.ts` with `CHECKR_TOKEN_ENCRYPTION_KEY_NEW` env var for zero-downtime key rotation. Includes `reEncrypt()` with roundtrip verification and `scripts/reencrypt-tokens.ts` batch migration script.
- **ESG integration tests** — 13 integration tests for employer report service covering shift aggregates, credential counts, distinct employee counts, and full report pipeline.
- **Resend webhook tests** — 8 unit tests for the webhook handler covering event routing, bounce management, suppression cap, and error paths.
- **Email send tests** — Updated from 2 to 6 tests covering bounce suppression, critical email bypass, and SENT event logging.
- **Crypto rotation tests** — 7 new tests for dual-key fallback, primary key preference, reEncrypt roundtrip, and rotation key validation.

### Fixed
- Integration test env var loading — Vitest 4 forked workers now receive `DATABASE_URL` via config-level dotenv import.
- Credential seeding in `orgAnalyticsRepo.integration.test.ts` — rotating credential types to avoid unique constraint violations.

## [0.14.0] - 2026-03-20

### Added
- **Org Health Score Widget** — Dashboard greeting banner now shows a 0-100 health score based on four onboarding milestones (screener questions, published opportunities, shifts with signups, credentials issued). Contextual tips guide admins to the next milestone. Replaces the Getting Started Checklist.
- **Admin Activity Feed** — Dashboard shows the 20 most recent org events (applications, check-ins, credential issuances, shift completions, member invites) with contextual text from audit log metadata, relative timestamps, and date grouping.
- **Activity feed query tests** — 5 service-level tests verifying curated action type filtering, ordering, and actor inclusion.
- **Org health domain tests** — 8 unit tests covering all score combinations, tip priority order, and binary scoring behavior.

### Changed
- Dashboard page simplified: removed Getting Started Checklist, Recent Applications table, and onboarding wizard in favor of the Health Score Widget and Activity Feed.
- `MEMBER_INVITED` audit log now written when team members are invited, enabling activity feed visibility.
- `shift.completed` audit log now includes shift title in metadata for contextual feed display.
- Health score counts shifts with any non-cancelled signup status (`CONFIRMED`, `ATTENDED`, `NO_SHOW`) so scores don't regress after attendance is marked.

### Fixed
- Audit log write in `inviteMember` wrapped in try-catch so logging failures cannot break the invite flow.
- Activity feed group keys use ISO date strings instead of display labels, preventing React reconciliation issues across date boundaries.

## [0.13.4] - 2026-03-20

### Added
- **Shift auto-close cron** — Shifts past their endTime are automatically marked COMPLETED by a new hourly cron (`/api/cron/shift-auto-close`), triggering thank-you notifications and session summary emails.
- **Concurrent-safe shift completion** — `completeShift()` now checks current status atomically, preventing a race where auto-close could overwrite an admin's cancellation.
- **Activity feed indexes** — Composite indexes on `AuditLog(orgId, createdAt)` and `Shift(status, endTime)` for fast dashboard queries and cron lookups, created with `CONCURRENTLY` for zero-downtime.

### Changed
- `completeShift()` actorId is now nullable (`string | null`) so the auto-close cron can call it without an actor.
- Bulk import service uses `waitUntil()` from `@vercel/functions` instead of fire-and-forget `void`, keeping the serverless function alive until processing completes.

### Fixed
- Shift completion is now truly race-free — uses atomic `updateMany` with status WHERE clause instead of separate read+write.
- Shift auto-close cron processes oldest expired shifts first (`orderBy: endTime asc`) instead of non-deterministic planner order.
- `shifts.complete` tRPC mutation now throws `CONFLICT` error when shift status guard blocks, instead of silently returning null (which caused a false "success" toast).

## [0.13.3] - 2026-03-20

### Added
- **Digest cron cursor persistence** — Email digests now paginate through users in batches of 100 with cursor tracking via CronJobRun, preventing Vercel 300s timeouts at scale.
- **Per-type email preference filter** — Digest emails now respect per-notification-type email opt-outs (NotificationPreference.email=false).
- **Timezone-aware notification delivery** — Organizations can set an IANA timezone; digest emails and shift reminders are delivered at local morning time (8am and 6am respectively) instead of a fixed UTC hour. Crons now run hourly.
- **Organization timezone setting** — Staff can configure org timezone from Team Settings with a searchable dropdown of all IANA timezones.
- **Volunteer re-engagement emails** — Inactive volunteers receive automated outreach at 30, 60, and 90 days of inactivity. The 60-day email includes org-scoped published opportunities. Each segment fires once per member-org pair; activity resets the cycle.
- **Activity tracking** — Shift signups and application submissions now update OrganizationMember.lastActivityAt for re-engagement targeting.
- **Backfill script** — `pnpm backfill:activity` populates activity timestamps from historical shift signups and volunteer applications.

### Changed
- Shift reminder and email digest crons now run hourly to deliver notifications at the right local time for each timezone.
- Shift reminder emails now display times in your organization's timezone instead of UTC.
- Timezone picker upgraded from a flat 419-item dropdown to a searchable combobox — type to filter (e.g., "new york").

### Fixed
- Timezone selector no longer crashes the Team Settings page (Radix Select empty-string value error).

## [0.13.2] - 2026-03-20

### Fixed
- **iOS PWA install prompt** — iOS Safari users now see a banner prompting them to add the app to their home screen via Share → "Add to Home Screen." Previously no install prompt appeared because iOS doesn't support the `beforeinstallprompt` API.
- **PWA manifest PNG icons** — Added PNG icons (180px, 192px, 512px) alongside existing SVGs. iOS Safari ignores SVG icons in the manifest, causing broken home screen icons.
- **Apple web app meta tags** — Added `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style`, and `apple-touch-icon` metadata for proper iOS standalone app behavior.
- **iOS browser detection** — Install prompt only appears in Safari (not Chrome, Firefox, Edge, Opera, or in-app webviews like Facebook/Instagram) since only Safari supports "Add to Home Screen."
- **localStorage safety** — Wrapped localStorage calls in try/catch to prevent errors in privacy mode or enterprise-locked browsers.

## [0.13.1] - 2026-03-19

### Added
- **Phase 10 plan: Scale & Enterprise Readiness** — 15 deliverables to make the platform trustworthy at scale and open the enterprise door: Sterling background check adapter, encryption key rotation, timezone-aware notifications, org health score, email delivery tracking, admin activity feed, shift auto-close, and production reliability fixes. Triple-reviewed (CEO, Eng, Design) with full design specs and deployment sequence.

## [0.13.0] - 2026-03-20

### Added
- **QR-based volunteer check-in** — Staff scan volunteer QR codes at events for fast attendance tracking. HMAC-SHA256 stateless tokens with 5-minute rotation, rate limiting (120/min per org), and multi-tenant orgId enforcement.
- **Staff scanner page** (`/app/scan`) — Dashboard-first layout with shift auto-selection, live stats bar, camera viewfinder, inline result card with haptic feedback, and search-by-name a11y fallback. Keyboard shortcuts: `/` focuses search, `Esc` returns to camera.
- **Volunteer QR display** — QR code on my-shifts page for CONFIRMED signups within 24h. Auto-refresh every 5 min with countdown timer, contextual copy (before/during/after shift), and check-in status polling with QR→checkmark transition.
- **PWA support** — Web app manifest, service worker with cache-first static assets and network-first API, install prompt (sand-toned inline card on mobile), and SW update banner.
- **Offline QR codes** — 10-minute token prefetch to localStorage with "Offline" badge and expiry warning.
- **Geo-fenced auto check-in** — Automatic check-in when volunteer is within 100m of shift location using Geolocation API + haversine distance calculation. New `latitude`/`longitude` fields on Shift model.
- **Real-time check-in counter** — Live progress bar in shift detail dialog, polling every 10s only when shift is within ±2h.
- **Post-shift thank-you notifications** — `SHIFT_COMPLETED` notification type. When a shift is completed, each ATTENDED volunteer gets a notification with their hours logged and total hours.
- **Session summary email** — Org admins receive an email with attended count, no-shows, and attendance rate when a shift is completed. HTML-escaped shift titles prevent injection.
- **Check-in analytics** — Method breakdown (QR/manual/geo) and busiest check-in hours on the analytics page using existing FunnelCard/StatCard patterns. COALESCE handles pre-QR audit entries.
- **QR color customization** — Orgs can set a custom QR foreground color with WCAG contrast validation (>=3:1 against white).
- **Check-in integration tests** — 28 new test cases covering markAttendance (method metadata, idempotency, cancelled-user rejection, FOR UPDATE locking), completeShift (notifications, email, HTML escaping), getCheckinStats, and getCheckinAnalytics (method breakdown, COALESCE, date filtering, org isolation).

### Fixed
- **Cancelled user check-in** — markAttendance now rejects check-in if signup status is not CONFIRMED or ATTENDED, preventing tokens obtained before cancellation from being used.
- **Audit log duplication** — Added `FOR UPDATE` row lock in markAttendance to prevent concurrent scans from writing duplicate audit entries.
- **N+1 query in completeShift** — Batched per-volunteer total-hours query into single SQL with `ANY()` instead of sequential queries.
- **HTML injection in shift summary email** — Shift titles are now escaped before interpolation into email HTML.
- **Offline QR cache corruption** — JSON.parse of localStorage wrapped in try-catch with cache purge on corruption.

## [0.12.3] - 2026-03-19

### Fixed
- **Vercel build failure** — Removed `pnpm seed` from the build command. Seeding during every deploy caused failures when `seed-dev.js` couldn't be resolved in production. Seeding is now a manual step (`pnpm seed:production`).
- **Seed script ESM resolution** — Replaced `ts-node` with `tsx` for all seed scripts. `ts-node` failed on Node 24 with ESM module resolution errors (`ERR_MODULE_NOT_FOUND` for `.js` imports).
- **Seed dotenv loading** — Updated `seed-helpers.ts` to match Next.js dotenv loading order (`.env.{NODE_ENV}.local` → `.env.local` → `.env.{NODE_ENV}` → `.env`). Previously only loaded `.env`, missing `DATABASE_URL` from `.env.local`.

### Changed
- **Removed `ts-node` dependency** — Replaced by `tsx` which handles TypeScript + ESM natively without configuration.
- **Documented seed commands** — Added `pnpm seed`, `pnpm seed:production`, and `pnpm seed:dev` to CLAUDE.md with usage notes.

## [0.12.2] - 2026-03-19

### Added
- **Privacy policy page** — Comprehensive `/privacy` page covering data collection, storage, security, sharing, retention, cookies, user rights, and children's privacy. Includes third-party service disclosure table (Google OAuth, Stripe, Checkr, Resend, Sentry, Vercel Analytics, Upstash Redis) and version history.
- **Terms of service page** — Full `/terms` page with 15 sections covering acceptance, service description, accounts, org/volunteer responsibilities, background checks, billing, IP, acceptable use, termination, disclaimers, liability, governing law, and contact.
- **Cookie consent banner** — GDPR-compliant cookie consent banner with essential (always on) and analytics (opt-in) categories. Expandable preferences panel with per-category toggles. Persists choice to localStorage.
- **Consented analytics** — `<ConsentedAnalytics>` component gates Vercel Analytics behind cookie consent. Listens for consent changes via custom event. Resets to disabled when consent is cleared.

### Changed
- **Seed file refactor** — Split monolithic `prisma/seed.ts` (2,191 lines) into four files: `seed-helpers.ts` (shared Prisma client, types, upsert helpers), `seed-production.ts` (platform org + skill catalog only), `seed-dev.ts` (full demo data + test accounts), and `seed.ts` (thin dispatcher based on NODE_ENV). Added `seed:production` and `seed:dev` npm scripts.
- **Cookie consent hardening** — Added localStorage shape validation to prevent corrupted JSON from permanently suppressing the consent banner. Added try/catch around localStorage writes for private browsing compatibility. Fixed analytics state not resetting when consent key is removed.

## [0.12.1] - 2026-03-19

### Fixed
- **Design system compliance** — Removed decorative floating circles from login page and colored left-border from employer differentiators (AI Slop Blacklist violations). Replaced `transition-all` with explicit `transition-[transform,opacity]` per DESIGN.md motion rules.
- **Typography consistency** — Added `font-display` (Fraunces) to `PageHeader` component and 5 inline h1 elements across dashboard, billing, company, and opportunity pages. Previously used system font instead of design system serif.
- **Welcome page mobile layout** — Restructured role-selection cards to stack content and button vertically, preventing text overflow and button overlap on small screens.
- **Nav bar mobile overflow** — Added responsive max-width and truncation to org/company switcher components to prevent long names from breaking the header layout on mobile.

## [0.12.0] - 2026-03-19

### Added
- **Phase 9: Production-Ready Infrastructure** — Cron job framework (`withCronAuth` wrapper with `CronJobRun` recording), shift reminder emails (24hr before, CONFIRMED signups only), credential expiry notifications (7-day advance warning for share tokens), Stripe webhook reconciliation admin tool.
- **Phase 9: Activation Features** — Application status timeline for volunteers, getting-started checklist for new org admins, first-volunteer celebration notification, onboarding wizard (4-step guided setup modal).
- **Phase 9: Email Digests** — Daily/weekly notification digest emails with `UserDigestPreference` model, notification preferences UI on profile page, digest cron job.
- **Phase 9: Bulk Import** — CSV bulk import for volunteer applications with progress tracking, duplicate detection, error reporting, and `BulkImportJob` model.
- **Phase 9: Admin Dashboard** — Cron health monitoring page at `/app/admin/health` with per-job status, consecutive failure alerting, and recent run history.
- **Marketing screenshots** — 6 product screenshots (dashboard, screener, shifts, credentials, ESG, profile) in `public/marketing/`.
- **Platform admin procedure** — `platformAdminProcedure` tRPC middleware for platform-wide admin routes.

### Fixed
- **Cron health failure counting** — Fixed bug where `break` statement in admin router exited the entire loop instead of just settling one job, causing incorrect consecutive failure counts.
- **HTML injection in email templates** — Added `escapeHtml()` to shift reminder and share token expiry email services to prevent XSS from user-controlled org names and shift titles.
- **Cron route test** — Updated expire-credentials test to mock prisma and share-token-expiry-service imports added in Phase 9.

## [0.11.1] - 2026-03-19

### Changed
- **Email consolidation** — All transactional emails now use the same branded template and delivery pipeline. Migrated 7 email senders to the shared `sendEmail()` helper (FCRA emails excluded for legal compliance).
- **Notification cleanup** — Dismissed notifications older than 90 days are automatically purged by the daily cron job, keeping inboxes clean.
- **PlanGate component** — Features behind higher plan tiers now show a polished lock card with upgrade CTA instead of being silently hidden. Replaces inline upgrade prompts in analytics.
- **Top volunteers date range** — The "Top Volunteers" leaderboard on the analytics dashboard now respects your selected date range (30d, 90d, 1y, all-time) instead of always showing all-time.

### Fixed
- **Accessibility audit** — Added `aria-label` to icon-only buttons on shifts page, `aria-hidden` on decorative icons (notification bell, shift actions), `aria-pressed` on analytics date toggle, and converted analytics date range from `div[role=group]` to semantic `<fieldset>`.

### Removed
- Dead `src/components/app/plan-gate.tsx` (superseded by `src/components/plan-gate.tsx`).

## [0.11.0] - 2026-03-18

### Added
- **Shift templates** — Staff can create recurring shift templates (day of week, time range, capacity) and generate concrete shifts from them for N weeks at a time. Templates are plan-gated to STARTER+.
- **Waitlist for full shifts** — Volunteers can join a waitlist when a shift is at capacity. When a confirmed volunteer cancels, the earliest waitlisted volunteer is auto-promoted (FIFO) with an in-app notification and audit trail.
- **Templates tab on Shifts page** — New "Templates" tab on the admin shifts page with full CRUD: create, edit, delete, and "Generate N Weeks" workflow.
- **Waitlist UI** — Staff see a waitlist section in the shift detail dialog. Volunteers see "Waitlisted" badges and "Leave Waitlist" actions on My Shifts.
- **Delete confirmations** — Shift and template delete buttons now require a confirmation dialog before proceeding.
- **Shared `requireUserId` utility** — Extracted duplicated auth helper from 6 tRPC routers into a single shared function in `trpc/init.ts`.

### Changed
- My Shifts page now uses `EmptyState` component with warm design system styling and a "Browse Opportunities" CTA.
- Shift create form and template create form use `Checkbox` component instead of native HTML input.

### For contributors
- `ShiftTemplate` Prisma model with org FK, opportunity FK, and indexes
- `WAITLISTED` added to `SignupStatus` enum
- `shiftTemplateRepo.ts` — template CRUD + bulk shift creation
- `shiftTemplateService.ts` — business logic with audit logging and time validation
- `shiftSignupService.ts` — `joinWaitlist()`, `leaveWaitlist()`, auto-promote in `cancelSignup()`
- `shift-templates.ts` tRPC router — `list`, `create`, `update`, `remove`, `generate` procedures
- 38 new tests: domain validation (17), waitlist service (10), template service (11)

## [0.10.0] - 2026-03-18

### Added
- **In-app notifications** — A notification bell in the app header shows unread notifications with infinite scroll. Notifications are scoped per-user and per-org, with real-time unread counts (30s polling) and mark-read/mark-all-read actions.
- **Plan gate component** — Features gated behind higher plan tiers show a branded lock card with the required tier and an upgrade CTA, instead of being silently hidden.
- **Shared `sendEmail()` helper** — A single entry point for all outbound email, wrapping Resend with branded HTML templates and error logging. New Phase 8 emails use this; existing emails will migrate in a follow-up.
- **Notification preferences model** — Per-user, per-org, per-notification-type preferences for in-app and email delivery channels (schema + migration ready, UI in a future PR).
- **`maxShiftTemplates` plan limit** — Plan-tier limits now include shift template caps (FREE: 0, STARTER: 10, PRO: unlimited).

### For contributors
- `Notification` + `NotificationPreference` Prisma models with soft delete, indexes, and cascade deletes
- `notificationRepo.ts` — CRUD with `deletedAt IS NULL` filtering and cursor-based pagination
- `notificationService.ts` — `notify()` (checks preferences), `tryNotify()` (fire-and-forget wrapper)
- `notifications.ts` tRPC router — `list`, `unreadCount`, `markRead`, `markAllRead` procedures
- `NotificationBell` component — Popover with infinite scroll, empty state, unread dot indicators
- `PlanGate` component — Tier comparison with lock icon, warm neutral background, upgrade button
- 20 new unit tests covering notification domain functions and sendEmail helper

## [0.9.0] - 2026-03-18

### Added
- **Branded email template** — All transactional emails (invitations, FCRA notices, credential notifications, billing) now use a consistent VolunteerReady-branded template with forest green header, warm neutral footer, and brand-colored buttons.
- **Billing lifecycle emails** — Org and company owners now receive transactional emails for plan upgrades, payment failures, and subscription cancellations. Emails are fire-and-forget (never crash the Stripe webhook handler).
- **Credential & token expiry cron** — A daily Vercel Cron job (03:00 UTC) automatically marks expired credentials as EXPIRED and cleans up stale share tokens, with per-record transactions and full audit logging.
- **Single source of truth for credential labels** — Credential display names and icons are now consolidated into shared constants, eliminating three duplicate maps across the codebase.

### For contributors
- **`buildEmailHtml()`** (`src/server/lib/email-template.ts`) — branded email wrapper matching DESIGN.md colors
- **`send-billing-emails.ts`** — three billing email senders: upgrade, payment failed, cancellation
- **`trySendBillingEmail()`** in `billingService.ts` — fire-and-forget helper resolving owner email for org/company entities
- **`credential-expiry-repo.ts`** — queries for expired credentials and share tokens
- **`credential-expiry-service.ts`** — batch expiry with P2025 (concurrent modification) handling
- **`/api/cron/expire-credentials`** — Vercel Cron route with `CRON_SECRET` bearer auth
- **`src/lib/credential-meta.ts`** — shared `CREDENTIAL_META` constant with labels + icons
- **22 new tests** — 7 billing email dispatch tests, 5 credential expiry service tests, 5 cron route tests, plus coverage across existing test files
- **`findOrgWithOwnerEmail`** / **`findCompanyWithOwnerEmail`** — owner email lookup helpers in orgRepo/companyRepo

## [0.8.0] - 2026-03-18

### Added
- **Platform-wide rate limiting** — Upstash Redis-based rate limiting protects key endpoints: volunteer discovery search (60/min per org), credential generation (5/min per user), credential claims (10/min per org), token info lookups (30/min per IP), and application submissions (3/min per IP). Fails open if Redis is unavailable so outages never block users.
- **Volunteer discovery is now available to all staff** — removed the `VOLUNTEER_DISCOVERY_ENABLED` feature flag gate; rate limiting replaces it as the abuse prevention mechanism.

### For contributors
- **`rate-limit.ts`** — lazy-initialized Upstash Redis singleton with cached `Ratelimit` instances per config; fail-open on errors
- **`rate-limit-middleware.ts`** — three tRPC middleware factories: `rateLimitByOrg`, `rateLimitByUser`, `rateLimitByIp`
- **IP extraction** — `createTRPCContext` now extracts client IP from `x-forwarded-for` / `x-real-ip` headers
- **18 new tests** — 9 for rate-limit lib (caching, fail-open, passthrough) + 9 for middleware (pass/block/missing-identifier for all 3 factories)

## [0.7.3] - 2026-03-18

### Added
- **Org Analytics Dashboard** (`/app/analytics`) — You can now see at a glance how your volunteer program is performing: application funnel (submitted → approved → shifted → credentialed), retention rate, average shift fill rate, and your top volunteers by hours; switch between 30-day, 90-day, 1-year, or all-time views. Available on the PRO plan — free orgs see a one-click upgrade prompt.
- **Analytics nav link** — "Analytics" appears in the staff sidebar navigation for easy access.

### For contributors
- **`orgAnalyticsRepo`** — raw SQL aggregate queries using parameterized `Prisma.sql` template literals; 4 functions: `getApplicationFunnel`, `getRetentionStats`, `getAvgFillRate`, `getTopVolunteers`
- **`orgAnalyticsService`** — orchestrates all 4 analytics queries in parallel via `Promise.all`; all-time queries use epoch date as `fromDate` and skip retention (undefined for all-time)
- **`analytics` tRPC router** — `getDashboard` procedure under `planTierProcedure('PRO')`; non-PRO orgs receive FORBIDDEN and see an upgrade prompt
- **Unit tests** (`orgAnalyticsService.test.ts`) — 11 unit tests covering date computation, retention skipping for all-time, parallel execution, and result assembly
- **Integration tests** (`orgAnalyticsRepo.integration.test.ts`) — 20 integration tests covering all 4 repo functions with real Postgres; tests include org isolation, date filtering, empty-org edge cases, and status filtering

## [0.7.2] - 2026-03-18

### Fixed
- **Security** — `getOrgVisibleProfile` tRPC procedure changed from `protectedProcedure` to `staffProcedure`; previously any authenticated volunteer could query another volunteer's ORGS_ONLY profile
- **SEO dedup** — `getPublicProfile` wrapped with `React.cache()` so `generateMetadata` and the page component share a single fetch (was 8 DB queries per page load, now 4)
- **Test reliability** — reverted module-level platform org ID cache in `tenureBadgeService`; the cache persisted `null` across test cases when the "org not found" test ran first, silently breaking 4 tenure badge issuance tests

## [0.7.1] - 2026-03-18

### Added
- **Volunteer discovery** (`/app/discover`) — org staff can search across all PUBLIC volunteer profiles by skills, credential types, city, state, and availability; results sorted by verified credential count; cursor-based pagination (20 per page); feature-flagged behind `VOLUNTEER_DISCOVERY_ENABLED` env var
- **Invite to Apply** — staff can invite any discovered volunteer to apply to a specific opportunity; rate-limited to 10 invitations per org per 24 hours with a TOCTOU-safe atomic transaction guard; duplicate invitations (same org + volunteer + opportunity) are rejected at the DB level
- **`volunteerDiscoveryRepo`** — privacy-first search repo with `visibility = PUBLIC` hardcoded (not caller-supplied); cursor-based pagination; filters on skills, credential types, location, availability
- **`volunteerDiscoveryService`** — orchestrates search + invite; rate limit check + already-applied check + invitation create wrapped in `prisma.$transaction()` for atomicity
- **`discovery` tRPC router** — `searchVolunteers` and `inviteToApply` procedures under `staffProcedure`
- **`sendInviteToApplyEmail`** — invite email sent to volunteers (fire-and-forget; email failures are logged, never surfaced to caller)
- **Navigation** — "Discover" link in staff nav (hidden when feature flag is off)

### Fixed
- **Rate-limit TOCTOU** — count + already-applied check + create now execute in a single `$transaction`, preventing concurrent requests from both passing the rate check before either creates a record
- **`actorId` audit log** — `staffProcedure` guarantees an active session; removed the `?? ''` fallback that could silently corrupt audit records

### For contributors
- `src/server/repositories/volunteerDiscoveryRepo.ts` — new; `searchPublicProfiles` always hardcodes `visibility = 'PUBLIC'` (structural privacy invariant, not injected by callers)
- `src/server/services/volunteerDiscoveryService.ts` — new; 10 unit tests in `volunteerDiscoveryService.test.ts`
- `src/server/trpc/routers/discovery.ts` — new; registered in `root.ts` as `discovery`
- `src/app/(app)/app/discover/page.tsx` — new; uses `VOLUNTEER_DISCOVERY_ENABLED` env var gate

## [0.7.0] - 2026-03-17

### Added
- **Tenure badge auto-issuance** — milestone credentials (`TENURE_1YR`, `TENURE_3YR`, `TENURE_5YR`) are now issued automatically when a volunteer crosses a tenure threshold; triggered on shift signups, application submissions, and credential issuance
- **Share your volunteer card** button on the credentials tab of `/app/profile` — opens the volunteer's public `/v/[userId]` page in a new tab

### Fixed
- **Tenure badge idempotency** — concurrent badge issuance (P2002) and unexpected errors are swallowed; parent operations (signups, applications, credentials) never fail due to badge issuance
- **Anonymous application submissions** no longer attempt a tenure check (no userId available)

### For contributors
- `tenureBadgeService.checkAndIssueTenureBadges(userId)` — fire-and-forget service, called from `shiftSignupService`, `volunteer-screening`, and `volunteerCredentialService`
- `profile.getMyUserId` tRPC procedure for client-side userId access
- `MS_PER_YEAR` constant exported from `volunteer-profile.ts` domain module (used by `computeTenure` and `tenureBadgeService`)

## [0.6.1] - 2026-03-17

### Changed
- **Matching bonus constant** — extracted magic number `5` into named constant `CONTEXT_BONUS` in `volunteer-matching.ts` for clarity

## [0.6.0] - 2026-03-17

### Added
- **Public volunteer identity page** (`/v/[userId]`) — SEO-optimized profile showing verified credentials, total volunteer hours, distinct org count, tenure badge, and reliability score; respects visibility settings (PUBLIC only on internet)
- **OG share card** (`/api/share-card/[userId]`) — 1200×630 social share image with Fraunces display font, forest green header, and sand stat boxes; generic fallback for non-public profiles
- **Volunteer identity panel** on the application screener page — org staff see a volunteer's credentials, hours, and reliability score inline when reviewing applications; respects ORGS_ONLY visibility (authenticated screeners see both PUBLIC and ORGS_ONLY profiles)
- **`computeTenure()`** domain function — calculates 1YR/3YR/5YR tenure level from earliest activity record
- **`computeReliabilityScore()`** domain function — 0–100 score (40% attendance, 30% credentials, 20% tenure, 10% recency); returns null when no past shifts exist
- **Matching engine context bonuses** — +5 for availability alignment, +5 for verified credential match (additive tiebreakers; capped at 100, don't affect PERFECT/PARTIAL classification)
- **Tenure credential types** — `TENURE_1YR`, `TENURE_3YR`, `TENURE_5YR` enum values added for system-issued milestone badges
- **`VolunteerInvitation` table** — tracks org-to-volunteer invitations with rate-limiting unique constraint (`orgId, volunteerId, opportunityId`)
- **Platform org** seeded (`slug: platform`) as the issuer for system-level tenure credentials
- **`getAttendedShiftsForUser` + `getSignupsForReliability`** repo functions for computing volunteer hours and reliability input data
- **`getOrgVisibleProfile`** service function — identical to `getPublicProfile` but also serves ORGS_ONLY profiles for authenticated org screeners

### Fixed
- **Reliability denominator** — CONFIRMED (upcoming) signups excluded from attendance rate; only past ATTENDED + NO_SHOW shifts count, preventing active volunteers with future commitments from appearing unreliable
- **ORGS_ONLY visibility gap** — volunteers who set visibility to ORGS_ONLY now correctly appear in the org screener identity panel (previously showed nothing)

## [0.5.2] - 2026-03-17

### Added
- **ESG Report PDF Export** — corporate admins can now download a branded PDF of the ESG Volunteer Impact Report with company header, summary stats, and per-organization breakdown table styled with the VolunteerReady design system
- **PDF export button** on the corporate team dashboard (`/app/company/[companyId]/team`) next to the existing CSV export
- **Bundled Fraunces + Geist fonts** for server-side PDF rendering (Vercel-compatible, no runtime font fetches)
- **Corporate company seed data** — Acme Corporation (PRO plan) with OWNER/ADMIN members and two linked nonprofits for local QA testing

### Fixed
- **AI slop removal** — replaced blacklisted 3-column icon-in-colored-circle feature grid on homepage with left-aligned stacked list per DESIGN.md
- **Touch targets** — footer links, "Learn more" buttons, and logo links in header/footer now meet 44px minimum per DESIGN.md
- **Unused type property** — removed dead `companyId` from `SessionExt` in PDF export route

## [0.5.0] - 2026-03-16

### Added
- **Full public site rewrite** — every marketing page now sells the complete platform (matching, background checks, portable credentials, shift scheduling, ESG reporting) instead of just early features
- **"For Employers" landing page** (`/for-employers`) — corporate buyers can now see ESG reporting, employee volunteering, nonprofit partnerships, and background check features at a glance
- **"Security & Compliance" page** (`/security`) — encryption, FCRA compliance, multi-tenant isolation, RBAC, audit logging, and data portability — all in one place for procurement teams
- **Shared marketing components** — `PublicHero`, `CTABanner`, `FadeInOnScroll`, and `TrackedLink` give all public pages a consistent, polished look
- **Live platform stats on homepage** — real aggregate counts (organizations, credentials, shifts, volunteers) with ISR (1-hour revalidation) and graceful fallback when the database is unavailable
- **Pricing comparison table** — 11-row feature comparison across Free / Starter / Pro tiers, powered by the same `getPlanLimits()` data the app uses
- **CTA click tracking** — every marketing page link is tracked via Vercel Analytics for conversion insights
- **Scroll-triggered animations** — subtle fade-in effects that respect `prefers-reduced-motion`
- **Per-page SEO metadata** — Open Graph tags on every public page for better social sharing
- **Design system** — `DESIGN.md` defines the Organic/Natural aesthetic, Fraunces + Geist typography, warm color palette, spacing, motion, and an AI slop blacklist

### Changed
- Rewrote homepage, for-volunteers, for-nonprofits, pricing, how-it-works, and about pages with specific, active-voice copy
- Removed SVG blob decorations from all pages — the design system blacklists generic AI aesthetic patterns
- How-it-works now walks three audiences through their journey (volunteers, nonprofits, and employers)
- About page shows "What we've built so far" milestones so visitors see a mature, shipping product
- Added "Pricing" to the main navigation header
- Footer now includes For Employers column, plus Pricing and Security links

## [0.4.0] - 2026-03-16

### Added
- **Corporate ESG reporting dashboard** — see aggregate volunteer impact across all linked nonprofits: employees active, organizations supported, shifts completed, total hours, and verified credentials with a per-org breakdown table at `/app/company/[companyId]/team`
- **CSV export** — download the full ESG report as a CSV file, with formula injection defense built in
- **PRO plan gate** — ESG features require a PRO company plan; FREE plan users see an upgrade prompt with a direct link to billing
- **Date range filtering** — narrow the report to a specific time window with from/to date inputs
- **Credential-only orgs included** — nonprofits where employees hold verified credentials but haven't attended shifts still appear in the report
- **Cross-org employee deduplication** — the "Employees Active" count correctly handles employees who volunteer at multiple linked nonprofits
- **ESG Report sidebar link** — quick access to the ESG dashboard from the company navigation
- **`companyPlanTierProcedure`** — new tRPC middleware factory for company-context plan enforcement (mirrors org-context `planTierProcedure`)
- **22 domain unit tests** covering report computation, CSV formatting, formula injection defense, and input validation

### For contributors
- `esg-report.ts` domain module: `ESGOrgRow`, `ESGReportSummary` types, `computeESGSummary()`, `escapeCsvField()`, `formatESGCsv()`, `esgReportInputSchema`
- `companyRepo.ts`: 4 new functions — `getCompanyPlanTier`, `getESGShiftAggregates` (5-table raw SQL join), `getESGCredentialCounts`, `getESGDistinctEmployeeCount`
- `employerReportService.ts`: `generateESGReport()` (parallel queries via `Promise.all`, bidirectional merge, audit log with await+catch), `generateESGCsvExport()`
- `esg-report` tRPC router with `getSummary` procedure gated on `companyPlanTierProcedure('PRO')`
- CSV route handler with inline auth (membership + ADMIN role + PRO plan tier)
- P2 TODO added for ESG report integration tests (raw SQL queries)

## [0.3.0] - 2026-03-17

### Added
- **Portable credential sharing** — volunteers can generate time-limited share links for their verified credentials. Org staff claim the link to import the credential without re-verification
- **Credential wallet** on the volunteer profile page — tabbed UI (Profile + Credentials) with share link generation, copy-to-clipboard, token expiry countdown, and revoke functionality
- **Credential claim page** at `/credentials/claim/[token]` — public page showing credential type, issuing org, and expiry with a one-click claim button for staff
- **"Bring my credentials" checkbox** on the volunteer apply form — auto-shares all verified credentials with the org at application time (volunteer opt-in)
- **Credential request from staff** — application detail page shows how many verified credentials a volunteer has at other orgs, with a button to send an email asking the volunteer to share
- **Shared token utility** (`src/server/lib/tokens.ts`) — DRY refactor of token generation and SHA-256 hashing used across invitations, status tokens, and credential share tokens
- **Claim notification email** — volunteers receive an email when their shared credential is claimed by an org (fire-and-forget, outside transaction)
- **Credential sharing request email** — staff can ask volunteers to share credentials via email with a direct link to their profile

### Fixed
- Radix UI hydration mismatch on the account dropdown — deferred DropdownMenu rendering to client-only to eliminate SSR/client ID mismatches

### For contributors
- `CredentialShareToken` model with SHA-256 hashed token storage, P2002 collision retry, and optimistic lock on claim
- `ShareTokenStatus` enum: ACTIVE → CLAIMED / EXPIRED
- `credential-sharing.ts` domain module: `canShareCredential()`, `canClaimToken()` (6 guards), `computeTokenExpiry()`, `tokenDaysRemaining()`
- `credentialShareService.ts`: `generateShareToken()`, `claimShareToken()`, `revokeShareToken()`, `shareAllOnApply()`, `requestCredentialSharing()`
- `credentialSharing` tRPC router: generate, listMyTokens, revoke (protected); getTokenInfo (public); claim, externalCredentialCount, requestSharing (staff)
- 23 domain unit tests for credential sharing logic
- New shadcn/ui components: Tabs, Checkbox
- Seed data extended with 3 share token scenarios (claimed, active, expired) and provenance credential

## [0.2.3] - 2026-03-16

### Added
- **FCRA adverse action workflow** — staff can now send pre-adverse notices, wait the required 5-day period, and finalize adverse actions for CONSIDER background check results. Volunteers receive legally-compliant emails with their FCRA rights and Checkr contact info
- **FCRA action buttons** on the background check table — one-click Pre-Adverse Notice, Finalize Adverse Action, and Issue Credential buttons appear on CONSIDER rows based on the current FCRA state
- **Checkr token encryption** — OAuth access tokens are now encrypted at rest using AES-256-GCM. Existing plaintext tokens are decrypted transparently (zero-downtime migration)
- **Shared email client** — all email sending now uses a single lazy-initialized Resend instance, fixing build-time errors when the API key isn't configured

### Fixed
- Concurrent FCRA actions can no longer send duplicate legally-significant emails — all status transitions use atomic database guards

### For contributors
- `FcraStatus` state machine: NONE → PRE_ADVERSE_SENT → ADVERSE_ACTION_SENT / RESOLVED (see `src/server/domain/background-check.ts`)
- Encryption utilities: `encrypt()`, `decrypt()`, `tryDecrypt()` in `src/server/lib/crypto.ts`
- New env var required: `CHECKR_TOKEN_ENCRYPTION_KEY` (64 hex chars / 32 bytes)

## [0.2.2] - 2026-03-16

### Fixed
- `handleConnect()` in `CheckrConnectCard` now shows an error toast when `getCheckrOAuthUrl` fails (e.g. `CHECKR_CLIENT_ID` not configured) instead of silently doing nothing
- Checkr webhook now returns 400 (not 500) when `CHECKR_CLIENT_SECRET` env var is missing — `clientSecret` getter now throws `CheckrSignatureError` so the webhook error handler routes it correctly

## [0.2.1] - 2026-03-15

### Added
- **Checkr Partner API background check integration** — nonprofit staff can initiate criminal background checks on volunteers directly from `/app/credentials`
- **Per-org Checkr OAuth connect flow** — org admins connect their Checkr account via Partner OAuth; `checkrAccessToken` + `checkrAccountId` stored on `Organization`
- **`/api/checkr/oauth/callback`** — OAuth callback route with CSRF protection (state = orgId validated against authenticated session)
- **`/api/checkr/webhook`** — Checkr webhook handler with four-way error routing: bad signature → 400, duplicate event → 200, unknown reportId → 500 (retry), other → 500
- **`BackgroundCheckRequest` model** — tracks provider, volunteer, status, and sanitized webhook payload; `externalId` (Checkr report ID) is `@unique` for idempotency
- **`CheckrWebhookEvent` model** — idempotency table for webhook deduplication (mirrors `StripeWebhookEvent`)
- **Background check status machine** — `PENDING → COMPLETE | CONSIDER | FAILED | CANCELLED`; `COMPLETE` auto-issues `VolunteerCredential(BACKGROUND_CHECK, VERIFIED)`
- **`backgroundChecks` tRPC router** — `initiate` (PRO plan + STAFF), `listByOrg` (STAFF), `cancel` (STAFF), `getCheckrOAuthUrl` (ADMIN), `getCheckrStatus` (STAFF), `disconnectCheckr` (ADMIN)
- **`CheckrConnectCard` component** — shows connection status, Account ID, Connect/Disconnect buttons in credentials settings
- **`BackgroundCheckRequestsTable`** — lists org's background checks with status badges; Cancel action for PENDING checks
- **`InitiateBackgroundCheckDialog`** — two-step PII form (volunteer selector + firstName/lastName/email/dob/SSN); SSN field is `type="password"` with `autocomplete="off"`, never stored in DB
- **`canBackgroundChecks` plan limit** — `PRO` only; `FREE`/`STARTER` see upgrade tooltip on disabled button
- **`sanitizeCheckrPayload`** — strips known PII fields (ssn, dob, mother_maiden_name, etc.) before storing webhook payload in DB
- **FCRA adverse action notices** added to TODOS.md [P1] with full legal context
- **Checkr OAuth token encryption** added to TODOS.md [P2] (tokens currently stored plaintext)
- gstack developer skills checked into `.claude/skills/gstack`

### Changed
- `BackgroundCheckAdapter` interface updated for Partner API: `initiateCheck` now requires per-org `accessToken` param; `parseActionableWebhookPayload` returns `accountId` for webhook routing
- Checkr adapter uses `CHECKR_CLIENT_ID`/`CHECKR_CLIENT_SECRET` (Partner API) instead of `CHECKR_API_KEY`; webhook signatures verified with `client_secret` via `HMAC-SHA256` + `crypto.timingSafeEqual`
- `.env.example` updated to reflect Partner API env vars (`CHECKR_CLIENT_ID`, `CHECKR_CLIENT_SECRET`, `CHECKR_DEFAULT_PACKAGE`)
- `roleRank` exported from `src/server/trpc/init.ts` for use in router middleware

## [0.2.0] - 2026-03-14

### Added
- **Employer accounts** — `CompanyAccount` with role-based membership (OWNER/ADMIN/MEMBER), company creation flow, CompanySwitcher, and sidebar nav
- **Company–nonprofit linking** — companies can sponsor nonprofits via `CompanyNonprofitLink`; link/unlink from company dashboard
- **Company invitations** — email-based invite flow with SHA-256 token hashing, 48-hour expiry, email ownership verification, and concurrent-accept safety
- **Stripe billing integration** — Checkout sessions and Billing Portal for nonprofit plan upgrades (FREE/STARTER/PRO)
- **Stripe webhook handler** — idempotent event processing via `StripeWebhookEvent` unique constraint; 3-way error routing (400 bad sig, 200 duplicate, 500 retry)
- **Plan tier enforcement** — `planTierProcedure` factory gates tRPC procedures by subscription tier; `getPlanLimits` / `assertPlanAtLeast` pure domain functions
- **Public `/pricing` page** — nonprofit tier cards with feature limits derived from domain layer
- **`/app/billing`** — nonprofit billing management: current plan badge, trial countdown, Stripe Portal link
- **`/app/company`** — company dashboard with linked nonprofits list and team member invitations
- **`/invite/company/[token]`** — public company invite acceptance route
- New Prisma models: `CompanyAccount`, `CompanyMember`, `CompanyInvitation`, `CompanyNonprofitLink`, `StripeWebhookEvent`
- Billing fields on `Organization`: `planTier`, `stripeCustomerId`, `stripeSubscriptionId`, `trialEndsAt`
- `currentCompanyId` on `Session` (mirrors `currentOrgId` pattern)
- `companyId` on `AuditLog` for queryable company audit history

### Fixed
- NextAuth v4 database sessions do not pass `sessionToken` to the session callback — added `cookies()` fallback in `auth.ts` and DB-query fallback in `createTRPCContext` so `orgId`/`companyId` resolve correctly on all request types
- Concurrent invite acceptance race: P2002 on `CompanyMember(companyId, userId)` now returns `{ alreadyMember: true }` instead of surfacing a 500
- `createBillingPortalSession` "no Stripe customer" condition now throws `TRPCError BAD_REQUEST` instead of a plain `Error` that leaked raw message to clients
- Invite email body expiry string now uses `INVITE_EXPIRY_HOURS` constant instead of hardcoded `"48 hours"`
- Volunteer matching tests updated to reflect exact-ID semantics (skill matching uses Set membership on CUIDs, not case-insensitive name comparison)

## [0.1.0] - 2026-03-13

Initial release: volunteer screening, opportunity management, volunteer profiles, skill catalog, matching engine foundation.
