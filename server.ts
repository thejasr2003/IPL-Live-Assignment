/**
 * Entry point. One Node process serves everything on one port:
 *   - the Next.js app (pages + /api route handlers),
 *   - the WebSocket endpoints /ws/notifications and /ws/score (src/realtime/hub.ts),
 *   - the two MongoDB change-stream watchers (teams → notifications, matches → score).
 * A custom server is needed because Next.js route handlers cannot hold WebSocket
 * connections or long-running change streams. See docs/DECISIONS.md.
 */
import 'dotenv/config';
import { createServer } from 'node:http';
import next from 'next';
import mongoose from 'mongoose';
import { connectDb, disconnectDb } from '@/lib/db';
import { env } from '@/lib/env';
import { createHub } from '@/realtime/hub';
import { startMatchWatcher } from '@/realtime/matchWatcher';
import { startTeamWatcher } from '@/realtime/teamWatcher';

const dev = process.env.NODE_ENV !== 'production';
const port = env.port;

async function main() {
  await connectDb();
  const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
  if (!hello.setName) {
    throw new Error('MongoDB is not a replica set. Change streams need one (Atlas always is).');
  }
  console.log(`[db] connected to replica set ${hello.setName}, database "${env.mongoDb}"`);
  mongoose.connection.on('disconnected', () => console.warn('[db] disconnected — the driver will reconnect'));
  mongoose.connection.on('reconnected', () => console.log('[db] reconnected'));

  const app = next({ dev, port });
  const handle = app.getRequestHandler();
  await app.prepare();

  const server = createServer((req, res) => {
    handle(req, res).catch((err) => {
      console.error('[http] request failed:', err);
      if (!res.headersSent) res.writeHead(500).end('Internal Server Error');
    });
  });

  const hub = createHub(server, app.getUpgradeHandler());
  const teamWatcher = startTeamWatcher(hub);
  const matchWatcher = startMatchWatcher(hub);

  server.listen(port, () => {
    console.log(`[http] IPL Live on http://localhost:${port} (${dev ? 'development' : 'production'})`);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[http] ${signal} received, shutting down`);
    hub.close();
    server.close();
    await Promise.allSettled([teamWatcher.stop(), matchWatcher.stop()]);
    await disconnectDb();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  console.error('[server] failed to start:', err instanceof Error ? err.message : err);
  process.exit(1);
});
