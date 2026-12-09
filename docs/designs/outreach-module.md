# Outreach module — plan

Dec 9, 2026

Cold outreach sending moves out of Hermes and into volunteerready.org as tested code, run by Vercel cron and approved from a platform-admin page. The agent keeps the work that needs judgment: finding prospects, verifying contacts, drafting copy and classifying replies.

## Why move sending into the app

On Dec 8, eight approved emails took from 9:10 AM to 2:15 PM to send. Every hold was correct. Every cause was plumbing:

- Four bugs in one-off scripts the agent wrote for that day's run: spreadsheet column names, Notion filter nesting, a `+00` timestamp, and a `.usage.json` path.
- A missing User-Agent header, which Cloudflare answered with 403.
- A Notion page the integration couldn't read.
- A model rate limit that forced a fallback model mid-day.
- A laptop that slept, and an approval that arrived after the batch's date had passed.

Code that is written once, tested in CI and run the same way every time removes the first two classes. Running on Vercel removes the laptop. A button in the app replaces pasting hashes into Telegram.

| Stays with the agent (Hermes or a Claude task) | Moves into the app |
| --- | --- |
| Prospect research and contact verification | Prospect, batch and message records |
| Drafting first-touch and follow-up copy | Approval page and audit trail |
| Classifying replies the app has received, and AI Brain logging | Receiving replies, pausing that organization's sequence, forwarding to the operator |
| Flagging anything odd for the operator | Preflight gates, sending, idempotency, follow-ups, suppression, delivery events |

## Scope for v1

Version 1 sends approved first touches and their follow-ups for all three tracks (youth, animal welfare, food bank): FU1 and FU2 for animal welfare and food bank, FU1 only for youth, from a platform-admin page, on a Vercel cron.

In scope:

- Prospects, batches and per-message records in Postgres, imported from the current CSV trackers.
- A platform-admin page to review a batch's rendered emails and approve, edit, remove or reject them.
- A cron sender that runs the preflight gates, sends through Resend with idempotency keys, and records the Resend ID.
- Follow-up scheduling (FU1 and FU2) with copy approved at batch time.
- Inbound replies to volunteerready.org addresses, received by the app through Resend, matched to the prospect, and forwarded to the operator.
- Suppression: replies, opt-outs, bounces, complaints and the do-not-contact list all stop future sends to that organization.
- An authenticated API the agent uses to submit prospects and draft batches and to classify replies.

Not in v1:

- Prospect research inside the app. The agent keeps it.
- Mail to addresses outside volunteerready.org. That forwarding stays with Hermes.
- Any automatic send without a human approval on that exact batch.
- A general marketing email tool, templates editor or A/B testing.
- Org-facing features. This is internal to the platform team.

## Data model

Six new models sit beside the existing `EmailEvent` and `EmailBounceStatus` tables, which already hold the Resend webhook events. Every model gets `createdAt`, `updatedAt` and `deletedAt`, per the repo rules.

| Model | One row per | Key fields | Replaces in Hermes |
| --- | --- | --- | --- |
| `OutreachProspect` | Organization contacted or researched | track, county, org name, normalized org key, domain, contact name, email, role, evidence URLs and quotes, status | `*_prospects.csv` |
| `OutreachBatch` | Approval unit | track, status, send window start/end, approvedBy, approvedAt, approval hash | Manifest + Notion approval page |
| `OutreachMessage` | One email to one prospect | prospect, batch, touch (T1, FU1, FU2), subject, text, html, payload hash, idempotency key, scheduledFor, sentAt, resendId, status, lastError | Tracker CSV columns + journals |
| `OutreachInboundMessage` | One received email | Resend receiving ID (unique), RFC Message-ID, from, to, subject, text, receivedAt, matched prospect, classification, forwardedAt, forward Resend ID | `inbound_reply_check_state.json`, reply ledgers, `*_inbound_replies.csv` |
| `OutreachSuppression` | Blocked org or address | org key or email, reason (DNC, opt-out, reply, bounce, complaint, manual), source, note | `do_not_contact.csv` + complaint baseline |
| `OutreachSendRun` | One cron execution | started/finished, gate results as JSON, counts, error | Preflight reports + receipts |

Status values, as Prisma enums:

- `OutreachBatchStatus`: `DRAFT` → `PENDING_APPROVAL` → `APPROVED` → `SENDING` → `SENT`, or `REJECTED` / `HELD`.
- `OutreachMessageStatus`: `DRAFT`, `APPROVED`, `SCHEDULED`, `SENDING`, `SENT`, `DELIVERED`, `BOUNCED`, `COMPLAINED`, `REPLIED`, `SKIPPED`, `HELD`.
- `OutreachTrack`: `YOUTH`, `ANIMAL_WELFARE`, `FOOD_BANK`.

Three rules the schema enforces:

1. `OutreachMessage.idempotencyKey` is unique, so a message can be sent at most once even if two cron runs overlap.
2. `(prospectId, touch)` is unique, and a prospect's org key is unique among live prospects across all tracks (a partial unique index), so an organization can't get two first touches. The org key is the normalized name plus the state; see `outreachOrgKey()`.
3. The approval hash covers each message's recipient, subject, text and HTML, for every message in the batch including follow-ups. Editing any of them after approval drops the batch back to `PENDING_APPROVAL`. Removing a message sets it `SKIPPED` without changing the hash, so the rest of the batch stays approved.

Delivery status is joined on `resendId` from the existing `EmailEvent` rows, not copied. Delivery events need no webhook change; only replies do (see Replies).

## Approval page

A platform-admin page at `/app/admin/outreach` replaces the Notion approval pages and Telegram approval texts. It sits next to the existing `admin/leads` and `admin/feedback` pages and uses the same platform-admin guard.

What the batch view shows:

- Each message rendered exactly as it will send: To, subject, text and HTML, with the footer, opt-out line and UTM links.
- Per message: the contact evidence (source URL, quote, observed date) and any warnings, such as "already uses Volgistics" or "site returned 403 on re-check".
- The follow-up copy (FU1, FU2) and the dates each will go out.
- The send window, defaulting to the next weekday 9:00–10:00 AM Pacific.

What the approver can do:

- **Approve** the batch with a send window. This records who, when and the approval hash in `AuditLog`.
- **Remove** one message, or **edit** its copy. An edit sends that batch back to `PENDING_APPROVAL`.
- **Reject** the batch with a note the agent can read.
- **Hold** an approved batch before its window opens.

Approval stays valid for the window the approver sets, not for a calendar date. A batch that misses its window goes to `HELD` and shows a Re-approve button with a new window, so there's no date to re-register by hand.

A small dashboard on the same page lists batches by status, today's sends, recent bounces and complaints, and the last five send runs with their gate results.

What the page does in each case, as built in PR 4:

- **Who.** Platform admins only, and every action is refused while impersonating, so the audit log names the person who really approved. Each action writes its `AuditLog` row in the same transaction as the change.
- **Approve.** The window is entered as a Pacific date and two Pacific times, whatever the browser's zone. It is refused if it ends in the past, runs past 8 hours, starts more than 14 days out, or never overlaps the sender's weekday 8 AM to 4 PM. Approval pins the approval hash of exactly what the approver loaded: if any message changed since the page was read, the approval is refused (409) and the page reloads. Every copy is re-checked against `OUTREACH_POSTAL_ADDRESS` before approval. T1s are scheduled at the window's start; follow-ups wait for the sender to date them from the real T1 send.
- **Edit.** Allowed on anything that hasn't gone out or been removed, and only if the new copy passes the copy check. Any edit sends the whole batch back to `PENDING_APPROVAL`, however far along it was.
- **Remove.** Takes that touch and every later unsent touch for the same organization. Removing a T1 takes the organization out of the batch and moves it to `MANUAL_REVIEW`, where the agent can't draft it again until a person decides. The approval stands for the rest of the batch.
- **Reject.** Only while nothing in the batch has gone out. The note goes to the agent through the status feed, and the batch's organizations go back to `NEW` so the agent can redraft them.
- **Hold.** Stops an approved batch, including one whose T1s are sent and whose follow-ups are pending. Re-approve with a new window to resume.
- **Concurrency.** Every write is conditional on the batch as the approver last read it. Edits and removals bump it, so two admins, or one admin in two tabs, can't approve a batch the other just changed.
- **Rendering.** The HTML renders in a sandboxed iframe with no scripts, forms or same-origin access.

## Sender

A new cron route, `/api/cron/outreach-send`, runs every 15 minutes on weekdays from 8 AM to 4 PM Pacific. It uses the existing `cron-auth` and `CronJobRun` pattern. Each run picks up messages whose batch is `APPROVED`, whose window is open and whose `scheduledFor` has passed, then checks them before sending.

```mermaid
flowchart LR
  A[Agent drafts batch] --> B[Approver approves]
  B -- cron, in window --> C{Gates pass?}
  C -- yes --> D[Send via Resend]
  C -- no --> E[Hold, alert approver]
  D -- Resend webhook --> F[Delivery recorded]
  F -- agent reads status and replies via the API --> A
```

A failed gate holds the batch and alerts the approver; it never retries on its own.

The gates carry over the safety rules Hermes enforced, as fixed code:

| Gate | Scope | On failure |
| --- | --- | --- |
| Kill switch: `OUTREACH_SENDING_ENABLED` env flag is on | Run | Send nothing; log the run |
| Batch approved, approval hash matches current message contents | Batch | Batch to `HELD`, alert |
| Send window open (T1 only) | Batch | Wait; past the end, unsent T1s hold |
| Complaint brake: no unacknowledged complaint | Run | Send nothing, alert; stays on until an admin acknowledges the complaint |
| Recipient not in `OutreachSuppression` (email or org key) | Message | Message `SKIPPED`, reason recorded |
| Address not suppressed in `EmailBounceStatus` | Message | Message `SKIPPED` |
| No reply recorded from this organization | Message | Follow-up `SKIPPED` |
| No earlier T1 to this organization from any track | Message | Message `SKIPPED` |
| Daily cap: at most 25 outreach emails per day | Run | Remaining messages wait for the next day |

Sending:

- Outreach uses its own `sendOutreachEmail()`, not the app's `sendEmail()`. That function wraps everything in the branded template and returns `false` without saying why. The outreach sender sends the approved text and HTML exactly as approved, passes the message's idempotency key to Resend, and throws on failure.
- Before calling Resend, the run claims the message with a conditional update (`status = APPROVED` → `SENDING`). Two overlapping runs can't both claim it.
- After a successful send, the message records `resendId` and `sentAt`, and FU1 gets its `scheduledFor`: 4 calendar days later for youth, 5 business days for animal welfare and food bank, with a weekend date moved to Monday.
- A message found in `SENDING` at the start of a run (a run died between Resend and the database) is held for a human, never retried. Resend's idempotency key only lasts 24 hours, so a later retry could send it twice.
- The sender sets its own `Message-ID` header (`<outreach.{messageId}@hello.volunteerready.org>`) and stores it, because Resend doesn't return the delivered one and reply matching needs it. PR 6 must confirm Resend keeps a custom `Message-ID`.
- One failed message doesn't stop the batch. The rest still go, and the failure lands in `lastError` and the run's summary.
- A failed gate never retries itself. The run alerts through the existing `admin-alerts` path.

Deliverability: the app's transactional mail and cold outreach shouldn't share a sending domain's reputation. Outreach sends from the verified subdomain `hello.volunteerready.org`, with Reply-To on the main volunteerready.org domain, a `List-Unsubscribe` header and a one-click unsubscribe link that writes an `OutreachSuppression` row. The digest unsubscribe token code is the pattern to copy. A new domain has no sending history, so the first batches stay small; the daily cap enforces that.

As built in PR 6:

- **Schedule.** The cron fires every 15 minutes across the UTC hours that cover both PST and PDT (`*/15 15-23 * * *`); the run's own send-hours gate (weekdays, 8:00 AM up to 4:00 PM Pacific, so the last run starts at 3:45) decides. Outside those hours a run records itself and stops, without an alert.
- **Run gates, in order.** Kill switch (off = dry run: every gate runs, nothing is written except the `OutreachSendRun` row, which records what would have gone), config (sending on with `OUTREACH_FROM_EMAIL`, `OUTREACH_REPLY_TO` or `OUTREACH_UNSUBSCRIBE_SECRET` unset blocks and alerts), send hours, complaint brake, daily cap.
- **Complaint brake.** Each run turns `COMPLAINED` webhook events on outreach messages into `COMPLAINT` suppressions (once per Resend id), then refuses to send while any is unacknowledged. It alerts when the brake first engages or a new complaint arrives, not every 15 minutes. The approval page's dashboard lists every unacknowledged complaint with an Acknowledge button; acknowledging releases the brake but the suppression stays.
- **Window.** A T1 before its window waits. A T1 at or past its window's end holds the whole batch (`WINDOW_EXPIRED`) with an alert, because re-approving with a new window re-dates every unsent T1; its follow-ups wait with it.
- **Message gates** skip that touch and every later touch of the prospect in the batch, with the reason on the row. An auto-reply, bounce notice or spam doesn't count as the org replying; unclassified mail does. Two prospects with the same org key due in one run: only the first T1 goes.
- **After a send.** The next touch goes `APPROVED` → `SCHEDULED` with its date at the T1 window's time of day; the prospect goes to `CONTACTED`; the batch to `SENDING`, then `SENT` once nothing is left to go.
- **Message-ID.** The sender sets its own and stores it on claim, so a reply matches even if the run dies after Resend accepts. After the send it reads the delivered `message_id` back from Resend and stores that instead if it differs. Whether Resend keeps a custom Message-ID is checked after the first live send (`docs/post-deploy-checks.md`).
- **Unsubscribe.** The signed link rides in `List-Unsubscribe` (with `List-Unsubscribe-Post: List-Unsubscribe=One-Click`) only: the body is sent exactly as approved and already carries the "reply and I'll stop" line. GET shows a confirmation page, POST writes an `OPT_OUT` suppression for the address and org, marks the prospect `OPTED_OUT` and skips its unsent messages.

## Replies

Replies land in the app, not in Hermes. They already reach Resend's inbound email for volunteerready.org, where Hermes polls them at 8:00 AM and 5:20 PM. The app takes that over.

1. **Receive.** The existing `/api/resend/webhook` route also accepts `email.received`. The event is only a notification, so the app fetches the full message by its receiving ID. Only mail to a volunteerready.org address is stored. Anything else, including Resend's own account notices to other domains, is ignored.
2. **Match.** `In-Reply-To` and `References` against sent messages first, then the sender's address, then the sender's domain against prospect domains. Freemail domains (gmail.com, yahoo.com and the like) never match by domain, and when one rule matches more than one prospect, all of them are paused.
3. **Pause first.** On a match, that organization's pending follow-ups stop immediately, before anyone classifies the message. A wrongly paused follow-up costs a day; a follow-up sent after a reply costs the relationship.
4. **Forward.** Every stored message, matched or not, is forwarded to the operator's inbox (an env var, not hard-coded) with the full original body and headers, as Hermes does today.
5. **Classify.** The agent reads new inbound messages through the API and marks each one: human reply, opt-out, auto-reply, bounce notice or spam. An opt-out writes a suppression. An auto-reply can release the paused follow-ups. A human reply stays paused, and the agent logs the lead in AI Brain.

A backstop cron at 8:00 AM and 5:20 PM Pacific lists Resend's received mail and stores anything the webhook missed. Messages are deduplicated on the receiving ID and the RFC Message-ID, because one reply sent to two volunteerready.org aliases arrives twice.

As built in PR 5:

- **Order.** Storing the reply and pausing its org's sends happen in one transaction; forwarding comes after. A failed forward never undoes a pause, and the backstop retries it.
- **What a reply pauses.** `APPROVED` and `SCHEDULED` messages of every matched prospect, T1 included, become `HELD` with `PAUSED_BY_REPLY:<inbound id>`. `DRAFT`s are never paused, because releasing would approve them. When one rule matches several prospects, all of them are paused and none is stored on the row, so a classification can't release them. Someone has to look at those on the approval page.
- **Backstop schedule.** It runs hourly at :20 instead of twice a day, and looks back 48 hours. One schedule per cron path keeps the Sentry monitor working, and an hourly backstop catches a missed webhook within the hour rather than overnight. Storage is idempotent, so the overlap costs only listing calls.
- **Forwarding.** Resend's forward call with passthrough, sent from `RESEND_FROM_EMAIL` to `OUTREACH_FORWARD_TO`, keyed `outreach-forward:<inbound id>` so a retry can't forward twice. Forwarding is behind `OUTREACH_FORWARD_ENABLED`. The backstop retries only rows received and stored in the last 48 hours, so turning forwarding on never re-forwards history.
- **Webhook.** The same signature check as the delivery events. A fetch or database failure answers 500, so Svix retries.

## Agent interface

The agent talks to the app through a small authenticated API under `/api/outreach/*`, using the same bearer-token pattern as `/api/resend/events` with a new `OUTREACH_AGENT_TOKEN`. The token can propose and record, never approve or send.

| Endpoint | Does | Can't |
| --- | --- | --- |
| `POST /api/outreach/prospects` | Upsert researched prospects with evidence; dedupes by org key, domain and email across all tracks | Change a prospect's send status |
| `POST /api/outreach/batches` | Create a `PENDING_APPROVAL` batch: prospect IDs plus T1, FU1 and FU2 copy | Approve it or set a window |
| `POST /api/outreach/inbound/:id/classify` | Classify a message the app received; an opt-out writes a suppression, an auto-reply can release paused follow-ups | Remove a suppression |
| `GET /api/outreach/status` | Batches, messages, sends and suppressions since a cursor | — |
| `GET /api/resend/events` | Existing delivery feed | — |

The API refuses at submission what the sender would refuse later: a prospect on the suppression list, an organization that already had a first touch, copy missing the footer or opt-out line, or a link without UTM tags. The agent learns about a problem when it submits, not on send day.

What the API does in each case, as built in PR 3:

- **Prospects.** A submission matches a live prospect by org key, then by domain (the website's or the contact mailbox's), then by address. A match refreshes the research fields and keeps the prospect's name, key, track and status. A prospect already queued or contacted is reported `locked` and left as it was; a suppressed one is reported `suppressed` and nothing is written. A new prospect starts `NEW`, or `NEEDS_CONTACT` without an address.
- **Batches.** A batch is refused (422) with every reason at once, so the agent fixes it in one pass: `TRACK_PAUSED`, `UNKNOWN_PROSPECT`, `DUPLICATE_IN_BATCH`, `WRONG_TRACK`, `NO_EMAIL`, `PRIOR_FIRST_TOUCH`, `NOT_DRAFTABLE` (only `NEW` and `NEEDS_CONTACT` can be drafted), `SUPPRESSED`, `WRONG_TOUCHES` (exactly the track's touches, in order) and `COPY`. At most 25 prospects, one day's cap. A clean batch is created `PENDING_APPROVAL` with `DRAFT` messages, and its prospects move to `QUEUED` in the same transaction; a prospect that moved in between rolls the whole batch back (409). `OUTREACH_NEW_BATCH_TRACKS` pauses a track for new batches; food bank starts paused.
- **Rejected batches.** A rejected batch's `DRAFT` messages don't count as touches, and the next batch for that prospect replaces them. The approval page's reject (PR 4) must set the batch `REJECTED` and return its prospects to `NEW`.
- **Classification.** A classification is final through the API: the same one again is a no-op, a different one is a 409, and a person corrects it on the approval page. Human reply: suppress the org (`REPLY`), prospect to `IN_CONVERSATION`, unsent follow-ups `SKIPPED`. Opt-out: suppress the org and the sender, prospect to `OPTED_OUT`, follow-ups skipped; an unmatched opt-out still suppresses the sender. Bounce notice: suppress the prospect's address that bounced, prospect to `BOUNCED`, follow-ups skipped. Auto-reply: release the follow-ups that this message paused. Spam: nothing changes. An opt-out moves any prospect; the others never move one that is `OPTED_OUT`, `COMPLETED` or `DISQUALIFIED`.
- **Pausing (contract for PR 5).** Reply intake pauses a follow-up by setting it `HELD` with `skipReason` = `PAUSED_BY_REPLY:<inbound id>`. Releasing returns a dated follow-up to `SCHEDULED` and anything else (a T1, or a follow-up with no date yet) to `APPROVED`, and clears the reason, only for messages paused by that inbound message. Intake pauses only `APPROVED` and `SCHEDULED` messages: a paused `DRAFT` would come back approved without anyone approving it.
- **Status.** `GET /api/outreach/status?since=<ISO>` returns the five lists ordered by `(updatedAt, id)`, with a `nextCursors` entry for each truncated list; page one with `kind` and `afterId`. Inbound rows carry plain text, derived from the HTML when there is no text part. Poll with `since` a minute before the previous `serverTime` and dedupe on id, since a slow transaction can commit a row with an earlier `updatedAt`.
- **Auth.** A token in the query string is refused (401) even beside a valid header.

The interface is the same for Hermes and a Claude scheduled task. Which one does research can change later without touching the app.

## Migration from Hermes

Hermes keeps sending until the app has sent one batch cleanly. Then sending switches over and Hermes's send jobs are turned off.

1. **Import.** A one-time script (`pnpm import:outreach`, built like `import:roster`: `--dry-run` first, `--yes` to write, refuses a non-local database without a typed confirmation) loads the three prospect CSVs, three trackers, `do_not_contact.csv` and the reply ledgers (`reply_handling_actions.json`, `*_inbound_replies.csv`). Every sent row becomes an `OutreachMessage` with its Resend ID and dates. Every handled reply becomes an `OutreachInboundMessage`, so nothing is forwarded twice.
2. **Reconcile.** The script prints counts per track and status. They must match the CSVs: for example, 966 animal-welfare prospects, 620 food bank and 81 youth as of Dec 8. The three approved complaint IDs become `OutreachSuppression` rows.
3. **Shadow run.** With `OUTREACH_SENDING_ENABLED` and forwarding off, the cron runs its gates on the imported follow-ups and logs what it would send. `email.received` is added to the app's Resend webhook, and the app records and matches replies without forwarding them. Compare both against what Hermes does the same day.
4. **First live batch.** One small batch of approved first touches goes out from the app. Check the Resend IDs and the feed.
5. **Cutover.** Turn off Hermes's send and follow-up jobs, its volunteerready.org reply polling and forwarding, and its `email.received` webhook in Resend. Turn on the app's forwarding. Hermes keeps discovery, reply classification and AI Brain logging through the API. The CSVs are archived, not deleted.

Sent history imports into one `IMPORT`-source batch per track, status `SENT`, which never sends. Follow-ups Hermes has scheduled but not sent are not imported: Hermes drains them before cutover (decided Dec 9; 20 youth FU1s, the last due around Dec 21), so every email the app sends was approved in the app. The import report counts them.

The food-bank pause carries over: the food-bank track starts with new batches disabled, and follow-ups only.

The step-by-step version, with checks and rollbacks, is `docs/outreach-cutover.md` (PR 7). A dry run records its plan (`WOULD_SEND`/`WOULD_SKIP` in the run's gate results, shown on the Outreach page), which is what the shadow run compares with Hermes.

## Follow-ups and the send window

The approval window applies to first touches only. FU1 and FU2 go out days later, after the window has closed and the batch is `SENT`, so they can't depend on either. They run under the batch's original approval (the hash covers their copy) and are scheduled for their due date at the same Pacific time of day the T1 window opened (`followUpScheduledFor()`). The sender's approval gate checks the hash, not the batch status: a batch that is `APPROVED`, `SENDING` or `SENT` with a matching hash may send its due follow-ups, and `REJECTED`, `HELD` or `PENDING_APPROVAL` may not.

The daily cap counts every touch. A full batch of 25 first touches pushes that day's due follow-ups to the next weekday.

## Copy checks

`checkOutreachCopy()` enforces three rules in both the text and the HTML part: the postal-address footer (from `OUTREACH_POSTAL_ADDRESS`, so the address isn't in the repo), an opt-out line, and `utm_source`, `utm_medium` and `utm_campaign` on every link to volunteerready.org. Links to other sites, such as the calendar booking link, and our own unsubscribe links are exempt.

## Build order

Seven pull requests, each shippable on its own and behind `OUTREACH_SENDING_ENABLED` until the last.

| PR | Delivers | Key tests |
| --- | --- | --- |
| 1. Schema + domain | Six models, enums, migration; pure functions for org-key normalization, follow-up dates, approval hash, copy checks (footer, opt-out, UTM), reply matching | Unit tests: follow-up dates across weekends, `TZ=America/Los_Angeles`; hash changes on any edit; matching by header, address and domain |
| 2. Import script | `pnpm import:outreach` with dry run, reconciliation report, local-only fixture; includes reply ledgers | Scripts suite: round-trips the real CSV headers, refuses duplicate T1s, idempotent re-run |
| 3. Agent API | Prospects, batches, inbound classification, status endpoints; token auth; submission-time refusals | Route tests per refusal; token never accepted in a query string |
| 4. Approval page | `/app/admin/outreach`, batch review, approve with window, remove, edit, reject, hold; inbound list; `AuditLog` entries | Access test (platform admin only); editing after approval returns the batch to `PENDING_APPROVAL` |
| 5. Replies | `email.received` in the webhook route, full-message fetch, match, pause, forward (behind a flag), backstop cron | Integration tests: duplicate alias delivery stored once; a match pauses follow-ups before classification; non-volunteerready.org mail ignored |
| 6. Sender | `sendOutreachEmail()`, cron route, gates, claim-then-send, follow-up scheduling, alerts, unsubscribe link | Integration tests: overlapping runs send once; each gate's failure path; complaint brake stops the run; a replied org gets no follow-up |
| 7. Cutover | Shadow run, first live batch, Hermes jobs off, runbook in `docs/` | `docs/post-deploy-checks.md` entries for the first live send and the first forwarded reply |

## Decisions (Dec 9, 2026)

- Replies move into the app. Outreach stays on the existing Resend account.
- Outreach sends from `hello.volunteerready.org`, a separate Resend domain verified Dec 9 with its own DKIM and tracking off. Reply-To stays on volunteerready.org.
- Open and click tracking are off on volunteerready.org.
- Daily cap: 25 outreach emails.
- Hermes classifies replies after cutover.

Checked in Resend on Dec 9: the app's `RESEND_API_KEY` (created Apr 20 with the volunteerready.org domain) is on the same account as Hermes's keys. The account has two enabled webhooks: the app's (delivered, bounced, complained) and Hermes's (received, complained). PR 5 adds `email.received` to the app's webhook during the shadow run, and cutover disables Hermes's.
