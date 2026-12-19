/**
 * One shared Mongoose connection for the whole process. The custom server and every
 * Next.js route handler call connectDb(); the promise is cached on globalThis so dev-mode
 * hot reloads and separately bundled route handlers never open a second pool.
 */
import mongoose from 'mongoose';
import { env } from './env';

const globalCache = globalThis as unknown as { __iplMongoose?: Promise<typeof mongoose> };

export function connectDb(): Promise<typeof mongoose> {
  if (!globalCache.__iplMongoose) {
    globalCache.__iplMongoose = mongoose
      .connect(env.mongoUri, {
        dbName: env.mongoDb,
        serverSelectionTimeoutMS: 15_000,
      })
      .catch((err) => {
        // Forget the failed attempt so the next request retries instead of failing forever.
        globalCache.__iplMongoose = undefined;
        throw err;
      });
  }
  return globalCache.__iplMongoose;
}

export async function disconnectDb(): Promise<void> {
  globalCache.__iplMongoose = undefined;
  await mongoose.disconnect();
}
