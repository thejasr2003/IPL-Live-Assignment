/**
 * Seeds the database: the 10 teams, the admin user and all indexes.
 *   npm run seed    — idempotent; never overwrites teams or users that already exist.
 *   npm run reset   — drops every app collection first, for clean demo data.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { hashPassword } from '@/lib/auth';
import { connectDb, disconnectDb } from '@/lib/db';
import { env } from '@/lib/env';
import { Match } from '@/models/Match';
import { Meta } from '@/models/Meta';
import { Notification } from '@/models/Notification';
import { Team } from '@/models/Team';
import { User } from '@/models/User';
import { TEAMS } from './data/teams';

const reset = process.argv.includes('--reset');

async function main() {
  await connectDb();
  const db = mongoose.connection.db!;
  console.log(`[seed] connected to database "${env.mongoDb}"`);

  if (reset) {
    for (const name of ['teams', 'users', 'notifications', 'matches', 'meta']) {
      await db.dropCollection(name).catch(() => {}); // fine if it does not exist yet
    }
    console.log('[seed] reset: dropped teams, users, notifications, matches, meta');
  }

  for (const model of [Team, User, Notification, Match, Meta]) {
    await model.createCollection().catch(() => {});
    await model.syncIndexes();
  }
  console.log('[seed] collections and indexes ready');

  // Pre-images let the change stream diff whole-document replacements (replaceOne).
  try {
    await db.command({ collMod: 'teams', changeStreamPreAndPostImages: { enabled: true } });
    console.log('[seed] change-stream pre-images enabled on teams');
  } catch (err) {
    console.log(`[seed] pre-images not available (${(err as Error).message}); updates still work, replaceOne is not diffed`);
  }

  let inserted = 0;
  for (const team of TEAMS) {
    const res = await Team.updateOne({ short: team.short }, { $setOnInsert: team }, { upsert: true });
    inserted += res.upsertedCount;
  }
  const teams = await Team.find().sort({ titles: -1, name: 1 }).lean();
  console.log(`[seed] ${teams.length} teams (${inserted} new):`);
  console.table(
    teams.map((t) => ({ short: t.short, name: t.name, captain: t.captain, titles: t.titles, record: `${t.wins}-${t.losses}`, points: t.points })),
  );

  const adminUsername = (process.env.ADMIN_USERNAME || 'admin').toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || 'admin123';
  const existing = await User.findOne({ username: adminUsername });
  if (existing) {
    if (existing.role !== 'admin') await User.updateOne({ _id: existing._id }, { $set: { role: 'admin' } });
    console.log(`[seed] admin user "${adminUsername}" already exists`);
  } else {
    await User.create({ username: adminUsername, passwordHash: await hashPassword(adminPassword), role: 'admin' });
    console.log(`[seed] admin user created: ${adminUsername} / ${adminPassword}`);
  }
}

main()
  .catch((err) => {
    console.error('[seed] failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => disconnectDb());
