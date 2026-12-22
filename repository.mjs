import fs from 'fs'

// The one place the path is set. Tests set DB_FILE so they never touch the real data.
export const dbFile = process.env.DB_FILE ?? './database.json';

export function readDatabase() {
  return JSON.parse(fs.readFileSync(dbFile));
}

export function saveDatabase(db) {
  fs.writeFileSync(dbFile, JSON.stringify(db));
}