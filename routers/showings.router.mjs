import express from 'express';
import { readDatabase } from '../repository.mjs';

// Return all reservations for a given showingId
const getReservationsForAShowingRoute = (req, res) => {
  // TODO: if this showing_id isn't a number, return a 400-series
  const showing_id = +req.params.showing_id;  // Convert the string to a number

  const databaseContents = readDatabase();
  res.json(databaseContents
    .reservations
    .filter(s => s.showing_id === showing_id)
  );
};

const getShowingsForAFilmIdAndDate = (req, res) => {
  // TODO: if this film_id isn't a number, return a 400-series
  const film_id = +req.params.film_id;  // Convert the string to a number
  const day = parseDay(req.params.date);
  if (!day) {
    res.status(400).send('The date must be a real date written as YYYY-MM-DD or MM-DD, without a time. Examples: 2026-07-28 or 07-28.');
    return;
  }

  //TODO: Handle errors
  res.json(readDatabase()
    .showings
    .filter(s => s.film_id === film_id && toDay(s.showing_time) === day)
  );
};

// The day a moment falls on in the server's time zone, as YYYY-MM-DD (how 'en-CA' writes dates).
// Showing times are stored in GMT, where an evening showing in the US is already the next day.
const toDay = (time) => new Date(time).toLocaleDateString('en-CA');

// Turns YYYY-MM-DD or MM-DD into YYYY-MM-DD. Returns undefined for anything else.
export function parseDay(text, now = new Date()) {
  const [, year, monthDay] = text.match(/^(?:(\d{4})-)?(\d{2}-\d{2})$/) ?? [];
  if (!monthDay) return undefined;
  const day = `${year ?? guessYear(monthDay, now)}-${monthDay}`;
  // Date rolls impossible days forward (02-30 becomes 03-02), so a real day is one that doesn't change
  const [y, m, d] = day.split('-');
  return toDay(new Date(y, m - 1, d)) === day ? day : undefined;
}

// This year, unless that was over six months ago. So in December, 01-05 means next January.
function guessYear(monthDay, now) {
  const thisYear = now.getFullYear();
  const sixMonthsAgo = new Date(now);
  sixMonthsAgo.setMonth(now.getMonth() - 6);
  return `${thisYear}-${monthDay}` < toDay(sixMonthsAgo) ? thisYear + 1 : thisYear;
}

// These come last because the functions above must exist first
export const showingsRouter = express.Router();
// Remember, plain old showings routes for all verbs are in resources.router.mjs
showingsRouter.get('/showings/:showing_id/reservations', getReservationsForAShowingRoute);
showingsRouter.get('/showings/:film_id/:date', getShowingsForAFilmIdAndDate);
