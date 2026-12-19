'use client';
/**
 * Admin panel (requirement 7): edit any team field and save. One save sends one PATCH,
 * which the server applies as one $set, so changing several fields produces ONE grouped
 * notification per subscriber (requirement 8).
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import { FIELD_LABELS } from '@/lib/fields';
import type { NotificationSocketMessage, TeamDTO, UserDTO } from '@/lib/types';
import { useSocket } from '@/hooks/useSocket';
import { Header } from './Header';
import { TeamBadge } from './TeamBadge';

const TEXT_FIELDS = ['name', 'captain', 'headCoach', 'homeGround'] as const;
const NUMBER_FIELDS = ['titles', 'wins', 'losses', 'points'] as const;
type EditableField = (typeof TEXT_FIELDS)[number] | (typeof NUMBER_FIELDS)[number];
type Form = Record<EditableField, string>;

const toForm = (t: TeamDTO): Form => ({
  name: t.name,
  captain: t.captain,
  headCoach: t.headCoach,
  homeGround: t.homeGround,
  titles: String(t.titles),
  wins: String(t.wins),
  losses: String(t.losses),
  points: String(t.points),
});

export function AdminPanel() {
  const [user, setUser] = useState<UserDTO | null>(null);
  const [teams, setTeams] = useState<TeamDTO[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [log, setLog] = useState<string[]>([]);

  useEffect(() => {
    Promise.all([api<{ user: UserDTO }>('/api/me'), api<{ teams: TeamDTO[] }>('/api/teams')])
      .then(([me, t]) => {
        setUser(me.user);
        const sorted = [...t.teams].sort((a, b) => a.name.localeCompare(b.name));
        setTeams(sorted);
        setSelectedId(sorted[0]?.id ?? '');
        setForm(sorted[0] ? toForm(sorted[0]) : null);
      })
      .catch((err) => setMessage({ kind: 'error', text: (err as ApiError).message }));
  }, []);

  // Keep the list current when a team changes elsewhere (another admin, mongosh).
  const status = useSocket<NotificationSocketMessage>(user ? '/ws/notifications' : null, {
    onMessage: (msg) => {
      if (msg.type !== 'team.updated') return;
      setTeams((list) => list.map((t) => (t.id === msg.team.id ? msg.team : t)));
    },
  });

  const selected = useMemo(() => teams.find((t) => t.id === selectedId) ?? null, [teams, selectedId]);

  const pending = useMemo(() => {
    if (!selected || !form) return {};
    const out: Record<string, string | number> = {};
    for (const f of TEXT_FIELDS) if (form[f].trim() !== selected[f]) out[f] = form[f].trim();
    for (const f of NUMBER_FIELDS) if (form[f] !== String(selected[f])) out[f] = form[f] === '' ? NaN : Number(form[f]);
    return out;
  }, [form, selected]);
  const pendingCount = Object.keys(pending).length;

  function pick(id: string) {
    const team = teams.find((t) => t.id === id);
    setSelectedId(id);
    setForm(team ? toForm(team) : null);
    setErrors({});
    setMessage(null);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!selected || pendingCount === 0) return;
    setSaving(true);
    setErrors({});
    setMessage(null);
    try {
      const res = await api<{ team: TeamDTO; changed: string[] }>(`/api/admin/teams/${selected.id}`, {
        method: 'PATCH',
        body: pending,
      });
      setTeams((list) => list.map((t) => (t.id === res.team.id ? res.team : t)));
      setForm(toForm(res.team));
      const summary = res.changed.map((f) => `${FIELD_LABELS[f as EditableField]} → ${res.team[f as EditableField]}`).join(', ');
      setMessage({ kind: 'ok', text: res.changed.length ? `Saved ${res.team.short}: ${summary}` : 'Nothing changed.' });
      if (res.changed.length) setLog((l) => [`${new Date().toLocaleTimeString()} · ${res.team.short} · ${summary}`, ...l].slice(0, 8));
    } catch (err) {
      const e = err as ApiError;
      if (e.details) setErrors(e.details);
      setMessage({ kind: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  }

  if (!user) {
    return <div className="flex min-h-screen items-center justify-center text-sm text-muted">{message?.text ?? 'Loading…'}</div>;
  }

  const input = (f: EditableField) =>
    `mt-1 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 ${
      errors[f] ? 'border-live' : f in pending ? 'border-amber-400 bg-amber-50' : 'border-line'
    }`;

  return (
    <>
      <Header username={user.username} isAdmin streamStatus={status} current="admin" />
      <main className="mx-auto grid max-w-[1100px] gap-5 px-4 py-6 sm:px-6 md:grid-cols-[260px_1fr]">
        <div className="md:col-span-2">
          <h1 className="text-2xl font-black">Admin panel</h1>
          <p className="text-sm text-muted">
            Change any field and save. Several fields saved together reach each subscriber as one grouped notification.
          </p>
        </div>

        <nav className="rounded-xl border border-line bg-white p-2" aria-label="Teams">
          <ul className="space-y-0.5">
            {teams.map((t) => (
              <li key={t.id}>
                <button
                  onClick={() => pick(t.id)}
                  className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm ${t.id === selectedId ? 'bg-brand-soft font-bold text-brand' : 'hover:bg-canvas'}`}
                >
                  <TeamBadge short={t.short} size="sm" />
                  <span className="truncate">{t.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        {selected && form && (
          <form onSubmit={save} noValidate className="rounded-xl border border-line bg-white p-5">
            <div className="flex items-center gap-3">
              <TeamBadge short={selected.short} />
              <h2 className="text-lg font-black">{selected.name}</h2>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {TEXT_FIELDS.map((f) => (
                <label key={f} className="block text-sm font-bold">
                  {FIELD_LABELS[f]}
                  <input value={form[f]} onChange={(e) => setForm({ ...form, [f]: e.target.value })} className={input(f)} />
                  {errors[f] && <span className="mt-1 block text-xs font-normal text-live">{errors[f]}</span>}
                </label>
              ))}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {NUMBER_FIELDS.map((f) => (
                <label key={f} className="block text-sm font-bold">
                  {FIELD_LABELS[f]}
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={form[f]}
                    onChange={(e) => setForm({ ...form, [f]: e.target.value })}
                    className={input(f)}
                  />
                  {errors[f] && <span className="mt-1 block text-xs font-normal text-live">{errors[f]}</span>}
                </label>
              ))}
            </div>

            {message && (
              <p role="status" className={`mt-4 rounded-lg px-3 py-2 text-sm ${message.kind === 'ok' ? 'bg-win/10 text-win' : 'bg-live/10 text-live'}`}>
                {message.text}
              </p>
            )}

            <div className="mt-5 flex items-center gap-3">
              <button
                type="submit"
                disabled={saving || pendingCount === 0}
                className="rounded-lg bg-brand px-5 py-2.5 text-sm font-bold text-white hover:bg-brand/90 disabled:opacity-50"
              >
                {saving ? 'Saving…' : pendingCount > 1 ? `Save ${pendingCount} changes` : 'Save change'}
              </button>
              <button type="button" onClick={() => pick(selected.id)} disabled={pendingCount === 0} className="text-sm text-muted hover:text-ink disabled:opacity-50">
                Reset
              </button>
            </div>

            {log.length > 0 && (
              <div className="mt-6 border-t border-line pt-4">
                <p className="text-xs font-bold text-muted">Saved this session</p>
                <ul className="mt-2 space-y-1 text-xs text-ink/80">
                  {log.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
            )}
          </form>
        )}
      </main>
    </>
  );
}
