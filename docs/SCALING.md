# Taking it to production

The current design is deliberately one process. Here is what would change, roughly in order of need.

**Several server instances**
- **Change-stream consumers:** with N instances, each would process every event and the unique
  index would discard the duplicates. That's correct, but wasteful. Better: elect one leader (a lease
  document with a TTL in `meta`, or a Kubernetes lease) that runs the watchers, and publish its output
  to the others through **Redis pub/sub** (or NATS). Each instance pushes to the sockets it holds.
- **Sockets:** clients can connect to any instance once fan-out goes through pub/sub, so no sticky
  sessions are needed for correctness. Use them only if WebSocket upgrades are balanced poorly.
- **Login rate limiting** moves from memory to Redis.

**Large audiences**
- A very popular team means one event fans out to many users: batch the subscriber query with a cursor
  and `bulkWrite` in chunks of about 1000. Optionally move the fan-out to a queue worker.
- Notifications grow forever: add a TTL index (e.g. 90 days) or archive old ones.
- The live score is identical for everyone, so it could go through a CDN or edge pub/sub.

**Auth and security**
- Short-lived access tokens with refresh-token rotation and revocation; `COOKIE_SECURE=true` behind HTTPS.
- Audit log of admin changes (who changed what). A change stream on `teams` already sees every change.
- Security headers (CSP, HSTS), and request size limits at the proxy.

**Operations**
- Structured JSON logs; metrics for event lag (`clusterTime` → push time), socket counts, push failures and watcher restarts.
- Alert when the watcher reports lost resume-token history (`ChangeStreamHistoryLost`), and size the oplog for the longest outage you want to survive.
- Health endpoint reporting database, watcher and hub status for the load balancer.
- `docker-compose` with `mongo --replSet rs0` for local development without Atlas.
