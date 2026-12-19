'use client';
/**
 * The main screen (Figures 3 and 4). Loads the user, teams and saved notifications over
 * REST, then stays current through two WebSockets:
 *   /ws/notifications — new notifications and team changes, pushed with no refresh;
 *   /ws/score         — the live scorecard.
 * On every (re)connect it refetches notifications, so nothing is missed while offline.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import type { FollowableField, TrackedField } from '@/lib/fields';
import { displayName, greeting, plural } from '@/lib/format';
import type {
  NotificationDTO,
  NotificationSocketMessage,
  ScoreDTO,
  ScoreSocketMessage,
  TeamDTO,
  UserDTO,
} from '@/lib/types';
import { useSocket } from '@/hooks/useSocket';
import { DiscoverTeams } from './DiscoverTeams';
import { Header } from './Header';
import { NotificationsPanel } from './NotificationsPanel';
import { Scorecard } from './Scorecard';
import { SeasonRecord } from './SeasonRecord';
import { TeamCard, type Flash } from './TeamCard';
import { TitlesChart } from './TitlesChart';

interface NotificationsResponse {
  notifications: NotificationDTO[];
  unreadCount: number;
  total: number;
}

const TEAM_FIELDS: TrackedField[] = ['name', 'short', 'captain', 'headCoach', 'homeGround', 'titles', 'wins', 'losses', 'points'];

export function Dashboard() {
  const router = useRouter();
  const [user, setUser] = useState<UserDTO | null>(null);
  const [teams, setTeams] = useState<TeamDTO[]>([]);
  const [notifications, setNotifications] = useState<NotificationDTO[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [total, setTotal] = useState(0);
  const [score, setScore] = useState<ScoreDTO | null>(null);
  const [flashes, setFlashes] = useState<Record<string, Flash>>({});
  const [busyTeams, setBusyTeams] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [panelError, setPanelError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const flashTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const teamsRef = useRef<TeamDTO[]>([]);
  useEffect(() => {
    teamsRef.current = teams;
  }, [teams]);

  const loadNotifications = useCallback(async () => {
    try {
      const data = await api<NotificationsResponse>('/api/notifications?limit=50');
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
      setTotal(data.total);
      setPanelError('');
    } catch (err) {
      setPanelError((err as ApiError).message);
    }
  }, []);

  useEffect(() => {
    Promise.all([api<{ user: UserDTO }>('/api/me'), api<{ teams: TeamDTO[] }>('/api/teams'), loadNotifications()])
      .then(([me, t]) => {
        setUser(me.user);
        setTeams(t.teams);
        setLoaded(true);
      })
      .catch((err) => setError((err as ApiError).message));
  }, [loadNotifications]);

  useEffect(() => {
    const timers = flashTimers.current;
    return () => Object.values(timers).forEach(clearTimeout);
  }, []);

  function flashTeam(teamId: string, fields: TrackedField[]) {
    setFlashes((f) => ({ ...f, [teamId]: { key: Date.now(), fields } }));
    clearTimeout(flashTimers.current[teamId]);
    flashTimers.current[teamId] = setTimeout(() => {
      setFlashes(({ [teamId]: _, ...rest }) => rest);
    }, 2500);
  }

  const streamStatus = useSocket<NotificationSocketMessage>(user ? '/ws/notifications' : null, {
    onOpen: loadNotifications,
    onMessage: (msg) => {
      if (msg.type === 'notification') {
        const n = msg.notification;
        setNotifications((list) => (list.some((x) => x.id === n.id) ? list : [n, ...list]));
        setUnreadCount((c) => c + (n.read ? 0 : 1));
        setTotal((c) => c + 1);
      } else if (msg.type === 'team.updated') {
        const before = teamsRef.current.find((t) => t.id === msg.team.id);
        const changed = before ? TEAM_FIELDS.filter((f) => before[f] !== msg.team[f]) : [];
        if (changed.length > 0) flashTeam(msg.team.id, changed);
        setTeams((list) => list.map((t) => (t.id === msg.team.id ? msg.team : t)));
      } else if (msg.type === 'session.expired') {
        router.replace('/login');
      }
    },
    // If the socket keeps closing, check the session; api() redirects to /login on 401.
    onClose: () => void api('/api/me').catch(() => {}),
  });

  const scoreStatus = useSocket<ScoreSocketMessage>('/ws/score', {
    onMessage: (msg) => setScore(msg.type === 'score' ? msg.score : null),
  });

  const followedIds = useMemo(() => new Set(user?.subscriptions.map((s) => s.teamId) ?? []), [user]);
  const followed = useMemo(
    () =>
      (user?.subscriptions ?? [])
        .map((s) => ({ sub: s, team: teams.find((t) => t.id === s.teamId) }))
        .filter((x): x is { sub: UserDTO['subscriptions'][number]; team: TeamDTO } => !!x.team),
    [user, teams],
  );
  const discover = useMemo(() => teams.filter((t) => !followedIds.has(t.id)), [teams, followedIds]);
  const countByTeam = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const n of notifications) counts[n.teamId] = (counts[n.teamId] ?? 0) + 1;
    return counts;
  }, [notifications]);

  async function withTeamBusy(teamId: string, action: () => Promise<{ user: UserDTO }>) {
    setBusyTeams((s) => new Set(s).add(teamId));
    setError('');
    try {
      const res = await action();
      setUser(res.user);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusyTeams((s) => {
        const next = new Set(s);
        next.delete(teamId);
        return next;
      });
    }
  }

  const follow = (teamId: string) =>
    withTeamBusy(teamId, () => api(`/api/subscriptions/${teamId}`, { method: 'PUT', body: { fields: [] } }));
  const unfollow = (teamId: string) => withTeamBusy(teamId, () => api(`/api/subscriptions/${teamId}`, { method: 'DELETE' }));
  const setFields = (teamId: string, fields: FollowableField[]) =>
    withTeamBusy(teamId, () => api(`/api/subscriptions/${teamId}`, { method: 'PUT', body: { fields } }));

  async function markAllRead() {
    const previous = { notifications, unreadCount };
    setNotifications((list) => list.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
    try {
      await api('/api/notifications/read-all', { method: 'POST' });
    } catch (err) {
      setNotifications(previous.notifications);
      setUnreadCount(previous.unreadCount);
      setPanelError((err as ApiError).message);
    }
  }

  async function loadMore() {
    const oldest = notifications[notifications.length - 1];
    if (!oldest) return;
    setLoadingMore(true);
    try {
      const data = await api<NotificationsResponse>(`/api/notifications?limit=50&before=${encodeURIComponent(oldest.createdAt)}`);
      setNotifications((list) => [...list, ...data.notifications.filter((n) => !list.some((x) => x.id === n.id))]);
    } catch (err) {
      setPanelError((err as ApiError).message);
    } finally {
      setLoadingMore(false);
    }
  }

  if (!loaded || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-sm text-muted">
        {error ? (
          <p className="rounded-lg bg-live/10 px-4 py-3 text-live">
            {error}{' '}
            <button className="font-bold underline" onClick={() => window.location.reload()}>
              Retry
            </button>
          </p>
        ) : (
          'Loading your teams…'
        )}
      </div>
    );
  }

  return (
    <>
      <Header username={user.username} isAdmin={user.role === 'admin'} streamStatus={streamStatus} current="dashboard" />
      <div className="mx-auto grid max-w-[1440px] gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <main className="min-w-0 space-y-6">
          <div>
            <h1 className="text-2xl font-black">
              {greeting()}, {displayName(user.username)}
            </h1>
            <p className="text-sm text-muted">
              Following {plural(followed.length, 'team')} ·{' '}
              {unreadCount === 0 ? 'all caught up' : `${unreadCount} unread`}
            </p>
          </div>

          {error && (
            <p role="alert" className="rounded-lg bg-live/10 px-4 py-2.5 text-sm text-live">
              {error}
            </p>
          )}

          <Scorecard score={score} status={scoreStatus} />

          <section>
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="text-lg font-black">My teams</h2>
              <span className="text-xs text-muted">
                {followed.length} of {teams.length} subscribed
              </span>
            </div>
            {followed.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line bg-white p-6 text-sm text-muted">
                You are not following any team yet. Pick one from <b>Discover teams</b> below.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {followed.map(({ sub, team }) => (
                  <TeamCard
                    key={team.id}
                    team={team}
                    fields={sub.fields}
                    notificationCount={countByTeam[team.id] ?? 0}
                    flash={flashes[team.id]}
                    busy={busyTeams.has(team.id)}
                    onUnfollow={() => unfollow(team.id)}
                    onFieldsChange={(fields) => setFields(team.id, fields)}
                  />
                ))}
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <TitlesChart teams={teams} following={followedIds} />
            <SeasonRecord teams={followed.map((f) => f.team)} />
          </div>

          <DiscoverTeams teams={discover} busy={busyTeams} onFollow={follow} />
        </main>

        <NotificationsPanel
          notifications={notifications}
          unreadCount={unreadCount}
          total={total}
          loadingMore={loadingMore}
          error={panelError}
          onMarkAllRead={markAllRead}
          onLoadMore={loadMore}
        />
      </div>
    </>
  );
}
