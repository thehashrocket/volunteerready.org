import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/server/auth';
import { isPlatformAdmin } from '@/server/domain/platform-admin';
import { OutreachBatchClient } from './outreach-batch-client';

export default async function OutreachBatchPage({
	params,
}: {
	params: Promise<{ batchId: string }>;
}) {
	const { batchId } = await params;
	const session = await getServerSession(authOptions);
	const userId = session?.user?.id;
	if (!userId)
		redirect(`/login?next=/app/admin/outreach/${encodeURIComponent(batchId)}`);
	if (!(await isPlatformAdmin(userId))) redirect('/app');
	return <OutreachBatchClient batchId={batchId} />;
}
