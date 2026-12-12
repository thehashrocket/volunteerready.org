'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { safeErrorMessage } from '@/components/app/query-error-card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { trpc } from '@/lib/trpc/client';
import {
	SHIFT_MESSAGE_BODY_MAX,
	SHIFT_MESSAGE_SUBJECT_MAX,
} from '@/server/domain/shift-message';

/**
 * Inline composer in the shift dialog: one email to everyone CONFIRMED on the
 * shift. Replies go to the coordinator who sent it (set server-side).
 */
export function EmailShiftVolunteersForm({
	shiftId,
	shiftTitle,
	recipientCount,
	onDone,
}: {
	shiftId: string;
	shiftTitle: string;
	recipientCount: number;
	onDone: () => void;
}) {
	const [subject, setSubject] = useState(`About your shift: ${shiftTitle}`);
	const [body, setBody] = useState('');

	const send = trpc.shifts.emailConfirmed.useMutation({
		onSuccess: ({ sent, failed, noEmail }) => {
			const missed = failed + noEmail;
			const sentCopy =
				sent === 1 ? 'Sent to 1 volunteer' : `Sent to ${sent} volunteers`;
			if (missed > 0) {
				toast.warning(
					`${sentCopy}. ${missed} couldn’t be emailed; reach them another way.`,
				);
			} else {
				toast.success(`${sentCopy}.`);
			}
			onDone();
		},
		onError: (err) =>
			toast.error(safeErrorMessage(err) ?? 'Could not send that email.'),
	});

	const canSend =
		subject.trim().length > 0 && body.trim().length > 0 && !send.isPending;

	return (
		<form
			className="space-y-3 rounded-lg border p-4"
			onSubmit={(e) => {
				e.preventDefault();
				if (canSend) send.mutate({ shiftId, subject, body });
			}}
		>
			<div className="space-y-1">
				<Label htmlFor="shift-email-subject">Subject</Label>
				<Input
					id="shift-email-subject"
					value={subject}
					maxLength={SHIFT_MESSAGE_SUBJECT_MAX}
					onChange={(e) => setSubject(e.target.value)}
				/>
			</div>
			<div className="space-y-1">
				<Label htmlFor="shift-email-body">Message</Label>
				<Textarea
					id="shift-email-body"
					rows={5}
					value={body}
					maxLength={SHIFT_MESSAGE_BODY_MAX}
					onChange={(e) => setBody(e.target.value)}
					placeholder="Pickup address, timing changes, what to bring…"
				/>
			</div>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<p className="text-muted-foreground text-sm">
					{recipientCount === 1
						? 'Goes to the 1 confirmed volunteer.'
						: `Goes to all ${recipientCount} confirmed volunteers.`}{' '}
					Replies come to you.
				</p>
				<div className="flex gap-2">
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={onDone}
						disabled={send.isPending}
					>
						Cancel
					</Button>
					<Button type="submit" size="sm" disabled={!canSend}>
						{send.isPending ? 'Sending…' : 'Send email'}
					</Button>
				</div>
			</div>
		</form>
	);
}
