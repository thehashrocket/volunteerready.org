import { normalizeEmail } from '@/server/domain/org-volunteer';
import {
	outreachApprovalHash,
	outreachIdempotencyKey,
	outreachMessageIdHeader,
} from '@/server/domain/outreach';
import {
	followUpScheduledFor,
	pacificDayBounds,
} from '@/server/domain/outreach-schedule';
import {
	batchGate,
	capRemaining,
	DUE_MESSAGES_PER_RUN,
	inSendHours,
	messageSkipReason,
	missingSenderConfig,
	nextTouch,
	planDetail,
	planLine,
	type RunGateResult,
	type SenderConfig,
	STUCK_SENDING_MINUTES,
	senderConfigFrom,
	t1WindowState,
	touchesFrom,
	WOULD_SEND_GATE,
	WOULD_SKIP_GATE,
} from '@/server/domain/outreach-sender';
import { sendOutreachSenderAlert } from '@/server/lib/admin-alerts';
import {
	deliveredMessageId,
	type OutreachEmail,
	sendOutreachEmail,
} from '@/server/lib/outreach-email';
import { outreachUnsubscribeUrl } from '@/server/lib/outreach-unsubscribe-token';
import {
	claimMessage,
	countSentBetween,
	createSendRun,
	type DueMessage,
	findBatchHashMessages,
	findBounceSuppressed,
	findDueMessages,
	findInboundForProspects,
	findLiveSuppressions,
	findOrgKeysWithSentT1,
	findPreviousSendRun,
	findUnacknowledgedComplaints,
	finishSendRun,
	holdBatchForSender,
	holdStuckSending,
	markMessageFailed,
	markMessageSent,
	reconcileOutreachComplaints,
	skipMessageAndLater,
} from '@/server/repositories/outreachSenderRepo';

/**
 * The outreach send run (#328), called by `/api/cron/outreach-send`. The
 * gates and their order are in `src/server/domain/outreach-sender.ts`.
 *
 * With `OUTREACH_SENDING_ENABLED` off the run is a dry run: it evaluates
 * every gate, writes nothing but its own `OutreachSendRun` row, and records
 * what it would have sent. That is the shadow run of the cutover plan.
 */

export type SenderDeps = {
	now?: () => Date;
	config?: SenderConfig;
	send?: (email: OutreachEmail) => Promise<string>;
	deliveredId?: (resendId: string) => Promise<string | null>;
	alert?: (input: { title: string; lines: string[] }) => Promise<void>;
};

export type SendRunSummary = {
	runId: string;
	outcome: 'COMPLETED' | 'BLOCKED' | 'FAILED';
	dryRun: boolean;
	sent: number;
	skipped: number;
	held: number;
	failed: number;
	wouldSend: number;
	gates: RunGateResult[];
};

const BRAKE_GATE = 'COMPLAINT_BRAKE';

function resolve(deps: SenderDeps) {
	return {
		now: deps.now ?? (() => new Date()),
		config:
			deps.config ??
			senderConfigFrom({
				OUTREACH_SENDING_ENABLED: process.env.OUTREACH_SENDING_ENABLED,
				OUTREACH_FROM_EMAIL: process.env.OUTREACH_FROM_EMAIL,
				OUTREACH_REPLY_TO: process.env.OUTREACH_REPLY_TO,
				OUTREACH_UNSUBSCRIBE_SECRET: process.env.OUTREACH_UNSUBSCRIBE_SECRET,
			}),
		send: deps.send ?? sendOutreachEmail,
		deliveredId: deps.deliveredId ?? deliveredMessageId,
		alert: deps.alert ?? sendOutreachSenderAlert,
	};
}

function brakeWasOn(gateResults: unknown): boolean {
	return (
		Array.isArray(gateResults) &&
		gateResults.some(
			(g) =>
				g && typeof g === 'object' && g.gate === BRAKE_GATE && g.ok === false,
		)
	);
}

export async function runOutreachSend(
	deps: SenderDeps = {},
): Promise<SendRunSummary> {
	const d = resolve(deps);
	const startedAt = d.now();
	const run = await createSendRun(startedAt);
	const dryRun = !d.config.sendingEnabled;
	const gates: RunGateResult[] = [
		{
			gate: 'KILL_SWITCH',
			ok: !dryRun,
			detail: dryRun ? 'OUTREACH_SENDING_ENABLED is off: dry run' : undefined,
		},
	];
	const summary: SendRunSummary = {
		runId: run.id,
		outcome: 'COMPLETED',
		dryRun,
		sent: 0,
		skipped: 0,
		held: 0,
		failed: 0,
		wouldSend: 0,
		gates,
	};
	const alerts: string[] = [];
	// A dry run's plan, for comparing the shadow run with Hermes.
	const wouldSend: string[] = [];
	const wouldSkip: string[] = [];

	const finish = async (outcome: SendRunSummary['outcome'], error?: string) => {
		summary.outcome = outcome;
		await finishSendRun(run.id, {
			outcome,
			gateResults: gates,
			sentCount: summary.sent,
			skippedCount: summary.skipped,
			failedCount: summary.failed,
			error: error ?? null,
			finishedAt: d.now(),
		});
		if (alerts.length > 0 && !dryRun) {
			await d.alert({ title: 'The send run needs a look', lines: alerts });
		}
		return summary;
	};

	try {
		// Run gates -------------------------------------------------------------
		const missing = missingSenderConfig(d.config);
		gates.push({
			gate: 'CONFIG',
			ok: missing.length === 0,
			detail: missing.length ? `unset: ${missing.join(', ')}` : undefined,
		});
		if (missing.length > 0 && !dryRun) {
			alerts.push(`Sending is on but ${missing.join(', ')} is unset.`);
			return await finish('BLOCKED');
		}

		const hoursOk = inSendHours(startedAt);
		gates.push({ gate: 'SEND_HOURS', ok: hoursOk });
		if (!hoursOk) return await finish('COMPLETED');

		const newComplaints = await reconcileOutreachComplaints();
		const unacked = await findUnacknowledgedComplaints();
		gates.push({
			gate: BRAKE_GATE,
			ok: unacked.length === 0,
			detail: unacked.length
				? `${unacked.length} unacknowledged complaint(s)`
				: undefined,
		});
		if (unacked.length > 0) {
			// Alert when the brake first engages, not on every 15-minute run.
			const previous = await findPreviousSendRun(run.id);
			if (newComplaints > 0 || !brakeWasOn(previous?.gateResults)) {
				alerts.push(
					`Complaint brake is on: ${unacked.length} unacknowledged complaint(s), first from ${unacked[0].email ?? unacked[0].orgKey ?? 'an unknown sender'}. Nothing sends until an admin acknowledges it.`,
				);
			}
			return await finish('BLOCKED');
		}

		if (!dryRun) {
			const stuck = await holdStuckSending(
				new Date(startedAt.getTime() - STUCK_SENDING_MINUTES * 60_000),
			);
			for (const m of stuck) {
				summary.held += 1;
				alerts.push(
					`${m.touch} to ${m.toEmail} was stuck in SENDING and is held. It may have gone out: check Resend before releasing it.`,
				);
			}
		}

		const { start, end } = pacificDayBounds(startedAt);
		let remaining = capRemaining(await countSentBetween(start, end));
		gates.push({
			gate: 'DAILY_CAP',
			ok: remaining > 0,
			detail: `${remaining} left`,
		});

		// Due messages ----------------------------------------------------------
		const due = await findDueMessages(startedAt, DUE_MESSAGES_PER_RUN);
		if (due.length === 0 || remaining === 0) return await finish('COMPLETED');

		const batchIds = [...new Set(due.map((m) => m.batch.id))];
		const hashMessages = await findBatchHashMessages(batchIds);
		const batchOk = new Map<string, boolean>();
		for (const id of batchIds) {
			const sample = due.find((m) => m.batch.id === id) as DueMessage;
			const gate = batchGate({
				status: sample.batch.status,
				approvalHash: sample.batch.approvalHash,
				currentHash: outreachApprovalHash(hashMessages.get(id) ?? []),
			});
			batchOk.set(id, gate.ok);
			if (!gate.ok && gate.reason === 'APPROVAL_HASH_MISMATCH') {
				gates.push({ gate: 'APPROVAL', ok: false, detail: id });
				if (
					!dryRun &&
					(await holdBatchForSender(id, 'APPROVAL_HASH_MISMATCH'))
				) {
					alerts.push(
						`Batch ${id} is held: its messages changed since approval. Re-approve it to send.`,
					);
				}
			}
		}

		const prospectIds = [...new Set(due.map((m) => m.prospect.id))];
		const emails = [...new Set(due.map((m) => normalizeEmail(m.toEmail)))];
		const orgKeys = [...new Set(due.map((m) => m.prospect.orgKey))];
		const [suppressions, bounced, inbound, orgsWithT1] = await Promise.all([
			findLiveSuppressions({ prospectIds, emails, orgKeys }),
			findBounceSuppressed(emails.map((e) => e.toLowerCase())),
			findInboundForProspects(prospectIds),
			findOrgKeysWithSentT1(orgKeys, prospectIds),
		]);

		const expiredBatches = new Set<string>();
		for (const m of due) {
			if (!batchOk.get(m.batch.id)) continue;

			if (m.touch === 'T1') {
				const state = t1WindowState(startedAt, {
					start: m.batch.windowStart,
					end: m.batch.windowEnd,
				});
				if (state === 'BEFORE') continue;
				if (state === 'EXPIRED') {
					// Hold the batch, not the message: re-approving it with a new
					// window (the approval page's Re-approve) re-dates every unsent
					// T1. Its follow-ups wait until then too.
					batchOk.set(m.batch.id, false);
					if (
						!dryRun &&
						(await holdBatchForSender(m.batch.id, 'WINDOW_EXPIRED'))
					) {
						expiredBatches.add(m.batch.id);
					}
					continue;
				}
			}

			const email = normalizeEmail(m.toEmail);
			const reason =
				m.prospect.deletedAt !== null
					? 'PROSPECT_DELETED'
					: messageSkipReason({
							touch: m.touch,
							track: m.batch.track,
							prospectStatus: m.prospect.status,
							suppressions: suppressions.filter(
								(s) =>
									s.prospectId === m.prospect.id ||
									s.email === email ||
									s.orgKey === m.prospect.orgKey,
							),
							bounceSuppressed: bounced.has(email.toLowerCase()),
							inboundClassifications: inbound
								.filter((i) => i.prospectId === m.prospect.id)
								.map((i) => i.classification),
							orgHadEarlierT1: orgsWithT1.has(m.prospect.orgKey),
						});
			if (reason) {
				summary.skipped += 1;
				if (dryRun) {
					wouldSkip.push(
						planLine({
							touch: m.touch,
							toEmail: m.toEmail,
							messageId: m.id,
							reason,
						}),
					);
				} else {
					await skipMessageAndLater({
						batchId: m.batch.id,
						prospectId: m.prospect.id,
						touches: touchesFrom(m.touch),
						reason,
					});
				}
				continue;
			}

			if (remaining === 0) break;
			// Two prospects with one org key (different tracks) can both be due:
			// the first T1 this run counts as the org's earlier T1 for the second.
			if (m.touch === 'T1') orgsWithT1.add(m.prospect.orgKey);
			if (dryRun) {
				wouldSend.push(
					planLine({ touch: m.touch, toEmail: m.toEmail, messageId: m.id }),
				);
				summary.wouldSend += 1;
				remaining -= 1;
				continue;
			}

			const header = outreachMessageIdHeader(m.id);
			if (!(await claimMessage(m.id, header, d.now()))) continue; // another run has it
			remaining -= 1;

			try {
				const resendId = await d.send({
					from: d.config.from as string,
					replyTo: d.config.replyTo as string,
					to: m.toEmail,
					subject: m.subject,
					text: m.text,
					html: m.html,
					messageIdHeader: header,
					unsubscribeUrl: outreachUnsubscribeUrl(
						d.config.unsubscribeSecret as string,
						m.id,
					),
					idempotencyKey: m.idempotencyKey || outreachIdempotencyKey(m.id),
				});
				const sentAt = d.now();
				const touch = nextTouch(m.batch.track, m.touch);
				const scheduledFor = touch
					? followUpScheduledFor({
							track: m.batch.track,
							touch,
							previousSentAt: sentAt,
							windowStart: m.batch.windowStart,
						})
					: null;
				const delivered = await d.deliveredId(resendId);
				await markMessageSent({
					messageId: m.id,
					prospectId: m.prospect.id,
					batchId: m.batch.id,
					resendId,
					sentAt,
					deliveredMessageId:
						delivered && delivered !== header ? delivered : null,
					next: touch && scheduledFor ? { touch, scheduledFor } : null,
				});
				summary.sent += 1;
			} catch (err) {
				// One failure doesn't stop the batch: hold this one, keep going.
				const message = err instanceof Error ? err.message : String(err);
				await markMessageFailed(m.id, message.slice(0, 1000));
				summary.failed += 1;
				alerts.push(
					`${m.touch} to ${m.toEmail} failed and is held: ${message}`,
				);
			}
		}

		for (const id of expiredBatches) {
			alerts.push(
				`Batch ${id}: its send window closed with first touches unsent. They are held; approve a new window to send them.`,
			);
		}
		if (dryRun) {
			gates.push({
				gate: WOULD_SEND_GATE,
				ok: true,
				detail: planDetail(wouldSend),
			});
			if (wouldSkip.length > 0) {
				gates.push({
					gate: WOULD_SKIP_GATE,
					ok: true,
					detail: planDetail(wouldSkip),
				});
			}
		}
		gates.push({
			gate: 'MESSAGES',
			ok: summary.failed === 0,
			detail: dryRun
				? `would send ${summary.wouldSend}, would skip ${summary.skipped}`
				: `sent ${summary.sent}, skipped ${summary.skipped}, held ${summary.held}, failed ${summary.failed}`,
		});
		return await finish('COMPLETED');
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		console.error('[outreach-send] run failed:', err);
		alerts.push(`The run failed: ${message}`);
		return await finish('FAILED', message.slice(0, 1000));
	}
}
