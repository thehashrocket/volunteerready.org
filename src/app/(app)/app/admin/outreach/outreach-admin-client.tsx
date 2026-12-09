'use client';

import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { usePendingIds } from '@/lib/hooks/use-pending-ids';
import { trpc } from '@/lib/trpc/client';
import {
	BATCH_STATUS_LABEL,
	BATCH_STATUS_VARIANT,
	CLASSIFICATION_LABEL,
	pacificDateTime,
	TRACK_LABEL,
} from './outreach-labels';

const TABS = {
	review: { label: 'Needs review', statuses: ['PENDING_APPROVAL', 'HELD'] },
	scheduled: { label: 'Approved', statuses: ['APPROVED', 'SENDING'] },
	history: { label: 'History', statuses: ['SENT', 'REJECTED'] },
} as const;
type TabKey = keyof typeof TABS | 'replies';

export function OutreachAdminClient() {
	const [tab, setTab] = useState<TabKey>('review');
	return (
		<div className="mx-auto max-w-5xl space-y-6 p-6">
			<PageHeader
				title="Outreach"
				description="Batches the agent drafted, waiting for a person. Nothing sends without an approval here."
			/>
			<Dashboard />
			<Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)}>
				<TabsList>
					{Object.entries(TABS).map(([key, t]) => (
						<TabsTrigger key={key} value={key}>
							{t.label}
						</TabsTrigger>
					))}
					<TabsTrigger value="replies">Replies</TabsTrigger>
				</TabsList>
				{Object.entries(TABS).map(([key, t]) => (
					<TabsContent key={key} value={key}>
						{tab === key ? <BatchList statuses={[...t.statuses]} /> : null}
					</TabsContent>
				))}
				<TabsContent value="replies">
					{tab === 'replies' ? <InboundList /> : null}
				</TabsContent>
			</Tabs>
		</div>
	);
}

function Dashboard() {
	const query = trpc.outreach.dashboard.useQuery();
	if (query.isLoading) return <Loading />;
	if (query.error) {
		return (
			<QueryErrorCard
				title="Couldn't load the outreach summary"
				message={safeErrorMessage(query.error)}
				onRetry={() => query.refetch()}
				isRetrying={query.isFetching}
			/>
		);
	}
	const d = query.data;
	if (!d) return null;
	return (
		<div className="space-y-4">
			<ComplaintAlert complaints={d.unacknowledgedComplaints} />
			<dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
				<Stat
					label="Needs review"
					value={
						(d.batchCounts.PENDING_APPROVAL ?? 0) + (d.batchCounts.HELD ?? 0)
					}
				/>
				<Stat
					label="Approved"
					value={(d.batchCounts.APPROVED ?? 0) + (d.batchCounts.SENDING ?? 0)}
				/>
				<Stat label="Sent today" value={`${d.sentToday} / ${d.dailyCap}`} />
				<Stat
					label="Bounces + complaints, 7 days"
					value={d.deliveryProblems.length}
				/>
			</dl>
			<Card className="gap-2 p-4">
				<h2 className="text-sm font-semibold">Last send runs</h2>
				{d.sendRuns.length === 0 ? (
					<p className="text-sm text-muted-foreground">
						The sender hasn't run yet.
					</p>
				) : (
					<ul className="divide-y text-sm">
						{d.sendRuns.map((r) => (
							<li key={r.id} className="space-y-1 py-2">
								<div className="flex flex-wrap items-center justify-between gap-2">
									<span className="font-mono tabular-nums">
										{pacificDateTime(r.startedAt)}
										{r.gates.some((g) => g.gate === 'KILL_SWITCH' && !g.ok)
											? ' · dry run'
											: ''}
									</span>
									<span>
										<Badge
											variant={
												r.outcome === 'COMPLETED'
													? 'success'
													: r.outcome === 'RUNNING'
														? 'info'
														: 'warning'
											}
										>
											{r.outcome.toLowerCase()}
										</Badge>{' '}
										<span className="font-mono tabular-nums text-muted-foreground">
											{r.sentCount} sent · {r.skippedCount} skipped ·{' '}
											{r.failedCount} failed
										</span>
									</span>
								</div>
								<RunGates gates={r.gates} />
							</li>
						))}
					</ul>
				)}
			</Card>
		</div>
	);
}

function Stat({ label, value }: { label: string; value: number | string }) {
	return (
		<Card className="gap-1 p-4">
			<dt className="text-xs text-muted-foreground">{label}</dt>
			<dd className="font-mono text-2xl tabular-nums">{value}</dd>
		</Card>
	);
}

function BatchList({
	statuses,
}: {
	statuses: (typeof TABS)[keyof typeof TABS]['statuses'][number][];
}) {
	const query = trpc.outreach.batches.useQuery({ statuses });
	if (query.isLoading) return <Loading />;
	if (query.error) {
		return (
			<QueryErrorCard
				title="Couldn't load batches"
				message={safeErrorMessage(query.error)}
				onRetry={() => query.refetch()}
				isRetrying={query.isFetching}
			/>
		);
	}
	const batches = query.data ?? [];
	if (batches.length === 0) {
		return (
			<p className="py-8 text-center text-sm text-muted-foreground">
				Nothing here.
			</p>
		);
	}
	return (
		<ul className="divide-y rounded-lg border">
			{batches.map((b) => (
				<li key={b.id}>
					<Link
						href={`/app/admin/outreach/${b.id}`}
						className="flex flex-wrap items-center justify-between gap-3 p-4 hover:bg-muted/50"
					>
						<span className="min-w-0">
							<span className="font-medium">{TRACK_LABEL[b.track]}</span>{' '}
							<span className="text-sm text-muted-foreground">
								· {b._count.messages} emails · drafted{' '}
								{pacificDateTime(b.createdAt)}
							</span>
							{b.heldReason ? (
								<span className="block text-sm text-muted-foreground">
									Held: {b.heldReason}
								</span>
							) : null}
							{b.status === 'REJECTED' && b.reviewNote ? (
								<span className="block text-sm text-muted-foreground">
									Rejected: {b.reviewNote}
								</span>
							) : null}
						</span>
						<span className="flex items-center gap-2">
							{b.windowStart ? (
								<span className="font-mono text-sm tabular-nums text-muted-foreground">
									{pacificDateTime(b.windowStart)}
								</span>
							) : null}
							<Badge variant={BATCH_STATUS_VARIANT[b.status]}>
								{BATCH_STATUS_LABEL[b.status]}
							</Badge>
						</span>
					</Link>
				</li>
			))}
		</ul>
	);
}

function InboundList() {
	const query = trpc.outreach.inbound.useQuery();
	if (query.isLoading) return <Loading />;
	if (query.error) {
		return (
			<QueryErrorCard
				title="Couldn't load replies"
				message={safeErrorMessage(query.error)}
				onRetry={() => query.refetch()}
				isRetrying={query.isFetching}
			/>
		);
	}
	const rows = query.data ?? [];
	if (rows.length === 0) {
		return (
			<p className="py-8 text-center text-sm text-muted-foreground">
				No replies yet.
			</p>
		);
	}
	return (
		<ul className="divide-y rounded-lg border">
			{rows.map((r) => (
				<li
					key={r.id}
					className="flex flex-wrap items-start justify-between gap-3 p-4 text-sm"
				>
					<span className="min-w-0">
						<span className="block font-medium break-words">
							{r.subject || '(no subject)'}
						</span>
						<span className="block text-muted-foreground break-all">
							{r.fromEmail}
							{r.prospect
								? ` · ${r.prospect.orgName}`
								: ' · no matching prospect'}
						</span>
					</span>
					<span className="flex items-center gap-2">
						<span className="font-mono tabular-nums text-muted-foreground">
							{pacificDateTime(r.receivedAt)}
						</span>
						<Badge variant={r.classification ? 'neutral' : 'pending'}>
							{r.classification
								? CLASSIFICATION_LABEL[r.classification]
								: 'Unclassified'}
						</Badge>
						{r.forwardedAt ? (
							<Badge
								variant="neutral"
								title={`Forwarded ${pacificDateTime(r.forwardedAt)}`}
							>
								Forwarded
							</Badge>
						) : null}
					</span>
				</li>
			))}
		</ul>
	);
}

function Loading() {
	return (
		<div
			className="flex justify-center py-8"
			role="status"
			aria-label="Loading"
		>
			<Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
		</div>
	);
}

type Complaint = {
	id: string;
	email: string | null;
	orgKey: string | null;
	createdAt: Date | string;
};

/**
 * The complaint brake (#328): the sender refuses to run while any complaint
 * is unacknowledged. Acknowledging doesn't lift the suppression; that address
 * and org stay off the list for good.
 */
function ComplaintAlert({ complaints }: { complaints: Complaint[] }) {
	const utils = trpc.useUtils();
	const pending = usePendingIds();
	const ack = trpc.outreach.acknowledgeComplaint.useMutation({
		onMutate: ({ suppressionId }) => pending.start(suppressionId),
		onSettled: (_d, _e, { suppressionId }) => pending.finish(suppressionId),
	});
	if (complaints.length === 0) return null;

	async function onAck(id: string) {
		try {
			await ack.mutateAsync({ suppressionId: id });
			toast.success('Complaint acknowledged.');
		} catch (err) {
			toast.error(
				safeCaughtErrorMessage(err) ?? "Couldn't acknowledge the complaint.",
			);
		}
		await utils.outreach.dashboard.invalidate();
	}

	return (
		<Card role="alert" className="gap-3 border-destructive/40 p-4 text-sm">
			<p>
				<strong>
					{complaints.length} unacknowledged complaint
					{complaints.length === 1 ? '' : 's'}.
				</strong>{' '}
				The sender stops all outreach until each is acknowledged. The address
				and organization stay suppressed either way.
			</p>
			<ul className="divide-y">
				{complaints.map((c) => (
					<li
						key={c.id}
						className="flex flex-wrap items-center justify-between gap-2 py-2"
					>
						<span className="min-w-0 break-all">
							{c.email ?? c.orgKey ?? 'Unknown recipient'}
							<span className="text-muted-foreground">
								{' '}
								· {pacificDateTime(c.createdAt)}
							</span>
						</span>
						<Button
							size="sm"
							variant="outline"
							disabled={pending.has(c.id)}
							onClick={() => onAck(c.id)}
						>
							{pending.has(c.id) ? (
								<Loader2 className="h-4 w-4 animate-spin" />
							) : null}
							Acknowledge
						</Button>
					</li>
				))}
			</ul>
		</Card>
	);
}

/**
 * A run's gate results. A dry run lists what it would send and skip, which
 * is what the shadow run is compared against Hermes with.
 */
function RunGates({
	gates,
}: {
	gates: { gate: string; ok: boolean; detail?: string }[];
}) {
	// The kill switch is the "dry run" label on the row already.
	const shown = gates.filter((g) => g.detail && g.gate !== 'KILL_SWITCH');
	if (shown.length === 0) return null;
	return (
		<details className="text-xs">
			<summary className="cursor-pointer text-muted-foreground">
				Gates and plan
			</summary>
			<dl className="mt-2 space-y-2">
				{shown.map((g) => (
					<div key={g.gate}>
						<dt className="font-medium">
							{g.gate} {g.ok ? '' : '(stopped)'}
						</dt>
						<dd className="whitespace-pre-wrap break-all font-mono text-muted-foreground">
							{g.detail}
						</dd>
					</div>
				))}
			</dl>
		</details>
	);
}
