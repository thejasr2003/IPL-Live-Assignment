/**
 * WebSocket hub. Owns both socket endpoints on the same HTTP server as Next.js:
 *  - /ws/notifications: signed-in users only (JWT from the cookie or a Bearer header).
 *    Each user can have several sockets (tabs); a notification goes to all of them.
 *  - /ws/score: the public live scorecard feed; new clients get the current score at once.
 * Any other upgrade request (e.g. Next.js hot reload in dev) is passed to Next.
 */
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { tokenFromHeaders, verifyToken, type TokenClaims } from '@/lib/auth';
import type { NotificationSocketMessage, ScoreSocketMessage } from '@/lib/types';

type UpgradeHandler = (req: IncomingMessage, socket: Duplex, head: Buffer) => unknown;

const HEARTBEAT_MS = 30_000;
/** A client this far behind on reading is stuck; drop it instead of buffering forever. */
const MAX_BUFFERED_BYTES = 1_000_000;
/** setTimeout cannot wait longer than ~24.8 days. */
const MAX_TIMER_MS = 2_147_000_000;

export interface Hub {
  /** Sends to every open socket of one user. Returns how many sockets received it. */
  sendToUser(userId: string, msg: NotificationSocketMessage): number;
  /** Sends to every signed-in socket (used for public team data updates). */
  broadcastToUsers(msg: NotificationSocketMessage): void;
  broadcastScore(msg: ScoreSocketMessage): void;
  /** How a newly connected score client gets the current score. */
  setScoreSnapshot(provider: () => Promise<ScoreSocketMessage>): void;
  stats(): { users: number; userSockets: number; scoreSockets: number };
  close(): void;
}

export function createHub(server: Server, fallbackUpgrade?: UpgradeHandler): Hub {
  const userSockets = new Map<string, Set<WebSocket>>();
  const alive = new WeakMap<WebSocket, boolean>();
  const notificationsWss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 });
  const scoreWss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 });
  let scoreSnapshot: (() => Promise<ScoreSocketMessage>) | null = null;

  function send(ws: WebSocket, msg: unknown): boolean {
    if (ws.readyState !== WebSocket.OPEN) return false;
    if (ws.bufferedAmount > MAX_BUFFERED_BYTES) {
      ws.terminate();
      return false;
    }
    ws.send(JSON.stringify(msg));
    return true;
  }

  function reject(socket: Duplex, status: number, reason: string) {
    socket.write(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    socket.destroy();
  }

  /** Cookies are sent cross-site too, so only accept browsers on our own origin (CSWSH protection). */
  function sameOrigin(req: IncomingMessage): boolean {
    const origin = req.headers.origin;
    if (!origin) return true; // non-browser clients (scripts, curl) send no Origin
    try {
      return new URL(origin).host === req.headers.host;
    } catch {
      return false;
    }
  }

  function track(ws: WebSocket) {
    alive.set(ws, true);
    ws.on('pong', () => alive.set(ws, true));
    ws.on('error', () => ws.terminate());
  }

  function onUserSocket(ws: WebSocket, claims: TokenClaims) {
    track(ws);
    let sockets = userSockets.get(claims.userId);
    if (!sockets) userSockets.set(claims.userId, (sockets = new Set()));
    sockets.add(ws);

    // Close the socket when the token expires, so access ends with the session.
    const expiresIn = Math.min(claims.exp * 1000 - Date.now(), MAX_TIMER_MS);
    const expiryTimer = setTimeout(() => {
      send(ws, { type: 'session.expired' } satisfies NotificationSocketMessage);
      ws.close(4001, 'Session expired');
    }, Math.max(expiresIn, 0));

    ws.on('close', () => {
      clearTimeout(expiryTimer);
      sockets.delete(ws);
      if (sockets.size === 0) userSockets.delete(claims.userId);
    });
    send(ws, { type: 'hello', userId: claims.userId } satisfies NotificationSocketMessage);
  }

  async function onScoreSocket(ws: WebSocket) {
    track(ws);
    if (!scoreSnapshot) return;
    try {
      send(ws, await scoreSnapshot());
    } catch (err) {
      console.error('[ws] could not send score snapshot:', (err as Error).message);
    }
  }

  async function onUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    socket.on('error', () => socket.destroy());
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');

    if (pathname === '/ws/notifications') {
      if (!sameOrigin(req)) return reject(socket, 403, 'Forbidden');
      const claims = await verifyToken(tokenFromHeaders(req.headers.cookie, req.headers.authorization));
      if (!claims) return reject(socket, 401, 'Unauthorized');
      notificationsWss.handleUpgrade(req, socket, head, (ws) => onUserSocket(ws, claims));
    } else if (pathname === '/ws/score') {
      scoreWss.handleUpgrade(req, socket, head, (ws) => void onScoreSocket(ws));
    } else if (fallbackUpgrade) {
      fallbackUpgrade(req, socket, head);
    } else {
      reject(socket, 404, 'Not Found');
    }
  }

  server.on('upgrade', (req, socket, head) => {
    onUpgrade(req, socket, head).catch((err) => {
      console.error('[ws] upgrade failed:', err);
      reject(socket, 500, 'Internal Server Error');
    });
  });

  // Heartbeat: a socket that missed the previous ping is dead (laptop asleep, network gone).
  const heartbeat = setInterval(() => {
    for (const wss of [notificationsWss, scoreWss]) {
      for (const ws of wss.clients) {
        if (!alive.get(ws)) {
          ws.terminate();
          continue;
        }
        alive.set(ws, false);
        ws.ping();
      }
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();

  return {
    sendToUser(userId, msg) {
      let delivered = 0;
      for (const ws of userSockets.get(userId) ?? []) if (send(ws, msg)) delivered++;
      return delivered;
    },
    broadcastToUsers(msg) {
      for (const ws of notificationsWss.clients) send(ws, msg);
    },
    broadcastScore(msg) {
      for (const ws of scoreWss.clients) send(ws, msg);
    },
    setScoreSnapshot(provider) {
      scoreSnapshot = provider;
    },
    stats() {
      let sockets = 0;
      for (const set of userSockets.values()) sockets += set.size;
      return { users: userSockets.size, userSockets: sockets, scoreSockets: scoreWss.clients.size };
    },
    close() {
      clearInterval(heartbeat);
      for (const wss of [notificationsWss, scoreWss]) {
        for (const ws of wss.clients) ws.close(1001, 'Server shutting down');
        wss.close();
      }
    },
  };
}
