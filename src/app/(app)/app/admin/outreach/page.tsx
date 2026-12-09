import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/server/auth';
import { isPlatformAdmin } from '@/server/domain/platform-admin';
import { OutreachAdminClient } from './outreach-admin-client';

export default async function OutreachAdminPage() {
	const session = await getServerSession(authOptions);
	const userId = session?.user?.id;
	if (!userId) redirect('/login?next=/app/admin/outreach');
	if (!(await isPlatformAdmin(userId))) redirect('/app');
	return <OutreachAdminClient />;
}
