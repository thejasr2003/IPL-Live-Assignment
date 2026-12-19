/** Reads the signed-in user's token claims in a server component (no database call). */
import { cookies } from 'next/headers';
import { AUTH_COOKIE, verifyToken, type TokenClaims } from './auth';

export async function currentClaims(): Promise<TokenClaims | null> {
  const store = await cookies();
  return verifyToken(store.get(AUTH_COOKIE)?.value);
}
