/**
 * Builds the response for a successful register/login: the user plus the token in the
 * body (for API clients) and in an httpOnly cookie (for the browser and its WebSocket).
 */
import { AUTH_COOKIE, signToken, verifyToken } from './auth';
import { env } from './env';
import { json } from './http';
import { toUserDTO, type UserDoc } from '@/models/User';

export async function sessionResponse(user: UserDoc, status = 200) {
  const dto = toUserDTO(user);
  const token = await signToken(dto);
  const claims = await verifyToken(token);
  const res = json({ user: dto, token }, status);
  res.cookies.set(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.cookieSecure,
    path: '/',
    maxAge: claims ? claims.exp - Math.floor(Date.now() / 1000) : undefined,
  });
  return res;
}
