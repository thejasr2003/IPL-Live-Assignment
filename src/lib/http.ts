/**
 * Helpers shared by the REST route handlers: one error format ({ error, details? }),
 * auth guards, and a wrapper that connects to MongoDB and turns thrown errors into the
 * right HTTP status instead of a generic 500.
 */
import { NextResponse } from 'next/server';
import { isValidObjectId } from 'mongoose';
import { ZodError } from 'zod';
import { connectDb } from './db';
import { tokenFromHeaders, verifyToken } from './auth';
import { User, type UserDoc } from '@/models/User';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: Record<string, string>,
  ) {
    super(message);
  }
}

export function json<T>(body: T, status = 200): NextResponse<T> {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

/** Wraps a route handler: ensures the DB is connected and maps errors to responses. */
export function route<C>(fn: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      await connectDb();
      return await fn(req, ctx);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message, details: err.details }, err.status);
      if (err instanceof ZodError) {
        const details: Record<string, string> = {};
        for (const issue of err.issues) details[issue.path.join('.') || '_'] ??= issue.message;
        return json({ error: err.issues[0]?.message ?? 'Invalid input', details }, 400);
      }
      console.error(`[api] ${req.method} ${new URL(req.url).pathname} failed:`, err);
      return json({ error: 'Something went wrong. Please try again.' }, 500);
    }
  };
}

/** Parses a JSON body. With `optional`, an empty body is treated as `{}`. */
export async function readJson(req: Request, { optional = false } = {}): Promise<unknown> {
  const text = await req.text();
  if (optional && text.trim() === '') return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON');
  }
}

/**
 * Returns the signed-in user, loaded fresh from the database, so a deleted user or a
 * changed role takes effect immediately rather than when the token expires.
 */
export async function requireUser(req: Request): Promise<UserDoc> {
  const token = tokenFromHeaders(req.headers.get('cookie'), req.headers.get('authorization'));
  const claims = await verifyToken(token);
  if (!claims) throw new HttpError(401, 'Please log in');
  const user = await User.findById(claims.userId).lean<UserDoc>();
  if (!user) throw new HttpError(401, 'Please log in');
  return user;
}

export async function requireAdmin(req: Request): Promise<UserDoc> {
  const user = await requireUser(req);
  if (user.role !== 'admin') throw new HttpError(403, 'Admins only');
  return user;
}

export function assertObjectId(id: string, what = 'id'): void {
  if (!isValidObjectId(id)) throw new HttpError(404, `Unknown ${what}`);
}
