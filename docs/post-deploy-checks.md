# Post-deploy checks

Claims that **cannot be tested before they ship**, and how to check each one
after a deploy.

This file exists because the alternative is a green test suite that quietly
claims more than it proves. Every entry here was considered for automation
first and moved here only because no local harness can reach it.

## Why some claims cannot be tested locally

`playwright.config.ts` boots **one long-lived `pnpm dev` server**. Every e2e
therefore runs one build against itself. There is no way locally to produce the
situation this app's version prompt exists for — an **old client bundle talking
to a new deployed server** — because there is only ever one build.

An e2e can intercept `/api/version` and prove the *render* path. It cannot
prove that a real deploy is detected, or that pressing `Reload` lands the user
on the new build. Those are properties of Vercel's routing, Next's asset
hashing and the service worker's caching, none of which the dev server models.

## The version update prompt

Shipped across v0.41.12.0 – v0.41.14.0. Three claims, in the order they fail.

### 1. `/api/version` is not cached in production

```
curl -si https://volunteerready.org/api/version | grep -i 'cache-control\|age\|x-vercel-cache'
```

**Expect:** `cache-control: no-store`, no `age` header, and either no
`x-vercel-cache` or `MISS`. Run it twice a few seconds apart and confirm the
response is regenerated rather than served from an edge cache.

**Why this one is first:** it is the failure that disables the whole feature
while looking perfectly healthy. A cached response returns a stale `buildId`
forever, so the comparison always matches, the prompt never fires, and nothing
errors anywhere. That is byte-for-byte how the banner this feature replaced
stayed dead for eight releases. `scripts/version-route-gate.test.ts` guards the
route's source, but it cannot see a CDN rule, a `vercel.json` edit, or a
platform default change.

### 2. `buildId` is a real commit SHA in production, not the semver fallback

```
curl -s https://volunteerready.org/api/version
```

**Expect:** `buildId` is a 40-character hex SHA and **differs** from `version`.

If `buildId` equals `version` (e.g. both `0.41.14.0`), the build did not
receive `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA` and has silently fallen back to the
semver. The feature still works, but it has quietly lost rollback and
preview-promote detection — the entire reason T0 moved identity off the semver.

Compare the SHA against the deployment's commit in the Vercel dashboard.

### 3. `Reload` lands the user on the new build

**The claim no automated check can make**, and the reason this file exists.

1. Open `/app` as a staff user and leave the tab open.
2. Deploy a release with `RELEASE_SEVERITY = 'notice'`.
3. Return to the tab. Within five minutes of it becoming visible, the strip
   should appear.
4. Press `Reload`.
5. Confirm the strip does **not** come back, and that the account menu's
   version reads the new release.

**If the strip returns after reloading**, the reload landed on a stale cached
shell. That is the loop the guard in `use-app-update-check.ts` exists for: it
suppresses the repeat prompt and logs
`[app-update-check] reload did not change the running build` to Sentry — so
check Sentry rather than assuming step 5 passed. The root cause would be
`public/sw.js`, whose cache version is a frozen literal; that is tracked
separately in `docs/TODOS.md` and deliberately out of scope here.

### What is already covered automatically — do not re-check by hand

- The strip's gates, copy, latch and layout — `e2e/app-update-prompt.spec.ts`
  (named `(mocked /api/version)` precisely so nobody mistakes it for step 3).
- No prompt on a first visit — `e2e/public-pages.spec.ts`, an honest
  reproduction, since a fresh browser context genuinely is the first-visit path.
- Public pages issue zero `/api/version` requests — same spec.
- The route's cacheability directives, import list and build-id provenance —
  `scripts/version-route-gate.test.ts`.

## The credential expiry notice

Shipped in v0.42.0.0. Checked **the morning after the first nightly run**, not
at deploy time — the job runs at 03:00 UTC and there is nothing to look at
until it has.

This one earns a place here for a different reason than the version prompt. It
is not that no harness can reach it; it is that **its first production run is
unlike every run after it**. On night one the entire backlog is due at once —
every credential already inside the 30-day window, across every org, none of
them stamped. Fixtures cannot reproduce that shape, and the failure it produces
is silent: the job reports success, staff simply never hear about the orgs that
fell past the cap.

It also sends real email and writes irreversible `notifiedAt` stamps, so a bad
night is not something you can re-run your way out of. That is what
`pnpm credentials:reset-notice` is for, and step 3 is how you find out you need it.

### 1. The run finished, and finished cleanly

Open `/app/admin/health` (or query `CronJobRun` for `expire-credentials`).

**Expect:** a SUCCESS row for the 03:00 UTC run whose `resultSummary` carries
`credentialsScanned`, `credentialsNotified`, `orgsProcessed` and
`noticeEmailsSent`.

**A FAILURE row has no `resultSummary` at all.** `withCronAuth` writes
`resultSummary` only on the success path; the failure path records `error` and
nothing else. That is exactly why the route builds the partial summary before
rethrowing and embeds it in the error *message* — so on a FAILURE row, read the
`error` string, not the empty summary column. It names which of the four
branches threw and carries what the other three actually did.

Read it before re-running anything. The notifier's `notifiedAt` stamps are not
replayable, and that string is the only record of what the failed run had
already consumed.

### 2. The org cap did not silently absorb the backlog

**Expect:** `orgCapReached` is `false`.

Read the flag precisely: it is `orgIds.length >= CREDENTIAL_EXPIRY_NOTICE_ORG_CAP`
(50) against a query already limited to 50, so it means **"the page came back
full"** — not "orgs were deferred". An exactly-50-org night with nothing left
over sets it too. It is a "look closer" signal, not a finding.

When it is true, the way to tell the two apart is the next night: if
`orgCapReached` is false and `orgsProcessed` is small, the backlog drained and
the 50 was the whole of it. If it stays true for several nights running, orgs
really are being deferred and the cap needs raising for a few runs. Deferral
itself is the design working — a bundle is served whole or waits, never
truncated — but on night one it can mean a long tail.

Also check `orgsWithNoRecipients` is 0. A non-zero value is orgs with no OWNER
or ADMIN — they are excluded at the query rather than starving the queue, but
each one is a real org whose expiring credentials nobody is being told about.

`credentialsNotified + credentialsUnresolved === credentialsScanned` always
holds; the summary is built so it does. If it ever does not, the arithmetic is
wrong somewhere and no other number in the row can be trusted.

### 3. The email actually arrived, and says the right org

**The claim no automated check can make.**

1. Pick one org from the run and one OWNER or ADMIN on it.
2. Confirm they received the summary email, and that the in-app bell shows the
   matching notification.
3. Confirm the volunteer names, credential types and day counts in the email
   match that org — not another org the same person is staff at.
4. Confirm `noticeEmailsFailed` is 0. A non-zero value means `sendEmail`
   returned false (Resend rejection, 429, bounce-suppressed address); those
   orgs are deliberately left unstamped and retried tomorrow.

**If a batch was stamped but nobody received anything** — a Resend outage, a
broken template — the credentials are now silent for the rest of their cycle.
Recover with a dry run first, always:

```
pnpm credentials:reset-notice --org <slug> --since <ISO of the run>
pnpm credentials:reset-notice --org <slug> --since <ISO of the run> --yes
```

`--audit-run <auditLogId>` targets exactly one run's stamps instead, which is
the narrower and usually better choice when you have the audit row to hand.

### What is already covered automatically — do not re-check by hand

- Window arithmetic, per-cycle idempotency, the stamp predicate and the notice
  copy — `src/server/domain/credential-expiry.test.ts` and
  `credential-expiry.copy.test.ts`, run under `TZ=America/Los_Angeles` so DST
  divergence is exercised rather than hidden by a UTC runner
  (`credential-expiry.tz-gate.test.ts` pins that).
- Org grouping, the cap, pacing, and that a failed send leaves the org
  unstamped — `credential-expiry-notice-service.test.ts`.
- The queries, including the suspended-org and no-recipient exclusions, against
  real Postgres — `credentialExpiryNotice.integration.test.ts`.
- The route's `allSettled` behaviour, shared clock and partial summary —
  `src/app/api/cron/expire-credentials/__tests__/route.test.ts`.
- Every rail on the reset script, including the `--dry-run --yes` refusal —
  `scripts/reset-credential-expiry-notice.test.ts`.

## Production migrations over the direct connection

Shipped in v0.43.1.0. No local harness has Neon's PgBouncer pooler or
Vercel's production environment variables, so both claims can only be checked
against a real production deploy.

### 1. `DATABASE_URL_UNPOOLED` is set for Production, and is the direct host

The production build now refuses to start without it, so check before the
first deploy of v0.43.1.0, not after it fails. In the Vercel dashboard
(Project → Settings → Environment Variables), `DATABASE_URL_UNPOOLED` must be
scoped to **Production** and its host must **not** contain `-pooler`. The Neon
integration normally provisions it. If it is missing, the deploy fails at
install (`prisma generate`) with `DATABASE_URL_UNPOOLED is not set`, which is
the intended failure: the alternative is migrating through the pooler, which
is what caused the P1002 outage.

### 2. The deploy log shows migrations running and releasing the lock

In the production build log, `Production build: running prisma migrate
deploy...` is followed by `No pending migrations to apply.` (or the applied
list) and the build continues to `next build`. A `migration lock busy (P1002),
retrying` line on its own is fine: another production build was migrating at
the same moment. Three of them followed by a failed build means a lock is
held by something that is not a build. On the production database:

```sql
SELECT pid, application_name, state, backend_start
FROM pg_locks JOIN pg_stat_activity USING (pid)
WHERE locktype = 'advisory' AND objid = 72707369;
```

`72707369` is the lock id Prisma printed in the v0.43.0.0 failures. Terminate
the holder (`SELECT pg_terminate_backend(<pid>);`) only once it is confirmed
not to be a migration that is still running.

### What is already covered automatically — do not re-check by hand

Which URL the CLI picks, the refusal when `DATABASE_URL` and the direct URL
name different databases, and the production refusal of a missing or pooled
URL are all unit-tested in `scripts/cli-database-url.test.ts`. The retry loop
was exercised against a stubbed `pnpm` while this shipped: it retries only
`Error: P1002`, at most three times, and fails immediately on anything else.

## Sentry source maps after the `brace-expansion` raise

Shipped in v0.43.3.0. The `brace-expansion` override moved from 5.0.9 to
5.0.12, and that package sits under `@sentry/bundler-plugin-core` (through
`glob` and `minimatch`), which finds the source map files to upload during
`next build`. If the new version expands a file pattern differently, fewer
files match and the build still passes. CI does not set `SENTRY_AUTH_TOKEN`,
so no pull request check runs the upload.

### 1. The production build log shows a normal upload

In the build log of the first production deploy of v0.43.3.0, the Sentry
plugin should report uploading source maps, with a file count close to the
previous production deploy's. A `Didn't find any matching sources for debug
ID upload` line means the patterns matched nothing. `next.config.ts` sets
`silent: !process.env.CI`, so if the log has no Sentry lines at all, check
the release's uploaded source maps in Sentry instead.

### 2. A new production error shows original source

Open the next production issue in Sentry. **Expect:** stack frames that name
files under `src/`, not minified chunk names. Minified frames on a new release
mean the upload missed files, even if the build log looked fine.

### What is already covered automatically — do not re-check by hand

The override's range and the installed version are pinned by
`scripts/pnpm-overrides.test.ts`, and the CI `Security advisories` job runs
`pnpm audit`. Neither runs the Sentry upload.

## Sentry after the `@sentry/nextjs` 11 upgrade

Shipped in v0.43.7.0. Sentry 11 replaced the upload tooling (`@sentry/cli` and
`@sentry/bundler-plugin-core` gave way to `@sentry/bundler-plugins`, which
loads the `sentry` CLI package in-process) and changed what each runtime
collects. CI does not set `SENTRY_AUTH_TOKEN`, and no local harness sends to
Sentry, so all six checks below need a production deploy.

### 1. The production build log shows a normal upload

Same check as the `brace-expansion` section above: the first production build
of v0.43.7.0 should report a source-map upload with a file count close to the
previous deploy's. A missing upload or a `Didn't find any matching sources`
line means the new plugin is not uploading.

### 2. A new production error shows original source

**Expect:** stack frames naming files under `src/`, not minified chunk names.

### 3. Server, edge and browser events all arrive

Over the first day, Sentry should receive at least one event from each
runtime. Browser events come through the `/monitoring` tunnel. A runtime
going quiet that sent events before the upgrade means its init did not run.

### 4. Server events carry no cookies or client IP

Open any server or edge error event from the new release. **Expect:** no
`request.cookies`, no `Cookie` or `Authorization` header, and IP-bearing
headers such as `x-forwarded-for` shown as `[Filtered]`. Then open a trace and
check the span volume against the Sentry quota: v11 streams spans, and the
browser still samples every page view.

### 5. No secret token reaches Sentry from a URL

After the URL-scrubbing follow-up ships, open a page whose URL carries a token
(an expired invite link, `/invite/<anything>`, is enough) and trigger a
browser error from the console: `setTimeout(() => { throw new Error('url scrub check') })`.
**Expect:** the event's URL, breadcrumbs and transaction show
`/invite/[Filtered]`, and no session replay exists for that page. Then search
Sentry's traces for `/invite/` and `token=`: span names and `url.full`,
`http.target` and `sentry.segment.name` attributes should show `[Filtered]`,
never a token, and no `http.request.header.next-router-state-tree` value.

For the server side, open any server error from a token route (or from
`/apply/status?token=`). **Expect:** `contexts.nextjs.request_path`, the
request URL and the `next-url` header show `[Filtered]`, and
`next-router-state-tree` / `x-now-route-matches` are `[Filtered]` or absent.
A raw token anywhere means a path the scrubber does not cover.

### 6. Every Vercel cron has a Sentry monitor with check-ins

After the cron-monitoring follow-up ships, open **Crons** in Sentry. Each
monitor is created by its job's first run after the deploy, so wait until
every schedule in `vercel.json` has fired once (the weekly ones take up to a
week). **Expect:** one monitor per job (8), named after the job
(`shift-reminders`, `expire-credentials`, …), each with an `ok` check-in for
every run Vercel's cron log shows. A missing monitor means that job's runs are
not reaching `withCronAuth`'s check-in; an `error` check-in matches a
`FAILURE` row in `CronJobRun`. Also check the monitor count against the
Sentry plan's monitor allowance.

### What is already covered automatically — do not re-check by hand

`scripts/sentry-data-collection.test.ts` pins the server and edge
`dataCollection` options, the `beforeSend` scrubbing and the `beforeSendSpan`
URL scrubbing as passed to `Sentry.init`; `src/instrumentation-client.test.ts`
pins the browser's scrubbers and the no-replay-on-secret-URL rule;
`src/lib/sentry-url-scrub.test.ts` covers the patterns. For check 6,
`src/server/lib/cron-auth.test.ts` pins that a refused request sends no
check-in and an authenticated one runs inside its monitor with the
`vercel.json` schedule, `scripts/cron-monitor-schedules.test.ts` matches every
cron route's job name to a `vercel.json` entry, and
`scripts/next-config-sentry.test.ts` keeps automatic Vercel cron monitoring
and the `webpack` block out of `next.config.ts`. None of them can see what the
SDK actually sends.

## Email sends after the v0.43.4.0 dependency bump

Shipped in v0.43.4.0. Every email the app sends goes through `sendEmail()` in
`src/server/lib/email.ts`, which calls Resend, and `resend` moved from 6.29.0
to 6.32.0. CI sets no `RESEND_API_KEY` and tests must never drive
`/api/auth/signin/email`, so no check before deploy makes a real send.

`nodemailer` (10.0.12 to 10.0.14) is not on the send path. `src/server/auth.ts`
gives `EmailProvider` its own `sendVerificationRequest`, so next-auth loads
`nodemailer` but never calls it. next-auth 4.24.15 declares an optional
`nodemailer` `^7.0.7` peer, and the app was already on 10.x before this release.

### 1. A magic link arrives and signs you in

Request a link at `/login` with an address you can read. **Expect:** the email
arrives and the link signs you in. If it does not, search the Vercel runtime
logs for `[sendEmail] Resend rejected the send` or `Failed to send magic link
email`.

### 2. New `SENT` rows still carry a Resend id

```sql
SELECT "createdAt", "subject", "resendId"
FROM "EmailEvent"
WHERE "eventType" = 'SENT' AND "createdAt" > '<deploy time>'
ORDER BY "createdAt" DESC
LIMIT 10;
```

**Expect:** a row for the step 1 email, and no null `resendId` on any row.
`sendEmail` reads the id from `result.data.id`, so a null there means the
client's response no longer has the shape the code reads. Compare against the
Resend dashboard before trusting any count built on these rows.

Also add one new volunteer from `/app/volunteers` and confirm the toast says
"We let them know by email." That notice is sent inside `waitUntil` from
`@vercel/functions` (3.9.9 to 3.9.11), as are the background-check disclosure
email and the bulk CSV import job. A row for the magic link but none for this
add points at `waitUntil`, not Resend.

### What is already covered automatically — do not re-check by hand

Unit tests mock both the Resend client and `waitUntil`, so they prove the
callers, not the sends. Checked while this shipped: the `@vercel/functions`
changelog lists only `@vercel/oidc` dependency updates for 3.9.10 and 3.9.11,
and the package's root entry, which is all the app imports, does not load
`@vercel/oidc`. The new `@vercel/oidc` 4.0.0 major is reachable only through
the `@vercel/functions/oidc` subpath, which nothing in `src/` or `scripts/`
uses.

## Stripe calls and webhooks after the `stripe` 23 upgrade

Shipped in v0.43.6.0. `stripe` moved from 22.6.2 to 23.0.0, and `getStripe()`
in `src/server/services/billingService.ts` now pins API version
`2026-09-30.endive` (it was `2026-08-26.dahlia`). That pin sets the version of
the calls the app makes to Stripe: creating customers, checkout sessions and
billing portal sessions, and listing events for reconciliation. It does not set
the version of the webhooks Stripe sends back.

`stripe` 23.1.0 moved the pin to `2026-10-28.endive`, and 23.2.0 to
`2026-11-18.endive`: monthly releases in the same `endive` family (additive
only). Re-run check 1 below after the deploy
that carries it; check 2 is unaffected because webhook payloads follow the
endpoint's version. Tests mock the Stripe client or
sign payloads offline, so nothing before deploy talks to Stripe.

### 1. Checkout and the billing portal open in test mode

On a deployment whose `STRIPE_SECRET_KEY` is a test-mode key (`sk_test_...`),
sign in as an org OWNER and open `/app/billing`.

1. Press `Upgrade to Starter` (or `Upgrade to Pro`). **Expect:** a redirect to
   Stripe Checkout. Pay with a Stripe test card and confirm you land back on
   `/app/billing` with the "Plan upgraded successfully!" toast.
2. Press `Manage subscription`. **Expect:** the Stripe billing portal opens and
   its return link brings you back to `/app/billing`.

A "Failed to open checkout" or "Failed to open billing portal" toast means
Stripe refused the call. Check the Vercel runtime logs or Sentry for the
Stripe error, which names the parameter it rejected.

### 2. A subscription webhook returns 200 and updates the plan tier

Stripe sends each webhook at the API version set on the webhook endpoint in
the Stripe dashboard, not at the version the SDK pins. Upgrading the SDK does
not change what arrives, but the code now reads those payloads through the
23.0.0 types, so confirm a real one still parses.

1. In the Stripe dashboard, open the endpoint that points at
   `/api/stripe/webhook` and **write down its API version** in the PR or the
   deploy notes. A later change to that setting changes the payload shape, and
   this check should be repeated then.
2. After the first `customer.subscription.created`, `.updated` or `.deleted`
   delivery following the deploy (step 1 produces one in test mode, if that
   deployment has a test-mode endpoint), the endpoint's delivery log should
   show a 200 response.
3. Confirm it was recorded at the version you wrote down:

```sql
SELECT "stripeId", "type", "processedAt", "payload"->>'api_version' AS api_version
FROM "StripeWebhookEvent"
WHERE "type" LIKE 'customer.subscription.%' AND "processedAt" > '<deploy time>'
ORDER BY "processedAt" DESC
LIMIT 10;
```

4. **Expect:** the org's `/app/billing` badge shows the new plan, and an
   `AuditLog` row with action `PLAN_UPDATED` (or `PLAN_DOWNGRADED` for a
   deletion) carries that `stripeEventId` in its `metadata`.

A 400 means the signature check failed: compare `STRIPE_WEBHOOK_SECRET` with
the endpoint's signing secret. Each one logs `[stripe-webhook] Rejected a
request whose signature did not verify`. A 500 from a price the app cannot map
logs `[billing] unknown-stripe-price <price> on event <id>` on every delivery,
and for events under an hour old the platform admins get a "[Billing] Stripe
price not recognised by the app" email naming the price and the customer. A 500 means processing threw; search the Vercel
runtime logs for `[stripe-webhook] Unhandled error`. Stripe retries a 500, so
the event is not lost, but the plan tier stays stale until it succeeds.

### What is already covered automatically — do not re-check by hand

`src/app/api/stripe/webhook/__tests__/route.signature.test.ts` runs the real
route, the real billing service and the real `stripe` 23 library against
payloads signed offline. It proves a correctly signed event is accepted and
recorded, and that a tampered body, a wrong secret, a stale timestamp, a
missing signature or an unset `STRIPE_WEBHOOK_SECRET` each get a 400 with
nothing recorded. It makes no network call, so it cannot show that Stripe
accepts the new API version or what version the endpoint sends.
`route.test.ts` and `src/server/services/__tests__/billingService.test.ts`
mock Stripe entirely.


## Plan tiers after the billing-correctness fix

Shipped in v0.43.8.0. Every `customer.subscription.*` event for a known org or
company now lists the customer's subscriptions from Stripe and applies the best
paying one: `active`, `trialing` and `past_due` count, highest tier first, then
newest; none means FREE. Paying orgs no longer see checkout buttons: they
change plans in the Stripe billing portal, and checkout refuses an org that
already pays. Tests mock Stripe, so the real list call, the portal and a real
status sequence are only seen after deploy.

### 1. Three Stripe dashboard settings this now depends on

Check all three in **test and live mode**:

1. **Billing → Customer portal → Subscriptions → "Customers can switch
   plans"** is on, with the Starter and Pro prices listed, and **"Customers
   can cancel subscriptions"** is on. Without switching, a paying org has no
   way to change plans: the app no longer offers them a checkout. Without
   cancelling, an org stuck on an unpaid subscription cannot clear it to
   check out again.
2. **Developers → Webhooks → the endpoint for `/api/stripe/webhook`** sends
   `customer.subscription.paused` and `customer.subscription.resumed` as well
   as `.created`, `.updated` and `.deleted`. Without them a pause keeps the paid
   tier and a resume leaves the org on Free until some other subscription event
   arrives (the admin reconcile on `/app/admin/health` replays them too).
3. **Billing → Revenue recovery → "If all retries for a payment fail"** is set
   to cancel the subscription or mark it unpaid, not to leave it past due.
   `past_due` keeps the paid tier while Stripe retries the card; left past due
   forever, a card that never pays would keep the plan forever.

### 2. A test-mode checkout grants the plan once payment completes

On a deployment with a test-mode `STRIPE_SECRET_KEY`, run the checkout in
"Checkout and the billing portal open in test mode" above. **Expect:** the
webhook deliveries return 200, the `/app/billing` badge shows the new plan, the
upgrade buttons are gone and the page says to switch plans through Manage
subscription. The latest `PLAN_UPDATED` `AuditLog` row for the org has
`"subscriptionStatus": "active"` in its `metadata`. One upgrade email should
arrive. Two would mean Stripe's `created` and `updated` deliveries were
processed at the same moment, each seeing the org still on Free.

### 3. Switching plans in the portal keeps one subscription

Press `Manage subscription` and switch from Starter to Pro. **Expect:** the
badge shows Pro, and the Stripe customer still has exactly one active
subscription.

### 4. The billing page asks Stripe and still loads

`/app/billing` now asks Stripe which subscriptions could still bill, once per
minute at most per tab, for an org with a Stripe customer. With the test-mode
subscription from step 2 still active, open `/app/billing`. **Expect:** the
page loads, says "To switch plans, open Manage subscription." and shows no
Upgrade buttons, and the Vercel runtime logs have no
`[billing] Could not list subscriptions` line. That line means the Stripe call
failed and the page fell back to the stored subscription.

The guidance for unpaid, paused, incomplete and past-due subscriptions is
covered by `src/app/(app)/app/billing/page.test.tsx` (with the status query
mocked), and the status each subscription maps to by `getOrgBillingStatus`'s
tests in `billingService.test.ts` against a mocked Stripe.
Reproducing those statuses for real needs a Stripe test clock (a customer
created on a clock, a card such as `4000 0000 0000 0341` that fails renewals,
and the clock advanced past renewal); the dashboard's "Pause payment
collection" leaves the status `active`, so it does not show the paused copy.

### 5. A cancellation drops the plan and stays dropped

Cancel that subscription immediately from the Stripe dashboard. **Expect:** the
badge returns to Free and a `PLAN_DOWNGRADED` row has
`"subscriptionStatus": "none"`. Then run the platform admin reconcile on
`/app/admin/health` over the last hour. **Expect:** the badge is still Free.

A 500 on these deliveries with a Stripe error in the logs means the list call
failed; Stripe retries it, so the tier catches up once Stripe answers.

### What is already covered automatically — do not re-check by hand

`src/server/services/__tests__/billingService.test.ts` covers each status, a
stale event after a cancellation, two live subscriptions (a cancelled one
beside a paid one, a renewing lower tier beside a higher one, a same-tier
tie), the refused second checkout and the concurrent first-checkout race,
against a mocked Stripe. `orgStripeCustomerClaim.integration.test.ts` runs the
customer claim against Postgres, and `stripeCustomerLock.integration.test.ts`
shows two transactions for one customer never overlap.

## Session cookie and org context

Shipped in v0.44.0.0. Server code now reads exactly the session cookie NextAuth
signs in with (`sessionCookieName()` in `src/server/lib/session-cookie.ts`):
`__Secure-next-auth.session-token` when `NEXTAUTH_URL` is https, the plain
`next-auth.session-token` otherwise. Every local and CI run, e2e included, is
plain http, so only unit tests have exercised the https choice.

### 1. Staff keep their org after signing in on production

Right after the deploy, sign in on https://volunteerready.org as an org owner
and open `/app`, `/app/settings` and `/app/billing`.

**Expect:** the dashboard shows the org's stat cards, settings shows the org
profile form, and billing shows the plan. **If** they are signed in but every
org page is empty or refuses (FORBIDDEN), the server is reading the other
cookie: roll back, then compare `NEXTAUTH_URL` in the Vercel production
environment with the rule in `sessionCookieName()`.

### 2. A Checkr connect started before the deploy fails once

The connect flow's `state` changed format in this release. A connect begun on
the old build and finished on the new one comes back with
`?checkr_error=state_mismatch` ("Security check failed. Please try connecting
again."). **Expect:** starting the connect again succeeds. Nothing to fix; this
entry exists so a support report is not mistaken for a bug.

### 3. A survey link opens the survey on https

The survey email links to `/screening/feedback/start`, which sets a
`Secure` cookie on https. A link cannot be signed locally with the
production secret, so check the first real send: the
recipient lands on `/screening/feedback?org=…&type=…` (no `token` in the
address bar) and the form loads. **If** it shows "Invalid feedback link", the
cookie was not stored; check the response of the `/start` request for a
`set-cookie` header.

### What is already covered automatically — do not re-check by hand

`src/server/lib/session-cookie.test.ts` pins the cookie name for each
`NEXTAUTH_URL` shape and Next's cookie parsing; `org-context-membership.test.ts`
and `auth-session-org.test.ts` cover org context from the session row of the
signed-in user; `e2e/feedback-survey-link.spec.ts` runs the survey link, a
reload and the answer refill against the dev server.

## Screener templates after the platform-question repair

Shipped in v0.45.0.0. From v0.22.0.0 the platform org's 5 default questions were not marked as
templates, so production had none: every new org was created with no screener
questions until the next deploy's seed backfilled the hard-coded defaults, and
the reference-data boot guard failed on every cold start with a
unique-constraint error on `ScreenerQuestion (orgId, key)`. The fix is a
migration plus a repair in the boot guard and the deploy seed. All of it
depends on production data, so check it after the first production deploy.

### 1. The platform org's default questions are all templates

Read-only, against production. Only the 5 default keys count: the repair marks
nothing else, and a question added in the catalog editor is written as a
template directly.

```sql
SELECT
  count(*) FILTER (WHERE q."isTemplate")                  AS default_templates,
  count(*) FILTER (WHERE q."isTemplate" AND q."isActive") AS active_templates,
  count(*) FILTER (WHERE NOT q."isTemplate")              AS default_unmarked
FROM "ScreenerQuestion" q
JOIN "Organization" o ON o.id = q."orgId"
WHERE o.slug = 'platform'
  AND q.key IN ('age-18-plus', 'background-check-consent', 'availability',
                'prior-experience', 'why-volunteer');
```

**Expect:** `default_templates` is 5, `active_templates` is 5 and
`default_unmarked` is 0. The deploy log should show the migration
`20261004120000_mark_platform_questions_as_templates` applied. The repair only
sets `isTemplate`: if `active_templates` is below 5, or a prompt differs from
`DEFAULT_SCREENER_QUESTIONS`, new orgs get fewer or older questions, so look
over the 5 rows once.

After this deploy the platform admin catalog editor lists these 5 default
questions for the first time (they were invisible while unmarked). Deactivating
one there only lasts until the next deploy: the deploy seed's backfill re-adds
any of the 5 defaults an org is missing, from the hard-coded list.

### 2. The boot guard stops failing

Search the Vercel runtime logs from after the deploy for `Boot guard failed`.
**Expect:** none. Before the fix, every cold start logged it with
`ScreenerQuestion_orgId_key_key`. A failure now also reaches Sentry as an
exception, throttled to once per 10 minutes per instance; a report sent from a
cold start can be lost before it flushes, so the runtime logs are the reliable
signal.

### 3. The next new org gets its questions

The signal is Sentry: an org created with no questions now raises a warning,
"New org created with no default screener questions", naming the org.
**Expect:** none after the next signup. Counting the new org's
`ScreenerQuestion` rows also works (one per active template, 5 by default),
but only before the next deploy: every production build's seed backfills the
default questions into any org missing them, which would hide a broken signup.

### What is already covered automatically — do not re-check by hand

`src/server/repositories/platformTemplateQuestions.integration.test.ts`
recreates the pre-fix state against Postgres. It checks that the migration,
the boot guard's seed and the deploy seed each repair it, that signup and the
catalog editor read only the platform org's templates, and that the boot
guard's check stays false while any default platform question is unmarked.
`orgService.test.ts` and `referenceDataService.test.ts` check the two Sentry
reports. None of them can see production's data.

## Advisory scan result alerts

Shipped in v0.45.1.0. The scheduled advisory scan and the
`advisory-scan-heartbeat` cron both run daily, and the heartbeat now reads the
latest completed scan through the GitHub API with
`GITHUB_ADVISORY_DISPATCH_TOKEN`. A failed, inconclusive (any other
non-success conclusion: cancelled, timed out, skipped, `startup_failure` and
the rest), missing or stale (more than 48 hours old) scan sends a `[Security]` admin email and fails the cron
run, and so does a workflow someone disabled by hand (one daily "is disabled"
email; the heartbeat never re-enables it). The token, the live run data and the email send only exist in
production, so check them after the first deploy.

### 0. Run a scan on main right after merging

Merging never runs `security-advisories-scheduled.yml` (its only triggers are
`schedule:` and `workflow_dispatch`), so until it next runs, its newest
completed run predates everything merged since. Left alone, the first
heartbeat judges that old run: a red one sends a "scan failed" alert for a
problem already fixed, and one more than 48 hours old sends a misleading
"stopped running" alert. Before the next 14:00 UTC heartbeat, run
`gh workflow run security-advisories-scheduled.yml --ref main` and wait for
it to finish green (`gh run list --workflow security-advisories-scheduled.yml
--limit 1`).

### 1. The first heartbeat reads a run

After the first 14:00 UTC run, open the `advisory-scan-heartbeat` rows in
`CronJobRun` (or the job's Sentry monitor). **Expect:** a `SUCCESS` row whose
`resultSummary` has `lastScan.runUrl` pointing at a real Actions run on
`main`. A `FAILURE` row whose `error` starts `advisory-scan-heartbeat: reading
the last scan result` means the runs read failed (a fresh scan was still
dispatched): check that the token is still valid and has `actions` access to
this repository.

If step 0 was skipped, the first row may instead be a `FAILURE` starting
`advisory-scan-heartbeat: last scan failed` (or `last scan inconclusive` for a
cancelled, timed-out, skipped or `startup_failure` run, or `last scan stale`),
judging a run from before the merge, such as the 2026-10-12 run that predates the
vue/source-map-js lockfile fix. Run step 0 and the next heartbeat clears it.
Step 0 does not clear a `startup_failure`: GitHub rejected the workflow file
or an action it uses, so every new run fails the same way until the workflow
on `main` is fixed.
A failure while main really has an open advisory is the feature working.

### 2. A red scan reaches a person

When a heartbeat reports a failed scan, **expect** an email with subject
`[Security] Scheduled advisory scan failed` at every address
`getAdminEmails()` resolves (or `PLATFORM_ADMIN_ALERT_EMAIL`), linking the
run, and an `error` check-in on the Sentry monitor for the same run. If the
`CronJobRun` row is `FAILURE` but no email arrived, look for
`[adminAlerts] Failed to send` in the function logs: `sendEmail` returned
`false`.

A red scan fails the heartbeat's Sentry check-in on purpose, every day it
stays red. After a long red streak (weeks), Sentry may treat the monitor as
broken and notify about or mute it. Once a scan is green again, check the
`advisory-scan-heartbeat` monitor in Sentry **Crons** is active and unmuted:
the same monitor is what tells you the heartbeat runs at all.

### What is already covered automatically — do not re-check by hand

`src/server/domain/advisory-scan-result.test.ts` covers every verdict
(failed for `failure`, inconclusive for every other non-success conclusion,
missing, stale, the 48-hour edge).
`src/app/api/cron/advisory-scan-heartbeat/__tests__/route.test.ts` covers the
call order (state, enable, runs, dispatch), the alert being sent even when the
dispatch fails, and the FAILURE row. `admin-alerts.test.ts` covers the subjects
and `isCritical`. None of them can see GitHub's live data or a real send.

## Analytics consent and token pages

Shipped in v0.45.2.0. Every claim below depends on what Google's and
Vercel's scripts actually send, which no local harness reaches: the unit tests
stub `gtag`, and a local run would send hits to the production GA property.

### 1. GA4 counts visitors who accepted cookies

In a private window, open `https://www.volunteerready.org/`, click
**Accept All**, then open DevTools → Network and filter on `g/collect`.

**Expect:** after the click, a hit whose `gcs` parameter is `G101` for the
page you accepted on, then `G101` hits for each later page. Reload: the first
`page_view` is already `G101`. (`gcs=G1` + ad storage + analytics storage:
`G101` is ads denied, analytics granted. Ads stay denied by design, so `G111`
would be a bug. The resent `page_view` may carry its event name in the POST
body, not the URL.) Verified in production on 2026-11-12. Before
v0.45.2.0 every `page_view` was `G100` (denied), which GA4 leaves out of its
reports. Within a few minutes GA4 **Realtime** shows the visit, and the data
stream stops saying "No data received".

**Then:** in a fresh private window, click **Decline All** (or ignore the banner).
The hits stay `G100`. That is correct and expected: those visitors are not
reported by GA. Vercel Analytics counts them.

### 2. A token page sends nothing to either tool

Open a real invite or claim link from a test email (or any
`/credentials/claim/<anything>` URL) with Network filtered on
`g/collect|/insights|script.js`.

**Expect:** no `g/collect` request and no Vercel Analytics event on that page.
Navigate in-app to a normal page (e.g. the dashboard): GA starts counting there,
and the hit's `dr` (referrer) parameter, if present, shows `[Filtered]` in
place of the token.

**Known gap, not a failure of this check:** Vercel Analytics' script sends the
referrer separately, and its `beforeSend` cannot change it. A page loaded
after `/login?callbackUrl=%2Finvite%2F<token>` can still pass that URL to
Vercel as its referrer until a `Referrer-Policy` header ships (P2 in
`docs/TODOS.md`). Check the Vercel Analytics **Referrers** panel for
`volunteerready.org/login` entries to see whether it records same-origin
referrers at all.

### What is already covered automatically — do not re-check by hand

`src/components/__tests__/consented-analytics.test.tsx` runs the real inline
init script: the consent default follows the stored choice, `ad_*` stays
denied, the default is queued before `config`, GA is not configured on token
URLs, a secret referrer is masked, the inline rules equal `isSecretUrl` and
`scrubSecrets`, Accept resends one `page_view` per page (also with storage
blocked), and Vercel's `beforeSend` drops token pages. None of them can see
what gtag.js or Vercel's script finally sends.

## Outreach reply intake (PR 5, #327)

Two claims depend on Resend's live receiving API, which tests replace with a
fake: that the `email.received` payload names the message by `data.email_id`,
and that the list call returns the account's received mail. Check both once
`email.received` is added to the app's Resend webhook (the shadow run). Leave
`OUTREACH_FORWARD_ENABLED` off until cutover, while Hermes still forwards.

### 1. A reply arrives through the webhook

Send a plain email from an outside address to any volunteerready.org address.
Within a minute it should appear under **Outreach → Replies**. If it doesn't,
the Resend webhook log shows the app's response: 400 means the signature or
payload was refused, 500 means the fetch failed (the Vercel logs carry
`[resend-webhook] Processing error`).

### 2. The hourly backstop lists received mail

After the next :20 run, the `outreach-inbound` row in `CronJobRun` (or the
Sentry monitor) shows `listed` above zero. `listed: 0` with a reply received
in the last 48 hours means the list call isn't reaching the inbox.

### What is already covered automatically — do not re-check by hand

`outreachInboundService.integration.test.ts` covers dedupe across aliases,
ignoring other domains, pausing before classification, never pausing a draft,
the forward flag, and the backstop's retry. The route test covers signature
refusal and the 500-on-fetch-failure retry path.

## Outreach sender (PR 6, #328)

Tests replace Resend with a fake, so three claims wait for production. Run
the sender as a dry run first (`OUTREACH_SENDING_ENABLED` unset): each
`OutreachSendRun` row's `gateResults` should show what it would have sent.

### 1. Resend keeps our Message-ID

After the first live send, open the message in Resend and compare its
`Message-ID` header with the `messageIdHeader` stored on the `OutreachMessage`.
They should match either way (the sender stores Resend's if it differs), but
if Resend replaced ours, reply matching rests on the stored copy alone: note
it in the design doc.

### 2. One-click unsubscribe

In Gmail, the first outreach email should show an Unsubscribe link next to
the sender. Using it on a test address should add an `OPT_OUT` suppression
and an `OUTREACH_UNSUBSCRIBED` audit row. A 503 means
`OUTREACH_UNSUBSCRIBE_SECRET` is unset.

### 3. The cron runs inside send hours only

On a weekday, the `outreach-send` rows in `CronJobRun` should appear every 15
minutes, and runs before 8 AM or at or after 4 PM Pacific should show the
`SEND_HOURS` gate false and nothing sent.

### What is already covered automatically — do not re-check by hand

`outreachSenderService.integration.test.ts` covers overlapping runs, the dry
run, every gate's failure path (hash mismatch, expired window, stuck
`SENDING`, failed send, reply, out-of-office, unsubscribe, complaint brake
and its acknowledgement) and follow-up dating.

## Outreach cutover (PR 7, #329)

The steps themselves are in `docs/outreach-cutover.md`. Two claims only hold
once real mail moves.

### 1. The first live send

After `OUTREACH_SENDING_ENABLED=true` and the first run inside the batch's
window: the run row shows `sent` equal to the batch's first touches and no
failures, every message has a `resendId`, and `GET /api/resend/events` shows
each one `delivered`. A message `HELD` with `SEND_FAILED` carries Resend's
error in `lastError`; nothing retries it.

### 2. The first forwarded reply

After cutover step 3 (`OUTREACH_FORWARD_ENABLED=true`, Hermes's webhook off),
reply to an outreach email from an outside address. Within a minute it shows
under **Outreach → Replies** with a **Forwarded** badge, and reaches
`OUTREACH_FORWARD_TO` exactly once. Twice means Hermes is still forwarding;
never means the forward failed, which the hourly backstop retries (look for
`forwardsRetried` in the `outreach-inbound` `CronJobRun` row).

### What is already covered automatically — do not re-check by hand

The dry-run plan, the gates and the forward flag are covered by
`outreachSenderService.integration.test.ts` and
`outreachInboundService.integration.test.ts`.

