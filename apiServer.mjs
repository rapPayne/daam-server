// Starts the server: reads the command line flags, then listens. The app itself is built in app.mjs.
import fs from 'fs';
import process from 'process';
import { createApp } from './app.mjs';
import { dbFile } from './repository.mjs';

const port = 3008;

// Process command line arguments
// We can choose to skip authorization to make development easier. Just add the --skipAuth flag when running.
const args = process.argv.slice(2);
let skipAuth = false;
let delay = 0;

args.forEach((arg, index) => {
  if (arg === '--skipAuth' || arg === '-s') {
    skipAuth = true;
    console.warn('Skipping authorization. This is only for development purposes.');
  } else if (arg === '--delay' || arg === '-d') {
    const delayValue = parseInt(args[index + 1], 10);
    if (!isNaN(delayValue)) {
      delay = delayValue;
      console.warn(`Adding a ${delay} millisecond delay to all responses for debugging purposes.`);
    } else {
      console.warn('Invalid delay value. Using default delay of 0.');
    }
  }
});

// Every route needs the database, so stop now with instructions instead of failing on each request.
if (!fs.existsSync(dbFile)) {
  console.error(`\nCan't find the database (${dbFile}). To create it, run:\n\n  npm run load-db\n\nThen start the server again.\n`);
  process.exit(1);
}

createApp({ skipAuth, delay }).listen(port, () => {
  console.log(`API Server is running on port ${port}.`)
  console.log('Please keep it running during all lab exercises.')
});
