'use client';
/** Right-hand panel: All / Unread tabs, Mark all read, grouped notification cards. */
import { useState } from 'react';
import { FIELD_LABELS } from '@/lib/fields';
import { timeAgo } from '@/lib/format';
import { notificationTitle } from '@/lib/notify';
import type { NotificationDTO } from '@/lib/types';
import { useNow } from '@/hooks/useNow';
import { TeamBadge } from './TeamBadge';

function NotificationCard({ n, now }: { n: NotificationDTO; now: number }) {
  const single = n.changes.length === 1;
  return (
    <li className="slide-in flex gap-3 border-b border-line px-4 py-3.5 last:border-0">
      <TeamBadge short={n.teamShort} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-bold">{notificationTitle(n.changes)}</p>
          {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand" aria-label="Unread" />}
        </div>
        {single ? (
          <p className="text-sm font-black break-words">{String(n.changes[0].value ?? '—')}</p>
        ) : (
          <dl className="mt-1.5 space-y-1 text-xs">
            {n.changes.map((c) => (
              <div key={c.field} className="grid grid-cols-[1fr_1.2fr] gap-2 rounded-md bg-canvas px-2.5 py-1.5">
                <dt className="text-muted">{FIELD_LABELS[c.field]}</dt>
                <dd className="font-black break-words">{String(c.value ?? '—')}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="mt-1 text-[11px] text-muted">
          {n.teamName} · <time dateTime={n.createdAt}>{timeAgo(n.createdAt, now)}</time>
        </p>
      </div>
    </li>
  );
}

export function NotificationsPanel({
  notifications,
  unreadCount,
  total,
  loadingMore,
  error,
  onMarkAllRead,
  onLoadMore,
}: {
  notifications: NotificationDTO[];
  unreadCount: number;
  total: number;
  loadingMore: boolean;
  error: string;
  onMarkAllRead: () => void;
  onLoadMore: () => void;
}) {
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const now = useNow(60_000);
  const shown = tab === 'all' ? notifications : notifications.filter((n) => !n.read);

  const tabClass = (active: boolean) =>
    `flex items-center justify-center gap-2 rounded-md py-1.5 text-sm transition ${active ? 'bg-white font-bold text-brand shadow-sm' : 'text-ink/70 hover:text-ink'}`;
  const countClass = 'rounded-full bg-canvas px-1.5 text-[10px] font-bold text-muted';

  return (
    <aside className="flex max-h-[calc(100vh-5rem)] flex-col overflow-hidden rounded-xl border border-line bg-white lg:sticky lg:top-[4.5rem]">
      <div className="flex items-center justify-between px-4 pt-4">
        <h2 className="font-black">Notifications</h2>
        <button
          onClick={onMarkAllRead}
          disabled={unreadCount === 0}
          className="text-xs font-bold text-brand hover:underline disabled:cursor-default disabled:text-muted disabled:no-underline"
        >
          Mark all read
        </button>
      </div>
      <div className="mx-4 mt-3 grid grid-cols-2 rounded-lg bg-canvas p-0.5" role="tablist">
        <button role="tab" aria-selected={tab === 'all'} className={tabClass(tab === 'all')} onClick={() => setTab('all')}>
          All <span className={countClass}>{total}</span>
        </button>
        <button role="tab" aria-selected={tab === 'unread'} className={tabClass(tab === 'unread')} onClick={() => setTab('unread')}>
          Unread <span className={countClass}>{unreadCount}</span>
        </button>
      </div>
      {error && <p className="mx-4 mt-3 rounded-lg bg-live/10 px-3 py-2 text-xs text-live">{error}</p>}
      <ul className="mt-2 flex-1 overflow-y-auto" aria-live="polite">
        {shown.length === 0 && (
          <li className="px-4 py-10 text-center text-sm text-muted">
            {tab === 'unread' ? "You're all caught up." : 'No notifications yet. Follow a team to get updates.'}
          </li>
        )}
        {shown.map((n) => (
          <NotificationCard key={n.id} n={n} now={now} />
        ))}
        {tab === 'all' && notifications.length < total && (
          <li className="p-3 text-center">
            <button onClick={onLoadMore} disabled={loadingMore} className="text-xs font-bold text-brand hover:underline disabled:opacity-60">
              {loadingMore ? 'Loading…' : 'Load older'}
            </button>
          </li>
        )}
      </ul>
    </aside>
  );
}
