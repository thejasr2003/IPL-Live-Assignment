'use client';
/** Top bar: brand, notification-stream status, user and log out. */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { displayName } from '@/lib/format';
import type { SocketStatus } from '@/hooks/useSocket';

export function Header({
  username,
  isAdmin,
  streamStatus,
  current,
}: {
  username: string;
  isAdmin: boolean;
  streamStatus: SocketStatus;
  current: 'dashboard' | 'admin';
}) {
  const router = useRouter();
  const live = streamStatus === 'open';

  async function logout() {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    router.replace('/login');
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-white">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-3 px-4 sm:px-6">
        <Link href="/" className="text-[15px]">
          <span className="font-black">IPL</span> Live
        </Link>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${live ? 'bg-win/10 text-win' : 'bg-amber-100 text-amber-700'}`}
          title="Real-time notification stream"
        >
          {live ? 'Stream live' : streamStatus === 'connecting' ? 'Connecting…' : 'Reconnecting…'}
        </span>
        <nav className="ml-auto flex items-center gap-3 text-sm">
          {isAdmin && (
            <Link
              href={current === 'admin' ? '/' : '/admin'}
              className="rounded-lg px-2.5 py-1.5 font-bold text-brand hover:bg-brand-soft"
            >
              {current === 'admin' ? 'Dashboard' : 'Admin panel'}
            </Link>
          )}
          <span className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">
              {username.charAt(0).toUpperCase()}
            </span>
            <span className="hidden font-bold sm:inline">{displayName(username)}</span>
          </span>
          <button onClick={logout} className="rounded-lg border border-line px-3 py-1.5 text-xs hover:bg-canvas">
            Log out
          </button>
        </nav>
      </div>
    </header>
  );
}
