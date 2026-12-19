/** POST /api/auth/register — create an account and sign in. */
import { hashPassword } from '@/lib/auth';
import { HttpError, readJson, route } from '@/lib/http';
import { sessionResponse } from '@/lib/session';
import { registerSchema } from '@/lib/validation';
import { User } from '@/models/User';

export const POST = route(async (req) => {
  const { username, password } = registerSchema.parse(await readJson(req));
  if (await User.exists({ username })) {
    throw new HttpError(409, 'That username is taken', { username: 'That username is taken' });
  }
  try {
    const user = await User.create({ username, passwordHash: await hashPassword(password) });
    return sessionResponse(user.toObject(), 201);
  } catch (err) {
    // Two sign-ups racing for the same name: the unique index decides.
    if ((err as { code?: number }).code === 11000) {
      throw new HttpError(409, 'That username is taken', { username: 'That username is taken' });
    }
    throw err;
  }
});
