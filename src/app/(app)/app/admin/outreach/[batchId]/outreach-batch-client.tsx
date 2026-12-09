'use client';

import type { inferRouterOutputs } from '@trpc/server';
import { ArrowLeft, ExternalLink, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
	QueryErrorCard,
	safeCaughtErrorMessage,
	safeErrorMessage,
} from '@/components/app/query-error-card';
import { PageHeader } from '@/components/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { usePendingIds } from '@/lib/hooks/use-pending-ids';
import { trpc } from '@/lib/trpc/client';
import type { AppRouter } from '@/server/trpc/root';
import {
	BATCH_STATUS_LABEL,
	BATCH_STATUS_VARIANT,
	MESSAGE_STATUS_VARIANT,
	pacificDate,
	pacificDateTime,
	TRACK_LABEL,
} from '../outreach-labels';

type Batch = inferRouterOutputs<AppRouter>['outreach']['batch'];
type Message = Batch['messages'][number];
type Evidence = { url?: string; quote?: string; observedAt?: string };

export function OutreachBatchClient({ batchId }: { batchId: string }) {
	const query = trpc.outreach.batch.useQuery({ batchId });

	return (
		<div className="mx-auto max-w-5xl space-y-6 p-6">
			<Link
				href="/app/admin/outreach"
				className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
			>
				<ArrowLeft className="h-4 w-4" /> All batches
			</Link>
			{query.isLoading ? (
				<div
					className="flex justify-center py-8"
					role="status"
					aria-label="Loading"
				>
					<Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
				</div>
			) : query.error ? (
				<QueryErrorCard
					title="Couldn't load this batch"
					message={safeErrorMessage(query.error)}
					onRetry={() => query.refetch()}
					isRetrying={query.isFetching}
				/>
			) : query.data ? (
				<BatchView batch={query.data} />
			) : null}
		</div>
	);
}

function BatchView({ batch }: { batch: Batch }) {
	const byProspect = new Map<string, Message[]>();
	for (const m of batch.messages) {
		const list = byProspect.get(m.prospect.id) ?? [];
		list.push(m);
		byProspect.set(m.prospect.id, list);
	}
	const live = batch.messages.filter((m) => m.status !== 'SKIPPED').length;

	return (
		<>
			<PageHeader
				title={`${TRACK_LABEL[batch.track]} batch`}
				description={`${byProspect.size} organizations · ${live} emails · drafted ${pacificDateTime(batch.createdAt)}`}
				actions={
					<Badge variant={BATCH_STATUS_VARIANT[batch.status]}>
						{BATCH_STATUS_LABEL[batch.status]}
					</Badge>
				}
			/>
			<StatusNotes batch={batch} />
			<BatchActions batch={batch} />
			<section aria-label="Messages" className="space-y-4">
				{[...byProspect.values()].map((messages) => (
					<ProspectCard
						key={messages[0].prospect.id}
						batch={batch}
						messages={messages}
					/>
				))}
			</section>
		</>
	);
}

function StatusNotes({ batch }: { batch: Batch }) {
	const notes: string[] = [];
	if (batch.approvedAt) {
		const who = batch.approvedBy?.name ?? batch.approvedBy?.email ?? 'someone';
		notes.push(`Approved by ${who} on ${pacificDateTime(batch.approvedAt)}.`);
		if (!batch.approvalMatches) {
			notes.push(
				'The copy changed since that approval, so it no longer covers this batch.',
			);
		}
	}
	if (batch.windowStart) {
		notes.push(
			`First touches go out between ${pacificDateTime(batch.windowStart)} and ${pacificDateTime(batch.windowEnd)}.`,
		);
	}
	if (batch.heldReason) notes.push(`Held: ${batch.heldReason}`);
	if (batch.reviewNote) notes.push(`Rejected: ${batch.reviewNote}`);
	if (batch.source === 'IMPORT')
		notes.push('Imported from Hermes as history. Nothing here is ever sent.');
	if (notes.length === 0) return null;
	return (
		<Card className="gap-1 p-4 text-sm">
			{notes.map((n) => (
				<p key={n}>{n}</p>
			))}
		</Card>
	);
}

// ---------------------------------------------------------------------------
// Batch actions
// ---------------------------------------------------------------------------

function useRefresh(batchId: string) {
	const utils = trpc.useUtils();
	return async () => {
		await Promise.all([
			utils.outreach.batch.invalidate({ batchId }),
			utils.outreach.batches.invalidate(),
			utils.outreach.dashboard.invalidate(),
		]);
	};
}

function BatchActions({ batch }: { batch: Batch }) {
	const refresh = useRefresh(batch.id);
	const [date, setDate] = useState(batch.suggestedWindow.date);
	const [start, setStart] = useState(batch.suggestedWindow.start);
	const [end, setEnd] = useState(batch.suggestedWindow.end);
	const [dialog, setDialog] = useState<'reject' | 'hold' | null>(null);
	const approve = trpc.outreach.approve.useMutation();

	if (!batch.actions.approve && !batch.actions.reject && !batch.actions.hold)
		return null;

	async function onApprove(event: React.FormEvent) {
		event.preventDefault();
		try {
			await approve.mutateAsync({
				batchId: batch.id,
				date,
				start,
				end,
				expectedHash: batch.currentHash,
			});
			toast.success('Batch approved.');
			await refresh();
		} catch (err) {
			toast.error(safeCaughtErrorMessage(err) ?? "Couldn't approve the batch.");
			await refresh();
		}
	}

	return (
		<Card className="gap-4 p-4">
			{batch.actions.approve ? (
				<form onSubmit={onApprove} className="flex flex-wrap items-end gap-3">
					<div className="grid gap-1">
						<Label htmlFor="window-date">Send day (Pacific)</Label>
						<Input
							id="window-date"
							type="date"
							value={date}
							onChange={(e) => setDate(e.target.value)}
							required
						/>
					</div>
					<div className="grid gap-1">
						<Label htmlFor="window-start">From</Label>
						<Input
							id="window-start"
							type="time"
							value={start}
							onChange={(e) => setStart(e.target.value)}
							required
						/>
					</div>
					<div className="grid gap-1">
						<Label htmlFor="window-end">To</Label>
						<Input
							id="window-end"
							type="time"
							value={end}
							onChange={(e) => setEnd(e.target.value)}
							required
						/>
					</div>
					<Button type="submit" disabled={approve.isPending}>
						{batch.status === 'HELD' ? 'Re-approve' : 'Approve'}
					</Button>
				</form>
			) : null}
			<div className="flex flex-wrap gap-2">
				{batch.actions.reject ? (
					<Button variant="outline" onClick={() => setDialog('reject')}>
						Reject
					</Button>
				) : null}
				{batch.actions.hold ? (
					<Button variant="outline" onClick={() => setDialog('hold')}>
						Hold
					</Button>
				) : null}
			</div>
			<NoteDialog
				batchId={batch.id}
				kind={dialog}
				onClose={() => setDialog(null)}
				onDone={refresh}
			/>
		</Card>
	);
}

function NoteDialog({
	batchId,
	kind,
	onClose,
	onDone,
}: {
	batchId: string;
	kind: 'reject' | 'hold' | null;
	onClose: () => void;
	onDone: () => Promise<void>;
}) {
	const [text, setText] = useState('');
	const reject = trpc.outreach.reject.useMutation();
	const hold = trpc.outreach.hold.useMutation();
	const pending = reject.isPending || hold.isPending;

	useEffect(() => {
		if (kind) setText('');
	}, [kind]);

	async function submit(event: React.FormEvent) {
		event.preventDefault();
		try {
			if (kind === 'reject') {
				await reject.mutateAsync({ batchId, note: text });
				toast.success('Batch rejected. The agent can read your note.');
			} else {
				await hold.mutateAsync({ batchId, reason: text });
				toast.success(
					'Batch held. Nothing more goes out until it is re-approved.',
				);
			}
			onClose();
			await onDone();
		} catch (err) {
			toast.error(safeCaughtErrorMessage(err) ?? 'That didn’t work.');
		}
	}

	return (
		<Dialog
			open={kind !== null}
			onOpenChange={(open) => (!open && !pending ? onClose() : undefined)}
		>
			<DialogContent>
				<form onSubmit={submit} className="grid gap-4">
					<DialogHeader>
						<DialogTitle>
							{kind === 'reject' ? 'Reject this batch' : 'Hold this batch'}
						</DialogTitle>
						<DialogDescription>
							{kind === 'reject'
								? 'The agent reads this note and can draft these organizations again.'
								: 'Nothing else in this batch sends until you re-approve it with a new window.'}
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-1">
						<Label htmlFor="batch-note">
							{kind === 'reject' ? 'Why' : 'Reason'}
						</Label>
						<Textarea
							id="batch-note"
							value={text}
							onChange={(e) => setText(e.target.value)}
							required
							rows={4}
						/>
					</div>
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={onClose}
							disabled={pending}
						>
							Cancel
						</Button>
						<Button
							type="submit"
							variant={kind === 'reject' ? 'destructive' : 'default'}
							disabled={pending || !text.trim()}
						>
							{kind === 'reject' ? 'Reject' : 'Hold'}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

// ---------------------------------------------------------------------------
// One organization's messages
// ---------------------------------------------------------------------------

function ProspectCard({
	batch,
	messages,
}: {
	batch: Batch;
	messages: Message[];
}) {
	const p = messages[0].prospect;
	const evidence = Array.isArray(p.evidence) ? (p.evidence as Evidence[]) : [];
	const warnings = Array.isArray(p.warnings) ? (p.warnings as string[]) : [];
	const [editing, setEditing] = useState<Message | null>(null);
	const pending = usePendingIds();
	const remove = trpc.outreach.removeMessage.useMutation({
		onMutate: ({ messageId }) => pending.start(messageId),
		onSettled: (_d, _e, { messageId }) => pending.finish(messageId),
	});
	const refresh = useRefresh(batch.id);

	async function onRemove(m: Message) {
		try {
			const { removed } = await remove.mutateAsync({ messageId: m.id });
			toast.success(
				m.touch === 'T1'
					? `${p.orgName} removed from this batch.`
					: `Removed ${removed} follow-up${removed === 1 ? '' : 's'}.`,
			);
		} catch (err) {
			toast.error(safeCaughtErrorMessage(err) ?? "Couldn't remove it.");
		}
		await refresh();
	}

	return (
		<Card className="gap-4 p-4">
			<header className="space-y-1">
				<h2 className="text-base font-semibold break-words">{p.orgName}</h2>
				<p className="text-sm text-muted-foreground">
					{[p.segment, p.county, p.state].filter(Boolean).join(' · ')}
					{p.contactName
						? ` · ${p.contactName}${p.contactRole ? `, ${p.contactRole}` : ''}`
						: ''}
				</p>
				{p.website ? (
					<a
						href={p.website}
						target="_blank"
						rel="noreferrer noopener"
						className="inline-flex items-center gap-1 text-sm text-primary hover:underline break-all"
					>
						{p.website} <ExternalLink className="h-3 w-3" />
					</a>
				) : null}
			</header>
			{warnings.length > 0 ? (
				<ul className="space-y-1 rounded-md border border-warning/30 bg-warning-muted p-3 text-sm">
					{warnings.map((w) => (
						<li key={w}>⚠ {w}</li>
					))}
				</ul>
			) : null}
			{evidence.length > 0 ? (
				<details className="text-sm">
					<summary className="cursor-pointer text-muted-foreground">
						Evidence ({evidence.length})
					</summary>
					<ul className="mt-2 space-y-2">
						{evidence.map((e, i) => (
							<li key={`${e.url}-${i}`}>
								{e.url ? (
									<a
										href={e.url}
										target="_blank"
										rel="noreferrer noopener"
										className="text-primary hover:underline break-all"
									>
										{e.url}
									</a>
								) : null}
								{e.quote ? (
									<blockquote className="border-l-2 pl-2 text-muted-foreground">
										{e.quote}
									</blockquote>
								) : null}
								{e.observedAt ? (
									<span className="text-xs text-muted-foreground">
										Seen {e.observedAt}
									</span>
								) : null}
							</li>
						))}
					</ul>
				</details>
			) : null}
			<ol className="space-y-4">
				{messages.map((m) => (
					<li key={m.id} className="space-y-2 rounded-md border p-3">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<span className="text-sm">
								<strong>{m.touch}</strong>{' '}
								<span className="text-muted-foreground">
									to {m.toEmail} ·{' '}
									{m.sentAt
										? `sent ${pacificDateTime(m.sentAt)}`
										: m.scheduledFor
											? `scheduled ${pacificDateTime(m.scheduledFor)}`
											: batch.projectedDates[m.touch]
												? `about ${pacificDate(batch.projectedDates[m.touch])}`
												: 'not scheduled'}
								</span>
							</span>
							<span className="flex items-center gap-2">
								<Badge variant={MESSAGE_STATUS_VARIANT[m.status]}>
									{m.status.toLowerCase()}
								</Badge>
								{m.editable ? (
									<Button
										size="sm"
										variant="outline"
										onClick={() => setEditing(m)}
									>
										Edit
									</Button>
								) : null}
								{batch.actions.remove && m.editable ? (
									<Button
										size="sm"
										variant="outline"
										disabled={pending.has(m.id)}
										onClick={() => onRemove(m)}
										aria-label={`Remove the ${m.touch} to ${p.orgName}${m.touch === 'T1' ? ' and its follow-ups' : ''}`}
									>
										Remove
									</Button>
								) : null}
							</span>
						</div>
						{m.skipReason ? (
							<p className="text-xs text-muted-foreground">{m.skipReason}</p>
						) : null}
						<p className="font-medium break-words">{m.subject}</p>
						<details>
							<summary className="cursor-pointer text-sm text-muted-foreground">
								Text and HTML
							</summary>
							<pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap rounded bg-muted p-3 font-mono text-xs">
								{m.text}
							</pre>
							{/* sandbox="" : no scripts, no forms, no same-origin. The HTML is the agent's, rendered as the recipient will see it. */}
							<iframe
								title={`${m.touch} to ${p.orgName}, as HTML`}
								sandbox=""
								srcDoc={m.html}
								className="mt-2 h-80 w-full rounded border bg-white"
							/>
						</details>
					</li>
				))}
			</ol>
			<EditDialog
				message={editing}
				onClose={() => setEditing(null)}
				onDone={refresh}
			/>
		</Card>
	);
}

function EditDialog({
	message,
	onClose,
	onDone,
}: {
	message: Message | null;
	onClose: () => void;
	onDone: () => Promise<void>;
}) {
	const [subject, setSubject] = useState('');
	const [text, setText] = useState('');
	const [html, setHtml] = useState('');
	const edit = trpc.outreach.editMessage.useMutation();

	useEffect(() => {
		if (message) {
			setSubject(message.subject);
			setText(message.text);
			setHtml(message.html);
		}
	}, [message]);

	async function submit(event: React.FormEvent) {
		event.preventDefault();
		if (!message) return;
		try {
			await edit.mutateAsync({ messageId: message.id, subject, text, html });
			toast.success('Saved. The batch needs approving again.');
			onClose();
			await onDone();
		} catch (err) {
			toast.error(safeCaughtErrorMessage(err) ?? "Couldn't save the edit.");
		}
	}

	return (
		<Dialog
			open={message !== null}
			onOpenChange={(open) =>
				!open && !edit.isPending ? onClose() : undefined
			}
		>
			<DialogContent className="sm:max-w-3xl">
				<form onSubmit={submit} className="grid gap-4">
					<DialogHeader>
						<DialogTitle>Edit {message?.touch}</DialogTitle>
						<DialogDescription>
							Saving sends the whole batch back for approval, because the
							approval covered the old words.
						</DialogDescription>
					</DialogHeader>
					<div className="grid gap-1">
						<Label htmlFor="edit-subject">Subject</Label>
						<Input
							id="edit-subject"
							value={subject}
							onChange={(e) => setSubject(e.target.value)}
							required
						/>
					</div>
					<div className="grid gap-1">
						<Label htmlFor="edit-text">Text</Label>
						<Textarea
							id="edit-text"
							value={text}
							onChange={(e) => setText(e.target.value)}
							rows={10}
							className="font-mono text-xs"
							required
						/>
					</div>
					<div className="grid gap-1">
						<Label htmlFor="edit-html">HTML</Label>
						<Textarea
							id="edit-html"
							value={html}
							onChange={(e) => setHtml(e.target.value)}
							rows={10}
							className="font-mono text-xs"
							required
						/>
					</div>
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={onClose}
							disabled={edit.isPending}
						>
							Cancel
						</Button>
						<Button type="submit" disabled={edit.isPending}>
							Save
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
