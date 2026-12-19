import { redirect } from 'next/navigation';
import { Dashboard } from '@/components/Dashboard';
import { currentClaims } from '@/lib/session-server';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  if (!(await currentClaims())) redirect('/login');
  return <Dashboard />;
}
