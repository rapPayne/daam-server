// Starts the server: reads the command line flags, then listens. The app itself is built in app.mjs.
import process from 'process';
import { createApp } from './app.mjs';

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

createApp({ skipAuth, delay }).listen(port, () => {
  console.log(`API Server is running on port ${port}.`)
  console.log('Please keep it running during all lab exercises.')
});
