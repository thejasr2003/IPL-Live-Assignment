/** POST /api/auth/login — exchange username + password for a session token. */
import { dummyPasswordHash, verifyPassword } from '@/lib/auth';
import { HttpError, readJson, route } from '@/lib/http';
import { allowAttempt, clearAttempts } from '@/lib/rateLimit';
import { sessionResponse } from '@/lib/session';
import { loginSchema } from '@/lib/validation';
import { User, type UserDoc } from '@/models/User';

export const POST = route(async (req) => {
  const { username, password } = loginSchema.parse(await readJson(req));
  if (!allowAttempt(username)) throw new HttpError(429, 'Too many attempts. Wait a few minutes and try again.');

  const user = await User.findOne({ username }).lean<UserDoc>();
  // Compare against a dummy hash for unknown users so both failures take the same time.
  const ok = await verifyPassword(password, user?.passwordHash ?? dummyPasswordHash());
  if (!user || !ok) throw new HttpError(401, 'Wrong username or password');

  clearAttempts(username);
  return sessionResponse(user);
});
