/**
 * Changes a team directly in MongoDB with the raw driver: no API, no Mongoose model,
 * exactly what an admin would do in mongosh. Proves requirement 7: subscribers are
 * notified because the change stream sees the write, not because the API sent anything.
 *
 *   npm run direct -- RCB captain "Virat Kohli"
 *   npm run direct -- RCB wins 10 losses 5 points 20      (one update, several fields)
 */
import 'dotenv/config';
import { MongoClient } from 'mongodb';
import { env } from '@/lib/env';

const [short, ...pairs] = process.argv.slice(2);
if (!short || pairs.length < 2 || pairs.length % 2 !== 0) {
  console.error('Usage: npm run direct -- <TEAM> <field> <value> [<field> <value> ...]');
  process.exit(1);
}

const $set: Record<string, string | number> = {};
for (let i = 0; i < pairs.length; i += 2) {
  const value = pairs[i + 1];
  $set[pairs[i]] = /^\d+$/.test(value) ? Number(value) : value;
}

const client = new MongoClient(env.mongoUri);
try {
  await client.connect();
  const result = await client.db(env.mongoDb).collection('teams').updateOne({ short: short.toUpperCase() }, { $set });
  if (result.matchedCount === 0) console.error(`No team with short name "${short}"`);
  else console.log(`[direct] ${short.toUpperCase()} $set ${JSON.stringify($set)} → modified ${result.modifiedCount}`);
} finally {
  await client.close();
}
