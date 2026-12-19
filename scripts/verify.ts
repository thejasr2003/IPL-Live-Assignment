/**
 * End-to-end verification of all 10 requirements against a RUNNING server and the real
 * database. Prints PASS/FAIL per check and exits non-zero if anything fails.
 *
 *   npm start            (terminal A)
 *   npm run verify       (terminal B)     — optional: VERIFY_URL=http://localhost:4000
 *
 * It creates two throwaway users, changes RCB a few times, and restores RCB and deletes
 * the test users at the end.
 */
import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { MongoClient, type Collection } from 'mongodb';
import WebSocket from 'ws';
import { env } from '@/lib/env';
import { newInnings } from '@/lib/cricket';

const BASE = process.env.VERIFY_URL ?? `http://localhost:${env.port}`;
const WS_BASE = BASE.replace(/^http/, 'ws');
const WAIT_MS = Number(process.env.VERIFY_TIMEOUT_MS ?? 8000);
const QUIET_MS = Number(process.env.VERIFY_QUIET_MS ?? 3500);
const ADMIN = { username: process.env.ADMIN_USERNAME ?? 'admin', password: process.env.ADMIN_PASSWORD ?? 'admin123' };

let passed = 0;
let failed = 0;
function check(label: string, ok: boolean, detail = '') {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  — ${detail}` : ''}`);
}
function section(title: string) {
  console.log(`\n── ${title}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- HTTP ----------
type Res = { status: number; data: any };
async function call(method: string, path: string, body?: unknown, token?: string): Promise<Res> {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

// ---------- WebSocket ----------
interface Socket {
  ws: WebSocket;
  messages: any[];
  waitFor(pred: (m: any) => boolean, timeoutMs?: number): Promise<any | null>;
  count(pred: (m: any) => boolean): number;
  close(): Promise<void>;
}
function openSocket(path: string, headers: Record<string, string> = {}): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS_BASE + path, { headers });
    const messages: any[] = [];
    ws.on('message', (raw) => messages.push(JSON.parse(raw.toString())));
    ws.once('unexpected-response', (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
    ws.once('error', reject);
    ws.once('open', () =>
      resolve({
        ws,
        messages,
        async waitFor(pred, timeoutMs = WAIT_MS) {
          const end = Date.now() + timeoutMs;
          while (Date.now() < end) {
            const found = messages.find(pred);
            if (found) return found;
            await sleep(50);
          }
          return null;
        },
        count: (pred) => messages.filter(pred).length,
        close: () =>
          new Promise<void>((r) => {
            if (ws.readyState === WebSocket.CLOSED) return r();
            ws.once('close', () => r());
            ws.close();
          }),
      }),
    );
  });
}
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const isNotif = (pred: (n: any) => boolean = () => true) => (m: any) => m.type === 'notification' && pred(m.notification);

async function main() {
  console.log(`Verifying ${BASE} against database "${env.mongoDb}"`);
  const health = await fetch(`${BASE}/api/teams`).catch(() => null);
  if (!health) {
    console.error(`Cannot reach ${BASE}. Start the server first: npm start`);
    process.exit(1);
  }

  const mongo = new MongoClient(env.mongoUri);
  await mongo.connect();
  const db = mongo.db(env.mongoDb);
  const teamsCol: Collection = db.collection('teams');
  const suffix = randomBytes(3).toString('hex');
  const names = { a: `verify_a_${suffix}`, b: `verify_b_${suffix}` };
  const rcbOriginal = await teamsCol.findOne({ short: 'RCB' });
  const sockets: Socket[] = [];
  let createdMatch = false;

  try {
    // ---------------------------------------------------------------- 1. Users
    section('1. Users — register and log in with token-based auth');
    const regA = await call('POST', '/api/auth/register', { username: names.a, password: 'secret123' });
    check('register returns 201 with a token', regA.status === 201 && typeof regA.data?.token === 'string', `status ${regA.status}`);
    const regB = await call('POST', '/api/auth/register', { username: names.b, password: 'secret123' });
    check('second user registers', regB.status === 201);
    const dup = await call('POST', '/api/auth/register', { username: names.a.toUpperCase(), password: 'secret123' });
    check('duplicate username (any case) is rejected with 409', dup.status === 409, `status ${dup.status}`);
    const bad = await call('POST', '/api/auth/register', { username: 'x', password: '1' });
    check('invalid input is rejected with 400 and field errors', bad.status === 400 && !!bad.data?.details?.username, `status ${bad.status}`);
    const wrong = await call('POST', '/api/auth/login', { username: names.a, password: 'nope-nope' });
    check('wrong password is rejected with 401', wrong.status === 401);
    const loginA = await call('POST', '/api/auth/login', { username: names.a, password: 'secret123' });
    check('login returns a token', loginA.status === 200 && typeof loginA.data?.token === 'string');
    const tokenA: string = loginA.data.token;
    const tokenB: string = regB.data.token;
    check('protected endpoint without a token → 401', (await call('GET', '/api/me')).status === 401);
    check('protected endpoint with a forged token → 401', (await call('GET', '/api/me', undefined, tokenA.slice(0, -4) + 'abcd')).status === 401);
    const me = await call('GET', '/api/me', undefined, tokenA);
    check('/api/me returns the signed-in user', me.status === 200 && me.data.user.username === names.a);
    const admin = await call('POST', '/api/auth/login', ADMIN);
    check('admin can log in', admin.status === 200 && admin.data.user.role === 'admin', 'run `npm run seed` if this fails');
    const tokenAdmin: string = admin.data?.token;

    // ---------------------------------------------------------------- 2. Teams
    section('2. Teams — 10 IPL teams with every required field');
    const teamsRes = await call('GET', '/api/teams');
    const teams: any[] = teamsRes.data?.teams ?? [];
    check('10 teams are stored', teams.length === 10, `got ${teams.length}`);
    const shape = (t: any) =>
      ['name', 'short', 'captain', 'headCoach', 'homeGround'].every((k) => typeof t[k] === 'string' && t[k]) &&
      ['titles', 'wins', 'losses', 'points'].every((k) => Number.isInteger(t[k]));
    check('every team has name, short, captain, headCoach, homeGround, titles, wins, losses, points', teams.every(shape));
    const byShort = (s: string) => teams.find((t) => t.short === s);
    const rcb = byShort('RCB');
    const gt = byShort('GT');
    check('RCB and GT exist', !!rcb && !!gt);

    // ---------------------------------------------------------------- 3. Subscriptions
    section('3. Subscriptions — follow / unfollow, stored in MongoDB');
    await call('PUT', `/api/subscriptions/${rcb.id}`, { fields: [] }, tokenA);
    const fa = await call('PUT', `/api/subscriptions/${gt.id}`, {}, tokenA);
    check('user A follows RCB and GT (Everything)', fa.data?.user?.subscriptions?.length === 2);
    const fb = await call('PUT', `/api/subscriptions/${rcb.id}`, { fields: ['captain'] }, tokenB);
    check('user B follows RCB, captain only', JSON.stringify(fb.data?.user?.subscriptions?.[0]?.fields) === '["captain"]');
    const again = await call('PUT', `/api/subscriptions/${rcb.id}`, {}, tokenA);
    check('following twice does not duplicate the subscription', again.data?.user?.subscriptions?.length === 2);
    const un = await call('DELETE', `/api/subscriptions/${gt.id}`, undefined, tokenA);
    check('unfollow removes the team', un.data?.user?.subscriptions?.length === 1);
    await call('PUT', `/api/subscriptions/${gt.id}`, {}, tokenA);
    const stored = await db.collection('users').findOne({ username: names.a });
    check('subscriptions are persisted in MongoDB (survive restarts)', stored?.subscriptions?.length === 2);
    check('unknown team → 404', (await call('PUT', '/api/subscriptions/0123456789abcdef01234567', {}, tokenA)).status === 404);
    check('unknown field → 400', (await call('PUT', `/api/subscriptions/${rcb.id}`, { fields: ['password'] }, tokenA)).status === 400);

    // ---------------------------------------------------------------- 7. Admin endpoint protection
    section('7a. Admin endpoint — protected and validated');
    check('no token → 401', (await call('PATCH', `/api/admin/teams/${rcb.id}`, { wins: 1 })).status === 401);
    check('regular user → 403', (await call('PATCH', `/api/admin/teams/${rcb.id}`, { wins: 1 }, tokenA)).status === 403);
    check('negative number → 400', (await call('PATCH', `/api/admin/teams/${rcb.id}`, { wins: -1 }, tokenAdmin)).status === 400);
    check('unknown field → 400', (await call('PATCH', `/api/admin/teams/${rcb.id}`, { captian: 'X' }, tokenAdmin)).status === 400);
    check('empty update → 400', (await call('PATCH', `/api/admin/teams/${rcb.id}`, {}, tokenAdmin)).status === 400);

    // ---------------------------------------------------------------- 4. Real-time
    section('4. Real-time — pushed over the WebSocket, no refresh');
    let rejected = '';
    await openSocket('/ws/notifications').catch((e) => (rejected = e.message));
    check('socket without a token is refused', rejected === 'HTTP 401', rejected || 'was accepted');
    rejected = '';
    await openSocket('/ws/notifications', { ...auth(tokenA), Origin: 'http://evil.example' }).catch((e) => (rejected = e.message));
    check('socket from a foreign Origin is refused', rejected === 'HTTP 403', rejected || 'was accepted');
    const sa = await openSocket('/ws/notifications', auth(tokenA));
    const sb = await openSocket('/ws/notifications', auth(tokenB));
    sockets.push(sa, sb);
    check('authenticated sockets connect and get hello', !!(await sa.waitFor((m) => m.type === 'hello')) && !!(await sb.waitFor((m) => m.type === 'hello')));

    const captain1 = `Verify Captain ${suffix}`;
    const t0 = Date.now();
    const p1 = await call('PATCH', `/api/admin/teams/${rcb.id}`, { captain: captain1 }, tokenAdmin);
    check('admin PATCH captain succeeds', p1.status === 200 && p1.data.changed?.join() === 'captain', `status ${p1.status}`);
    const gotA = await sa.waitFor(isNotif((n) => n.changes.some((c: any) => c.value === captain1)));
    check('user A receives it live', !!gotA, gotA ? `${Date.now() - t0} ms` : 'timed out');
    const gotB = await sb.waitFor(isNotif((n) => n.changes.some((c: any) => c.value === captain1)));
    check('user B (captain only) receives it live', !!gotB);
    check('the notification names the team and the new value', gotA?.notification?.teamShort === 'RCB' && gotA?.notification?.changes?.[0]?.field === 'captain');
    check('it is unread by default', gotA?.notification?.read === false);
    check('team.updated is broadcast for live card refresh', !!(await sa.waitFor((m) => m.type === 'team.updated' && m.team.captain === captain1)));

    // ---------------------------------------------------------------- 8 + 10. Grouping and field filters
    section('8 + 10. One update, several fields → ONE grouped notification; field filters respected');
    const before = { a: sa.count(isNotif()), b: sb.count(isNotif()) };
    const stats = { wins: rcb.wins + 1, losses: rcb.losses + 1, points: rcb.points + 2 };
    await call('PATCH', `/api/admin/teams/${rcb.id}`, stats, tokenAdmin);
    const grouped = await sa.waitFor(isNotif((n) => n.changes.length === 3));
    check('user A receives one notification listing 3 fields', !!grouped);
    const values = Object.fromEntries((grouped?.notification?.changes ?? []).map((c: any) => [c.field, c.value]));
    check('it holds every changed field with its new value', values.wins === stats.wins && values.losses === stats.losses && values.points === stats.points, JSON.stringify(values));
    await sleep(QUIET_MS);
    check('exactly ONE notification for that update (not 3)', sa.count(isNotif()) - before.a === 1, `got ${sa.count(isNotif()) - before.a}`);
    check('user B (captain only) gets nothing for wins/losses/points', sb.count(isNotif()) === before.b, `got ${sb.count(isNotif()) - before.b}`);

    // ---------------------------------------------------------------- 7. Direct DB change
    section('7b. A change made directly in MongoDB (no API) notifies subscribers');
    const sa2 = await openSocket('/ws/notifications', auth(tokenA));
    sockets.push(sa2);
    await sa2.waitFor((m) => m.type === 'hello');
    const coach = `Verify Coach ${suffix}`;
    const beforeB = sb.count(isNotif());
    await teamsCol.updateOne({ short: 'RCB' }, { $set: { headCoach: coach } });
    const direct = await sa.waitFor(isNotif((n) => n.changes.some((c: any) => c.value === coach)));
    check('user A receives the direct change live', !!direct);
    check("user A's second tab receives it too", !!(await sa2.waitFor(isNotif((n) => n.changes.some((c: any) => c.value === coach)))));
    await sleep(QUIET_MS);
    check('user B (captain only) gets nothing for a head coach change', sb.count(isNotif()) === beforeB);

    // ---------------------------------------------------------------- 5. Offline
    section('5. Saved notifications — created while logged out, returned at next login');
    await sb.close();
    const captain2 = `Offline Captain ${suffix}`;
    await call('PATCH', `/api/admin/teams/${rcb.id}`, { captain: captain2 }, tokenAdmin);
    await sleep(QUIET_MS);
    const relogin = await call('POST', '/api/auth/login', { username: names.b, password: 'secret123' });
    const list = await call('GET', '/api/notifications', undefined, relogin.data.token);
    const missed = list.data?.notifications?.find((n: any) => n.changes.some((c: any) => c.value === captain2));
    check('the change made while B was offline is waiting after login', !!missed);
    check('it is unread', missed?.read === false);
    check('B has exactly 2 notifications (2 captain changes, nothing else)', list.data?.total === 2, `total ${list.data?.total}`);

    // ---------------------------------------------------------------- 6. Read state
    section('6. Read state — unread by default, mark all read');
    check('unread count starts at 2', list.data?.unreadCount === 2, `got ${list.data?.unreadCount}`);
    const mark = await call('POST', '/api/notifications/read-all', undefined, relogin.data.token);
    check('mark-all-read succeeds', mark.status === 200 && mark.data.updated === 2);
    const after = await call('GET', '/api/notifications', undefined, relogin.data.token);
    check('everything is read afterwards', after.data.unreadCount === 0 && after.data.notifications.every((n: any) => n.read));

    // ---------------------------------------------------------------- No duplicates
    section('No duplicates — at most one notification per user per change');
    const userA = await db.collection('users').findOne({ username: names.a });
    const dupes = await db
      .collection('notifications')
      .aggregate([{ $match: { user: userA!._id } }, { $group: { _id: '$eventId', n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }])
      .toArray();
    check('no event produced two notifications for one user', dupes.length === 0);
    const indexes = await db.collection('notifications').indexes();
    check('unique (user, eventId) index exists', indexes.some((i) => i.unique && i.key.user === 1 && i.key.eventId === 1));

    // ---------------------------------------------------------------- 9. Live score
    section('9. Live score WebSocket');
    const matches = db.collection<{ _id: string }>('matches');
    if (!(await matches.findOne({ _id: 'live' }))) {
      createdMatch = true;
      await matches.insertOne({
        _id: 'live',
        status: 'live',
        battingTeam: { short: 'RCB', name: 'Royal Challengers Bengaluru' },
        bowlingTeam: { short: 'CSK', name: 'Chennai Super Kings' },
        innings: newInnings(['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10', 'P11'], ['B1', 'B2', 'B3', 'B4', 'B5']),
        updatedAt: new Date(),
      } as any);
    }
    const score = await openSocket('/ws/score');
    sockets.push(score);
    check('a new client receives the current score at once', !!(await score.waitFor((m) => m.type === 'score', 4000)));
    score.messages.length = 0;
    await matches.updateOne({ _id: 'live' }, { $set: { updatedAt: new Date() } });
    const pushed = await score.waitFor((m) => m.type === 'score');
    check('a write to the match document is pushed live', !!pushed);
    const s = pushed?.score;
    check('batting and bowling team', !!s?.battingTeam?.short && !!s?.bowlingTeam?.short);
    check('runs and wickets', Number.isInteger(s?.runs) && Number.isInteger(s?.wickets));
    check('overs as "15.3" text and total overs 20', /^\d+\.[0-5]$/.test(s?.overs ?? '') && s?.totalOvers === 20, `${s?.overs} / ${s?.totalOvers}`);
    check(
      'two current batters with name, runs, balls; exactly one on strike',
      s?.batters?.length === 2 &&
        s.batters.every((b: any) => b.name && Number.isInteger(b.runs) && Number.isInteger(b.balls)) &&
        s.batters.filter((b: any) => b.onStrike).length === 1,
    );
    check('current bowler with overs, runs conceded, wickets', !!s?.bowler?.name && /^\d+\.[0-5]$/.test(s.bowler.overs) && Number.isInteger(s.bowler.runs) && Number.isInteger(s.bowler.wickets));
    check('balls in the current over as text, e.g. ["1","4","W","•"]', Array.isArray(s?.thisOver) && s.thisOver.every((b: unknown) => typeof b === 'string'));
  } catch (err) {
    check('verification ran to completion', false, (err as Error).stack ?? String(err));
  } finally {
    for (const s of sockets) await s.close().catch(() => {});
    // Remove the test users first, so restoring RCB does not notify them; then restore RCB
    // with one write, and finally delete their notifications once the watcher is done.
    const users = await db.collection('users').find({ username: { $in: [names.a, names.b] } }).toArray();
    await db.collection('users').deleteMany({ _id: { $in: users.map((u) => u._id) } });
    if (rcbOriginal) {
      const { _id, ...fields } = rcbOriginal;
      await teamsCol.updateOne({ _id }, { $set: fields });
    }
    await sleep(1_500);
    await db.collection('notifications').deleteMany({ user: { $in: users.map((u) => u._id) } });
    if (createdMatch) await db.collection('matches').deleteOne({ _id: 'live' } as any);
    await mongo.close();
  }

  console.log(`\n${failed === 0 ? '✔ ALL CHECKS PASSED' : '✘ SOME CHECKS FAILED'}: ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main();
