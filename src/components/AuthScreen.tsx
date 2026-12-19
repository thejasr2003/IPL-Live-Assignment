'use client';
/** Split login / register screen (Figures 1 and 2). */
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { EyeIcon, LockIcon, UserIcon } from './icons';

const TEAM_CODES = ['CSK', 'MI', 'RCB', 'KKR', 'SRH', 'RR', 'DC', 'PBKS', 'GT', 'LSG'];

type Mode = 'login' | 'register';

const COPY = {
  login: { title: 'Welcome back', subtitle: 'Log in to catch up on your teams.', button: 'Log in', busy: 'Logging in…' },
  register: { title: 'Create your account', subtitle: 'Pick a username to start following teams.', button: 'Create account', busy: 'Creating…' },
};

export function AuthScreen() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  function switchMode(next: Mode) {
    setMode(next);
    setErrors({});
    setFormError('');
  }

  /** Client-side checks mirror the server rules, for instant feedback; the server re-checks. */
  function validate(): Record<string, string> {
    const e: Record<string, string> = {};
    const name = username.trim();
    if (!name) e.username = 'Username is required';
    else if (mode === 'register') {
      if (name.length < 3) e.username = 'Username must be at least 3 characters';
      else if (name.length > 20) e.username = 'Username must be at most 20 characters';
      else if (!/^[a-zA-Z0-9_]+$/.test(name)) e.username = 'Use only letters, numbers and underscores';
    }
    if (!password) e.password = 'Password is required';
    else if (mode === 'register' && password.length < 6) e.password = 'Password must be at least 6 characters';
    return e;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    setFormError('');
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    try {
      await api(`/api/auth/${mode}`, { method: 'POST', body: { username: username.trim(), password } });
      router.replace('/');
      router.refresh();
    } catch (err) {
      const e = err as ApiError;
      if (e.details && Object.keys(e.details).some((k) => k === 'username' || k === 'password')) setErrors(e.details);
      else setFormError(e.message);
      setBusy(false);
    }
  }

  const copy = COPY[mode];

  return (
    <main className="flex min-h-screen flex-col lg:flex-row">
      <section className="flex flex-col bg-night px-8 py-8 text-white lg:w-[60%] lg:px-14 lg:py-10">
        <p className="text-[15px]">
          <span className="font-black">IPL</span> Live
        </p>
        <div className="my-10 lg:my-auto">
          <h1 className="text-4xl leading-tight font-black tracking-tight sm:text-5xl">
            Your team changes.
            <br />
            You know first.
          </h1>
          <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-white/60">
            Follow the franchises you care about, choose exactly which details matter, and get every update the moment
            it happens — even the ones you missed while away.
          </p>
        </div>
        <ul className="grid max-w-md grid-cols-5 gap-2" aria-label="IPL teams">
          {TEAM_CODES.map((code) => (
            <li
              key={code}
              className="rounded-lg border border-white/20 py-2.5 text-center text-xs font-bold tracking-wide text-white/90"
            >
              {code}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-1 items-center justify-center bg-white px-6 py-12">
        <form onSubmit={submit} noValidate className="w-full max-w-sm">
          <h2 className="text-2xl font-black">{copy.title}</h2>
          <p className="mt-1 text-sm text-muted">{copy.subtitle}</p>

          <div className="mt-6 grid grid-cols-2 rounded-lg border border-line bg-canvas p-0.5 text-sm" role="tablist">
            {(['login', 'register'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => switchMode(m)}
                className={`rounded-md py-2 transition ${mode === m ? 'bg-brand font-bold text-white shadow-sm' : 'text-ink/70 hover:text-ink'}`}
              >
                {m === 'login' ? 'Log in' : 'Register'}
              </button>
            ))}
          </div>

          <label className="mt-5 block text-sm font-bold" htmlFor="username">
            Username
          </label>
          <div className="relative mt-1.5">
            <input
              id="username"
              autoComplete="username"
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              aria-invalid={!!errors.username}
              aria-describedby={errors.username ? 'username-error' : undefined}
              className={`w-full rounded-lg border px-3 py-2.5 pr-10 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20 ${errors.username ? 'border-live' : 'border-line'}`}
            />
            <UserIcon className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-muted" />
          </div>
          {errors.username && (
            <p id="username-error" className="mt-1 text-xs text-live">
              {errors.username}
            </p>
          )}

          <label className="mt-4 block text-sm font-bold" htmlFor="password">
            Password
          </label>
          <div className="relative mt-1.5">
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? 'password-error' : undefined}
              className={`w-full rounded-lg border px-3 py-2.5 pr-16 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20 ${errors.password ? 'border-live' : 'border-line'}`}
            />
            <LockIcon className="pointer-events-none absolute top-1/2 right-9 h-4 w-4 -translate-y-1/2 text-muted" />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-muted hover:text-ink"
            >
              <EyeIcon off={showPassword} />
            </button>
          </div>
          {errors.password && (
            <p id="password-error" className="mt-1 text-xs text-live">
              {errors.password}
            </p>
          )}

          {formError && (
            <p role="alert" className="mt-4 rounded-lg bg-live/10 px-3 py-2 text-sm text-live">
              {formError}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-6 rounded-lg bg-brand px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-brand/90 disabled:opacity-60"
          >
            {busy ? copy.busy : copy.button}
          </button>
        </form>
      </section>
    </main>
  );
}
