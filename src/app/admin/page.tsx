import { redirect } from 'next/navigation';
import { AdminPanel } from '@/components/AdminPanel';
import { currentClaims } from '@/lib/session-server';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const claims = await currentClaims();
  if (!claims) redirect('/login');
  if (claims.role !== 'admin') redirect('/');
  return <AdminPanel />;
}
