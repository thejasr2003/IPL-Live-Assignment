/** POST /api/auth/logout — clear the session cookie. */
import { AUTH_COOKIE } from '@/lib/auth';
import { json, route } from '@/lib/http';

export const POST = route(async () => {
  const res = json({ ok: true });
  res.cookies.set(AUTH_COOKIE, '', { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 0 });
  return res;
});
