# Outreach cutover runbook

Moving cold-outreach sending, follow-ups and reply forwarding from Hermes into
the app (#329, design: `docs/designs/outreach-module.md` → "Migration from
Hermes", steps 3–5). Every step until the last is reversible by one env var.

**The one ordering rule:** Hermes must not be switched off while it still has
follow-ups to send. The import brought sent history only (decided Dec 9), so
the app will never send Hermes's 20 pending youth FU1s; Hermes drains them,
the last due around **Dec 21**. And the app must not forward replies while
Hermes still forwards, or every reply arrives twice.

Env vars change in Vercel only take effect on the next deployment: redeploy
(or push) after each change below.

## 0. Before you start

- [ ] The import has run against production: `pnpm import:outreach --dir <folder> --yes`, and its report matched the CSVs.
- [ ] Set in Vercel (Production): `OUTREACH_FROM_EMAIL` (on `hello.volunteerready.org`), `OUTREACH_REPLY_TO` (on `volunteerready.org`), `OUTREACH_UNSUBSCRIBE_SECRET` (a long random string: `openssl rand -hex 32`), `OUTREACH_POSTAL_ADDRESS`, `OUTREACH_AGENT_TOKEN`.
- [ ] Leave `OUTREACH_SENDING_ENABLED` and `OUTREACH_FORWARD_ENABLED` unset.
- [ ] Leave `OUTREACH_NEW_BATCH_TRACKS` unset: that keeps food bank closed to new batches (youth and animal welfare open).
- [ ] `hello.volunteerready.org` is verified in Resend (SPF, DKIM, DMARC green).

## 1. Shadow run (sending and forwarding off)

**Turn on reply intake.** In Resend → Webhooks, add `email.received` to the
app's webhook (`https://www.volunteerready.org/api/resend/webhook`). Leave
Hermes's own `email.received` webhook on: both now see replies, only Hermes
forwards them.

**Let Hermes propose through the app.** Give Hermes
`docs/hermes-agent-api.md` (its instructions for the agent API, ready to
paste) and `OUTREACH_AGENT_TOKEN`. From then on it drafts new first touches
as app batches and sends none itself. Its batches land in
**Admin → Outreach → Needs review**. Approve one with a window today.

**Compare, same day:**

| Check | Where | Expect |
| --- | --- | --- |
| The dry run's plan | Admin → Outreach → Last send runs → a "dry run" row → **Gates and plan** | `WOULD_SEND` lists the T1s of the batch you approved, during its window, weekdays 8 AM–4 PM Pacific |
| Orgs Hermes already emailed | the same row's `WOULD_SKIP` list | Any org Hermes sent a T1 to shows `PRIOR_T1_TO_ORG`. If one is missing, re-run the import first (step 2) |
| Replies | Admin → Outreach → **Replies** | Every reply Hermes forwarded today is also listed, matched to the right org |
| Pausing | the replying org's batch | Its approved messages are `HELD` with `PAUSED_BY_REPLY` |

The dry run writes nothing but its run row, so approving a batch here is safe:
nothing goes until step 3.

**Go/no-go:** plans match what you'd expect, replies all land and match. If a
reply is missing, check `docs/post-deploy-checks.md` → "Outreach reply intake".

## 2. Bring Hermes's latest sends in

Hermes keeps sending until cutover, and the app only knows the history it
imported. Re-run the import right before the first live batch (it is
re-runnable and adds only what's new), so the prior-T1 gate sees today's
Hermes sends:

```sh
pnpm import:outreach --dir <folder> --dry-run
pnpm import:outreach --dir <folder> --yes
```

## 3. First live batch

- [ ] Approve one **small** batch (5 or fewer first touches). The domain has no sending history; the daily cap of 25 is the ceiling, not the target.
- [ ] Set `OUTREACH_SENDING_ENABLED=true` in Vercel and redeploy.
- [ ] At the next run inside the window: the row shows `sent` equal to the batch, no failures, and no alert email.
- [ ] Each message on the batch page shows a Resend id. The events feed (`GET /api/resend/events`) shows them delivered.
- [ ] Run checks 1 and 2 in `docs/post-deploy-checks.md` → "Outreach sender" (Message-ID kept, one-click unsubscribe).

**Rollback:** unset `OUTREACH_SENDING_ENABLED` and redeploy. The next run is
a dry run again; nothing already claimed is retried.

## 4. Cutover (after Hermes's last follow-up, around Dec 21)

Check Hermes's tracker: no rows with a follow-up still due. Then, in this order:

1. [ ] Hermes: turn off the send job, the follow-up job, volunteerready.org reply polling and reply forwarding. Keep discovery, reply classification (`POST /api/outreach/inbound/:id/classify`) and AI Brain logging.
2. [ ] Resend → Webhooks: disable Hermes's `email.received` webhook.
3. [ ] Vercel: `OUTREACH_FORWARD_ENABLED=true` and `OUTREACH_FORWARD_TO=<your inbox>`, then redeploy.
4. [ ] Send a test reply to an outreach email from an outside address. It appears under Replies and reaches your inbox once (see `docs/post-deploy-checks.md` → "Outreach cutover").
5. [ ] Archive Hermes's outreach folder (the CSVs, `do_not_contact.csv`, the reply ledgers). Archive, don't delete: they are the audit trail for everything sent before the app.

**Rollback** before step 5: unset `OUTREACH_FORWARD_ENABLED`, re-enable
Hermes's webhook and jobs. Replies the app stored meanwhile stay stored.

## After cutover

- Food bank stays closed to new batches until you set `OUTREACH_NEW_BATCH_TRACKS=YOUTH,ANIMAL_WELFARE,FOOD_BANK`.
- A complaint stops all sending until you acknowledge it on the Outreach page. The org stays suppressed either way.
- Anything held (failed send, stuck send, expired window, changed copy) emails an alert and waits for you on the Outreach page. Nothing retries on its own.
