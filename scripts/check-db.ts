/**
 * Connectivity check: confirms the Atlas cluster is reachable, writable and supports
 * change streams (which need a replica set). Run with `npx tsx scripts/check-db.ts`.
 */
import 'dotenv/config';
import { MongoClient } from 'mongodb';

const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB ?? 'ipl_live';
if (!uri) throw new Error('MONGODB_URI missing from .env');

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 15_000 });
try {
  await client.connect();
  const hello = await client.db('admin').command({ hello: 1 });
  console.log(`CONNECT       OK  (replica set: ${hello.setName ?? 'NONE'})`);
  const probe = client.db(dbName).collection('_probe');
  const stream = probe.watch();
  const next = stream.tryNext();
  await probe.insertOne({ at: new Date() });
  console.log('WRITE         OK');
  let event = await next;
  for (let i = 0; !event && i < 10; i++) event = await stream.tryNext();
  console.log(`CHANGE STREAM ${event ? 'OK  (received insert event)' : 'FAIL (no event)'}`);
  await stream.close();
  await probe.drop();
} catch (err) {
  const e = err as Error;
  console.log(`FAIL  ${e.name}: ${e.message.replace(/\/\/[^@]*@/g, '//***@')}`);
  process.exitCode = 1;
} finally {
  await client.close();
}
