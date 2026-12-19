'use client';
/**
 * A WebSocket that reconnects by itself: exponential backoff with jitter (1 s → 30 s),
 * an immediate retry when the browser comes back online, and a status the UI can show
 * ("Feed live" / "Reconnecting"). Close code 4001 (session expired) is not retried.
 */
import { useEffect, useRef, useState } from 'react';

export type SocketStatus = 'connecting' | 'open' | 'reconnecting';

interface Handlers<T> {
  onMessage: (msg: T) => void;
  /** Runs on every (re)connect, e.g. to fetch anything missed while disconnected. */
  onOpen?: () => void;
  onClose?: (event: CloseEvent) => void;
}

export function useSocket<T>(path: string | null, handlers: Handlers<T>): SocketStatus {
  const [status, setStatus] = useState<SocketStatus>('connecting');
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    if (!path) return;
    let ws: WebSocket | null = null;
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    const connect = () => {
      clearTimeout(retryTimer);
      const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${scheme}://${window.location.host}${path}`);
      ws.onopen = () => {
        attempt = 0;
        setStatus('open');
        latest.current.onOpen?.();
      };
      ws.onmessage = (event) => {
        try {
          latest.current.onMessage(JSON.parse(event.data) as T);
        } catch {
          // ignore malformed frames
        }
      };
      ws.onclose = (event) => {
        if (disposed) return;
        setStatus('reconnecting');
        latest.current.onClose?.(event);
        if (event.code === 4001) return;
        const delay = Math.min(30_000, 1_000 * 2 ** attempt) * (0.5 + Math.random() / 2);
        attempt += 1;
        retryTimer = setTimeout(connect, delay);
      };
    };

    const onOnline = () => {
      if (!ws || ws.readyState === WebSocket.CLOSED) connect();
    };

    connect();
    window.addEventListener('online', onOnline);
    return () => {
      disposed = true;
      clearTimeout(retryTimer);
      window.removeEventListener('online', onOnline);
      ws?.close();
    };
  }, [path]);

  return status;
}
