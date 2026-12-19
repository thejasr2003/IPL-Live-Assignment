/**
 * Token-based auth (requirement 1). A signed JWT (HS256) identifies the user. Browsers
 * get it in an httpOnly cookie, which page scripts cannot read and which the browser also
 * sends on the WebSocket handshake. API clients (curl, scripts) can send
 * `Authorization: Bearer <token>` instead. Used by both route handlers and the WS hub.
 */
import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { env } from './env';

export const AUTH_COOKIE = 'ipl_token';

export interface TokenClaims {
  userId: string;
  username: string;
  role: 'user' | 'admin';
  /** Expiry, seconds since epoch. */
  exp: number;
}

const secretKey = () => new TextEncoder().encode(env.jwtSecret);

export async function signToken(user: { id: string; username: string; role: 'user' | 'admin' }): Promise<string> {
  return new SignJWT({ username: user.username, role: user.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(env.jwtExpiresIn)
    .sign(secretKey());
}

/** Returns the claims of a valid, unexpired token, or null. Never throws. */
export async function verifyToken(token: string | null | undefined): Promise<TokenClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ['HS256'] });
    if (!payload.sub || typeof payload.exp !== 'number') return null;
    return {
      userId: payload.sub,
      username: String(payload.username),
      role: payload.role === 'admin' ? 'admin' : 'user',
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

/** Finds the token in a Bearer header first, then in the auth cookie. */
export function tokenFromHeaders(cookieHeader?: string | null, authorization?: string | null): string | null {
  if (authorization?.startsWith('Bearer ')) return authorization.slice(7).trim() || null;
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === AUTH_COOKIE) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

let dummyHash: string | undefined;

/** A hash to compare against when the username does not exist, so "unknown user" and
 * "wrong password" take the same time and cannot be told apart. */
export function dummyPasswordHash(): string {
  dummyHash ??= bcrypt.hashSync('not-a-real-password', 10);
  return dummyHash;
}
