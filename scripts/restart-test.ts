/**
 * Restart test: proves no notification is lost or duplicated across server restarts.
 *   1. start the server; register a user who follows CSK
 *   2. stop the server; change CSK's captain directly in MongoDB while it is DOWN
 *   3. start the server; the change stream resumes from its saved token → notification arrives
 *   4. restart again; the same event must not produce a second notification
 *
 * Needs a production build and no other server running:  npm run build && npm run test:restart
 */
import 'dotenv/config';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { env } from '@/lib/env';

const BASE = `http://localhost:${env.port}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (label: string, ok: boolean, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  — ${detail}` : ''}`);
};

function startServer(): Promise<ChildProcess> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const timer = setTimeout(() => reject(new Error('server did not start within 60 s')), 60_000);
    child.stdout!.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      process.stdout.write(`    server | ${text.trimEnd().replace(/\n/g, '\n    server | ')}\n`);
      if (text.includes('[teams] change stream open')) {
        clearTimeout(timer);
        resolve(child);
      }
    });
    child.stderr!.on('data', (c: Buffer) => process.stdout.write(`    server ! ${c}`));
    child.once('exit', (code) => reject(new Error(`server exited early with code ${code}`)));
  });
}

async function stopServer(child: ChildProcess) {
  const exited = new Promise((r) => child.once('exit', r));
  child.kill(); // abrupt, like a crash: nothing gets a chance to tidy up
  await exited;
}

async function main() {
  if (await fetch(`${BASE}/api/teams`).then(() => true, () => false)) {
    console.error(`A server is already running on ${BASE}. Stop it first; this test starts its own.`);
    process.exit(1);
  }
  const mongo = new MongoClient(env.mongoUri);
  await mongo.connect();
  const db = mongo.db(env.mongoDb);
  const csk = await db.collection('teams').findOne({ short: 'CSK' });
  if (!csk) throw new Error('CSK not found: run npm run seed');
  const username = `restart_${randomBytes(3).toString('hex')}`;
  const newCaptain = `Restart Captain ${username.slice(-6)}`;
  let server: ChildProcess | null = null;

  try {
    console.log('1. Start the server and subscribe a user to CSK');
    server = await startServer();
    await sleep(3_000); // let the stream save its first position
    const reg = await fetch(`${BASE}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password: 'secret123' }),
    }).then((r) => r.json());
    const token: string = reg.token;
    await fetch(`${BASE}/api/subscriptions/${csk._id}`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` } });

    console.log('2. Stop the server, then change CSK captain directly in MongoDB');
    await stopServer(server);
    server = null;
    await db.collection('teams').updateOne({ _id: csk._id }, { $set: { captain: newCaptain } });

    const list = async () =>
      (await fetch(`${BASE}/api/notifications`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json())) as {
        notifications: { changes: { value: unknown }[] }[];
      };
    const matching = (l: Awaited<ReturnType<typeof list>>) => l.notifications.filter((n) => n.changes.some((c) => c.value === newCaptain)).length;

    console.log('3. Start the server again');
    server = await startServer();
    let count = 0;
    for (let i = 0; i < 30 && count === 0; i++) {
      await sleep(1_000);
      count = matching(await list());
    }
    check('the change made while the server was down was delivered after restart', count === 1, `found ${count}`);

    console.log('4. Restart once more and make sure nothing is duplicated');
    await stopServer(server);
    server = await startServer();
    await sleep(6_000);
    count = matching(await list());
    check('still exactly one notification for that change after another restart', count === 1, `found ${count}`);
  } finally {
    await db.collection('teams').updateOne({ _id: csk._id }, { $set: { captain: csk.captain } });
    await sleep(2_000);
    if (server) await stopServer(server);
    const user = await db.collection('users').findOne({ username });
    if (user) {
      await db.collection('notifications').deleteMany({ user: user._id });
      await db.collection('users').deleteOne({ _id: user._id });
    }
    await mongo.close();
  }
  console.log(failed === 0 ? '\n✔ RESTART TEST PASSED' : '\n✘ RESTART TEST FAILED');
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
