import { redirect } from 'next/navigation';
import { AuthScreen } from '@/components/AuthScreen';
import { currentClaims } from '@/lib/session-server';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (await currentClaims()) redirect('/');
  return <AuthScreen />;
}
