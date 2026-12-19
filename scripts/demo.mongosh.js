// Direct MongoDB change for the demo (requirement 7): run it with mongosh while the app
// is open. The server's change stream notices it and notifies subscribers, even though
// no API call was made.
//
//   mongosh "<your MONGODB_URI without the ?query>/ipl_live" scripts/demo.mongosh.js
//
// It toggles RCB's captain between two names so it can be re-run.
const team = db.teams.findOne({ short: 'RCB' });
const next = team.captain === 'Virat Kohli' ? 'Rajat Patidar' : 'Virat Kohli';
db.teams.updateOne({ short: 'RCB' }, { $set: { captain: next } });
print(`RCB captain: ${team.captain} -> ${next}`);
