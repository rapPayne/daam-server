import fs from 'fs'

// The one place the path is set. Tests set DB_FILE so they never touch the real data.
export const dbFile = process.env.DB_FILE ?? './database.json';

export function readDatabase() {
  return JSON.parse(fs.readFileSync(dbFile));
}

export function saveDatabase(db) {
  fs.writeFileSync(dbFile, JSON.stringify(db));
}

// Highest id + 1. Number() because a client can choose a text id, and "200" + 1 is "2001".
// Ids that aren't numbers count as 0.
export const getNextId = (records) =>
  Math.max(0, ...records.map(r => Number(r.id) || 0)) + 1;
