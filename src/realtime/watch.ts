/**
 * Runs a MongoDB change stream "forever": processes events strictly one at a time (so
 * notifications keep the order of the changes), and if the stream breaks (network blip,
 * Atlas failover) reopens it with exponential backoff, resuming where it left off.
 */
import type { ChangeStream, ChangeStreamDocument, Document, ResumeToken } from 'mongodb';

export interface WatchOptions<T extends Document> {
  /** Log prefix, e.g. "teams". */
  name: string;
  /** Opens the stream; `resumeAfter` is the last token seen, if any. */
  open(resumeAfter: ResumeToken | undefined): ChangeStream<T, ChangeStreamDocument<T>>;
  /** Handles one event. If it throws, the stream is reopened and the event is retried. */
  onEvent(event: ChangeStreamDocument<T>): Promise<void>;
  /** Called after each event and periodically while idle with the latest token. */
  onToken?(token: ResumeToken, afterEvent: boolean): Promise<void>;
  /** Token to resume from when (re)opening; defaults to the last one this process saw. */
  loadToken?(): Promise<ResumeToken | undefined>;
  /** Called when the saved token can no longer be used (oplog rolled over). */
  onTokenLost?(): Promise<void>;
}

/** Errors meaning "that resume token is gone; start again from now". */
const RESUME_LOST_CODES = new Set([
  260, // InvalidResumeToken
  280, // ChangeStreamFatalError
  286, // ChangeStreamHistoryLost
]);

const IDLE_TOKEN_SAVE_MS = 5_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function watchForever<T extends Document>(opts: WatchOptions<T>): { stop(): Promise<void> } {
  let stopped = false;
  let stream: ChangeStream<T, ChangeStreamDocument<T>> | null = null;
  let lastToken: ResumeToken | undefined;

  async function run() {
    let backoff = 1_000;
    while (!stopped) {
      try {
        const resumeAfter = (await opts.loadToken?.()) ?? lastToken;
        stream = opts.open(resumeAfter);
        console.log(`[${opts.name}] change stream open${resumeAfter ? ' (resuming from saved position)' : ''}`);
        let lastSavedAt = 0;
        let lastSavedToken: string | undefined;

        while (!stopped) {
          const event = await stream.tryNext();
          if (event) {
            await opts.onEvent(event);
            lastToken = event._id;
            await opts.onToken?.(event._id, true);
            lastSavedAt = Date.now();
            lastSavedToken = JSON.stringify(event._id);
            backoff = 1_000;
            continue;
          }
          // Idle: the driver still advances its post-batch token. Saving it means a restart
          // resumes from "just now" rather than replaying, and that the very first start
          // has a position to resume from.
          const token = stream.resumeToken;
          const serialized = token ? JSON.stringify(token) : undefined;
          if (token && serialized !== lastSavedToken && Date.now() - lastSavedAt > IDLE_TOKEN_SAVE_MS) {
            lastToken = token;
            await opts.onToken?.(token, false);
            lastSavedAt = Date.now();
            lastSavedToken = serialized;
          }
        }
      } catch (err) {
        if (stopped) break;
        const code = (err as { code?: number }).code;
        if (code !== undefined && RESUME_LOST_CODES.has(code)) {
          console.warn(`[${opts.name}] saved stream position is no longer available; starting from now`);
          lastToken = undefined;
          await opts.onTokenLost?.();
          continue;
        }
        console.error(`[${opts.name}] change stream error: ${(err as Error).message}. Retrying in ${backoff / 1000}s`);
        await sleep(backoff);
        backoff = Math.min(backoff * 2, 30_000);
      } finally {
        await stream?.close().catch(() => {});
        stream = null;
      }
    }
  }

  const running = run();
  return {
    async stop() {
      stopped = true;
      await stream?.close().catch(() => {});
      await running;
    },
  };
}
