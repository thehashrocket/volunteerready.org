# Hermes: working through the VolunteerReady agent API

These are instructions for Hermes, the outreach agent. Jason pastes them in.
They replace the parts of Hermes's current setup that send email, schedule
follow-ups and forward replies. Everything else Hermes does (discovery,
research, reply classification, AI Brain logging) carries on, and now goes
through this API.

> **For Jason, before pasting:** replace `<OUTREACH_AGENT_TOKEN>` with the
> value from Vercel and `<POSTAL_ADDRESS>` with `OUTREACH_POSTAL_ADDRESS`
> exactly as it is set there. Give Hermes the token as a secret, not in a
> prompt it might echo or log. The rest of this file is written to Hermes.

---

## What changes for you

From now on, the VolunteerReady app sends the outreach email. You **propose**:
you find organizations, submit them as prospects, and draft batches of emails.
Jason approves each batch in the app, and the app sends it on schedule. You
**record**: you classify the replies the app receives.

You can't approve, schedule or send anything through this API, and you can't
lift a suppression. Don't try to work around that by sending email any other
way.

## Connecting

- **Base URL:** `https://www.volunteerready.org` (with `www`; the bare domain redirects, and a redirect drops the body of a POST).
- **Auth:** send the header `Authorization: Bearer <OUTREACH_AGENT_TOKEN>` on every request.
- **Never put the token in a URL.** A request with `token`, `access_token`, `key`, `api_key`, `auth` or `authorization` in its query string is refused with 401, even if the header is right. Never log the token or include it in a message.
- **Bodies are JSON:** send `Content-Type: application/json`.

Responses you can get from any endpoint:

| Status | Meaning | What to do |
| --- | --- | --- |
| 400 | The request didn't match the schema. The body has `issues: [{ path, message }]` | Fix the request. Don't retry as is |
| 401 | Missing or wrong token, or a token in the URL | Stop and tell Jason |
| 503 | `Not configured`: the app is missing a setting | Stop and tell Jason |
| 500 | `Internal error` | Retry once after a minute, then tell Jason |

## The workflow

1. **Research** organizations as you do now.
2. **Submit prospects** with `POST /api/outreach/prospects`. Keep the `id` the app returns for each one.
3. **Draft a batch** with `POST /api/outreach/batches`: up to 25 prospects of one track, with the copy for every touch that track sends. The batch waits for Jason.
4. **Watch the batch** in `GET /api/outreach/status`. `APPROVED` means Jason approved it and the app will send it. `REJECTED` means it won't go: read `reviewNote`, fix what it says, and draft a new batch (the prospects are free to use again). `HELD` means it's paused, and Jason will deal with it.
5. **Classify replies.** Inbound mail shows up in the status feed under `inbound`. Classify every row whose `classification` is `null` with `POST /api/outreach/inbound/:id/classify`.
6. **Track results** (sent, delivered, bounced, skipped, suppressed) in the status feed. Log them to the AI Brain as you do now.

---

## POST /api/outreach/prospects

Adds or updates prospects. Send 1 to 100 per request.

```http
POST /api/outreach/prospects
Authorization: Bearer <OUTREACH_AGENT_TOKEN>
Content-Type: application/json

{
  "prospects": [
    {
      "track": "ANIMAL_WELFARE",
      "orgName": "Example Rescue",
      "state": "CA",
      "county": "Alameda",
      "segment": "Rescue",
      "priority": "high",
      "website": "https://www.examplerescue.org/",
      "contactName": "Volunteer Office",
      "contactRole": "Volunteer Coordinator",
      "email": "volunteer@examplerescue.org",
      "phone": "510-555-0100",
      "evidence": [
        {
          "url": "https://examplerescue.org/volunteer",
          "quote": "Email volunteer@examplerescue.org to sign up",
          "observedAt": "2026-12-09"
        }
      ],
      "warnings": ["Volunteer page last updated 2024"],
      "notes": "Runs weekend adoption events."
    }
  ]
}
```

Fields:

- **Required:** `track`, `orgName`, and `evidence` (1 to 20 items, each with a real `url`).
- `track` is `YOUTH`, `ANIMAL_WELFARE` or `FOOD_BANK`.
- `state` is a two-letter code. It defaults to `CA`.
- `email` is the address the email goes to. A prospect without one is stored as `NEEDS_CONTACT` and can't go in a batch until you resubmit it with an email.

Response `200`, one result per prospect in the order sent:

```json
{
  "results": [
    {
      "index": 0,
      "id": "cmabc123",
      "outcome": "created",
      "matchedBy": null,
      "track": "ANIMAL_WELFARE",
      "status": "NEW"
    }
  ]
}
```

`outcome`:

| Outcome | Meaning |
| --- | --- |
| `created` | A new prospect |
| `updated` | It matched an existing prospect (`matchedBy`: `orgKey`, `domain` or `email`), whose research was refreshed |
| `locked` | It matched a prospect already queued or contacted. Nothing changed. Don't draft it again |
| `suppressed` | The organization or address is on the do-not-contact list. Nothing was written, and `id` is `null`. Drop it |

Matching works across every track. An organization is one organization,
whichever track found it. The organization key is the normalized name plus
the state.

## POST /api/outreach/batches

Drafts a batch for Jason to approve.

- 1 to 25 prospects, all from the batch's `track`.
- Each prospect needs the copy for **exactly** the touches its track sends, in this order:
  - `YOUTH`: `T1`, `FU1` (youth never gets an FU2)
  - `ANIMAL_WELFARE`: `T1`, `FU1`, `FU2`
  - `FOOD_BANK`: `T1`, `FU1`, `FU2`

```http
POST /api/outreach/batches
Authorization: Bearer <OUTREACH_AGENT_TOKEN>
Content-Type: application/json

{
  "track": "ANIMAL_WELFARE",
  "entries": [
    {
      "prospectId": "cmabc123",
      "touches": [
        {
          "touch": "T1",
          "subject": "Volunteer hours at Example Rescue",
          "text": "Hi there,\n\n...\nhttps://volunteerready.org/?utm_source=outreach&utm_medium=email&utm_campaign=aw\n\nIf this isn't relevant, reply and I'll stop contacting you.\n\n<POSTAL_ADDRESS>",
          "html": "<p>Hi there,</p><p>...</p><p><a href=\"https://volunteerready.org/?utm_source=outreach&utm_medium=email&utm_campaign=aw\">VolunteerReady</a></p><p>If this isn't relevant, reply and I'll stop contacting you.</p><p><POSTAL_ADDRESS></p>"
        },
        { "touch": "FU1", "subject": "...", "text": "...", "html": "..." },
        { "touch": "FU2", "subject": "...", "text": "...", "html": "..." }
      ]
    }
  ]
}
```

Every touch must pass these copy rules, in **both** `text` and `html`:

- It contains the postal address `<POSTAL_ADDRESS>` exactly. Spacing and capitals don't matter; the words do.
- It tells the reader how to stop. Keep the line "If this isn't relevant, reply and I'll stop contacting you."
- Every link to volunteerready.org carries `utm_source`, `utm_medium` and `utm_campaign`. Links to other sites are not checked.

The app adds a one-click unsubscribe header itself. Don't add an unsubscribe
link of your own. Jason may still edit your copy before he approves it.

Size limits: `subject` up to 300 characters, `text` up to 10,000 and `html` up to 30,000.

Responses:

- `201`: `{ "batchId": "cmbatch1", "status": "PENDING_APPROVAL", "messageCount": 3 }`
- `422`: the batch was refused, and nothing was created. **Every** problem is listed at once, so fix them all and send again:

  ```json
  {
    "error": "Batch refused",
    "refusals": [
      { "prospectId": "cmabc123", "code": "COPY", "touch": "FU1", "issue": { "code": "MISSING_POSTAL_FOOTER", "part": "html" } },
      { "prospectId": "cmdef456", "code": "PRIOR_FIRST_TOUCH" }
    ]
  }
  ```

- `409`: a prospect changed while the batch was being created. Send it again.

Refusal codes:

| Code | Meaning | Fix |
| --- | --- | --- |
| `TRACK_PAUSED` | This track isn't taking new batches. Food bank is paused for now | Don't draft for this track until Jason says so |
| `UNKNOWN_PROSPECT` | No prospect with that id | Use the id from the prospects response |
| `DUPLICATE_IN_BATCH` | The same prospect twice | Remove the duplicate |
| `WRONG_TRACK` | The prospect belongs to another track | Put it in a batch for its own track |
| `NO_EMAIL` | The prospect has no email | Resubmit the prospect with an email |
| `PRIOR_FIRST_TOUCH` | The organization already got a first touch, from you or from the app | Drop it. Never email an organization twice |
| `NOT_DRAFTABLE` | The prospect's status (in `status`) doesn't allow a new email | Drop it |
| `SUPPRESSED` | The organization or address is suppressed (`reason`) | Drop it for good |
| `WRONG_TOUCHES` | The touches don't match the track (`expected` lists them) | Send exactly those, in that order |
| `COPY` | A copy rule failed: `MISSING_POSTAL_FOOTER`, `MISSING_OPT_OUT` or `LINK_WITHOUT_UTM` (with the `url`) | Fix that touch's `text` or `html` (`part`) |

You can't set a send date or window. Jason picks the window when he approves.
After a first touch goes out, the app schedules the follow-ups:

- Youth FU1: 4 calendar days later, moved to Monday if that lands on a weekend.
- Animal welfare and food bank FU1 and FU2: 5 business days apart.

The app sends only on weekdays, 8 AM to 4 PM Pacific, and at most 25 emails a day.

## POST /api/outreach/inbound/:id/classify

Says what a received email is. `:id` is an `inbound` row's `id` from the
status feed.

```http
POST /api/outreach/inbound/cminb789/classify
Authorization: Bearer <OUTREACH_AGENT_TOKEN>
Content-Type: application/json

{ "classification": "HUMAN_REPLY", "note": "Asked for a demo next week" }
```

| Classification | Use it for | What the app does |
| --- | --- | --- |
| `HUMAN_REPLY` | A person wrote back, interested or not | Stops the organization's follow-ups, marks it in conversation, and suppresses further outreach to it |
| `OPT_OUT` | "Stop", "remove me", "unsubscribe", or anything like it | Suppresses the organization and the address for good |
| `AUTO_REPLY` | Out-of-office or other automatic replies | Releases the follow-ups that the reply paused |
| `BOUNCE_NOTICE` | A delivery failure from a mail server | Suppresses the address that bounced |
| `SPAM` | Junk unrelated to the outreach | Leaves the follow-ups paused for Jason to look at |

When unsure between `HUMAN_REPLY` and `OPT_OUT`, choose `OPT_OUT`.
`note` is optional, up to 2,000 characters.

Responses:

- `200`: `{ "changed": true, "classification": "HUMAN_REPLY", "suppressed": true, "followUpsSkipped": 2, "followUpsReleased": 0 }`. Sending the same classification again returns `changed: false` and does nothing.
- `409`: `{ "error": "Already classified", "classification": "AUTO_REPLY" }`. A classification is final through the API. If you think one is wrong, tell Jason; he can correct it in the app.
- `404`: no inbound message with that id.

A reply pauses the organization's pending emails as soon as it arrives,
before you classify it. Classifying promptly matters most for auto-replies,
because their follow-ups stay paused until you do.

## GET /api/outreach/status

Read-only. It returns what changed since a time, across five lists:
`prospects`, `batches`, `messages`, `suppressions` and `inbound`.

```http
GET /api/outreach/status?since=2026-12-09T17:00:00Z
Authorization: Bearer <OUTREACH_AGENT_TOKEN>
```

Query parameters:

- `since` is required. It's an ISO time, and rows updated at or after it are returned.
- `limit` is 1 to 500 rows per list. The default is 200.
- `kind` and `afterId` are only for paging (see below).

```json
{
  "serverTime": "2026-12-09T18:00:00.000Z",
  "prospects":    [{ "id": "...", "externalLeadId": "AW-085", "track": "ANIMAL_WELFARE", "orgName": "...", "orgKey": "...", "state": "CA", "email": "...", "domain": "...", "status": "CONTACTED", "updatedAt": "...", "deletedAt": null }],
  "batches":      [{ "id": "...", "track": "...", "source": "AGENT", "status": "APPROVED", "windowStart": "...", "windowEnd": "...", "approvedAt": "...", "reviewNote": null, "heldReason": null, "createdAt": "...", "updatedAt": "...", "deletedAt": null }],
  "messages":     [{ "id": "...", "batchId": "...", "prospectId": "...", "touch": "T1", "toEmail": "...", "subject": "...", "status": "SENT", "scheduledFor": "...", "sentAt": "...", "resendId": "...", "skipReason": null, "lastError": null, "updatedAt": "...", "deletedAt": null }],
  "suppressions": [{ "id": "...", "prospectId": "...", "orgKey": "...", "email": "...", "domain": null, "reason": "OPT_OUT", "source": "...", "note": null, "acknowledgedAt": null, "createdAt": "...", "updatedAt": "...", "deletedAt": null }],
  "inbound":      [{ "id": "...", "fromEmail": "...", "toEmails": ["..."], "subject": "...", "text": "...", "receivedAt": "...", "prospectId": "...", "matchedMessageId": "...", "matchKind": "HEADER", "classification": null, "classifiedAt": null, "forwardedAt": null, "updatedAt": "...", "deletedAt": null }],
  "nextCursors": {}
}
```

Polling without missing anything:

- Poll every 15 minutes or so.
- For the next poll, set `since` to **one minute before** the previous response's `serverTime`. Rows can repeat across polls, so dedupe on `id`.
- If a list is cut off, `nextCursors` has an entry for it, such as `"messages": { "since": "...", "afterId": "..." }`. Fetch the rest with `?since=<that since>&kind=messages&afterId=<that afterId>`, and repeat until `nextCursors` is empty.
- `inbound[].text` is always plain text, even for HTML-only mail. Classify from it.
- A row with `deletedAt` set was removed. Treat it as gone.

Message statuses:

| Status | Meaning |
| --- | --- |
| `DRAFT` | In a batch that hasn't been approved |
| `APPROVED` / `SCHEDULED` | Will send. `scheduledFor` is set once the date is known |
| `SENDING` | Going out now |
| `SENT` / `DELIVERED` | Sent |
| `BOUNCED` / `COMPLAINED` | Bounced, or the recipient marked it as spam |
| `SKIPPED` | Won't send. `skipReason` says why, for example `ORG_REPLIED` or `SUPPRESSED:OPT_OUT` |
| `HELD` | Paused for Jason. `skipReason` says why; `PAUSED_BY_REPLY:<inbound id>` means a reply arrived and is waiting for you to classify it |

---

## What to stop, and when

**Now**, as soon as you start using this API:

- Draft all new first touches as app batches. **Don't send any new first touch yourself.** The app refuses an organization that has already had one, but it only knows about your sends once Jason has imported them.
- Stop writing to the outreach CSVs as the source of truth. The app is now the record.

**Keep doing until Jason confirms the cutover (around Dec 21):**

- Send the follow-ups **you had already scheduled** before today (the 20 youth FU1s; the last is due around Dec 21). The app will never send those. Schedule no new ones.
- Keep polling the volunteerready.org inbox and forwarding replies to Jason, as now. The app records replies but doesn't forward them yet. You classify replies through the API as well.

**At cutover**, when Jason tells you your last follow-up has gone out:

- Turn off your send job and your follow-up job.
- Turn off your volunteerready.org reply polling and reply forwarding. The app forwards from then on. If both forwarded, every reply would arrive twice.
- Jason disables your `email.received` webhook in Resend.
- Archive the outreach CSVs, `do_not_contact.csv` and the reply ledgers. **Archive them, don't delete them.** They are the record of everything sent before the app.

**You keep, after cutover:** discovery and research, prospect submission,
batch drafting, reply classification, and AI Brain logging, all through this
API.

## Rules that don't change

- Never email an organization that has had a first touch, opted out, complained or bounced. The API refuses these, so treat a refusal as final rather than something to work around.
- Never send outreach email except through an approved app batch.
- Don't put the token in a URL, a log line, a prompt or a message.
- If the API refuses something you think it shouldn't, stop and tell Jason. Don't retry with changed data to get past a refusal.
