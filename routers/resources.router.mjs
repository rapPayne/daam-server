// Plain list/get/create/update/delete routes for our collections.
// Register this after the other routers so their special versions (like GET /orders) win.
import { readDatabase, saveDatabase } from '../repository.mjs';

// Only what's listed here is reachable. Nothing is exposed automatically.
const collections = ['users', 'menuItems', 'films', 'theaters', 'showings', 'orders', 'reservations'];

export const resourcesRouter = (app) => {
  // Categories are plain strings with no ids, so they can only be listed
  app.get('/categories', (req, res) => res.json(readDatabase().categories));

  for (const name of collections) {
    app.get(`/${name}`, (req, res) => res.json(readDatabase()[name]));
    app.get(`/${name}/:id`, getOneRoute(name));
    app.post(`/${name}`, createRoute(name));
    app.patch(`/${name}/:id`, updateRoute(name, (old, changes) => ({ ...old, ...changes }))); // Keeps fields not sent
    app.put(`/${name}/:id`, updateRoute(name, (old, replacement) => replacement));            // Drops fields not sent
    app.delete(`/${name}/:id`, deleteRoute(name));
  }
}

// Compares as text because ids in the URL are always text
const findIndex = (records, id) => records.findIndex(r => String(r.id) === String(id));

const notFound = (res) => res.status(404).json({});

const getOneRoute = (name) => (req, res) => {
  const record = readDatabase()[name].find(r => String(r.id) === req.params.id);
  if (!record) return notFound(res);
  res.json(record);
}

const createRoute = (name) => (req, res) => {
  const db = readDatabase();
  const record = { ...req.body, id: req.body.id || getNextId(db[name]) };
  if (findIndex(db[name], record.id) !== -1) {
    res.status(400).send(`${name} ${record.id} already exists`);
    return;
  }
  db[name].push(record);
  saveDatabase(db);
  res.location(`${req.protocol}://${req.get('host')}${req.path}/${record.id}`); // Where to find the new record
  res.set('Access-Control-Expose-Headers', 'Location'); // Lets browser code read it
  res.status(201).json(record);
}

// "merge" decides how the old record and the request body combine
const updateRoute = (name, merge) => (req, res) => {
  const db = readDatabase();
  const index = findIndex(db[name], req.params.id);
  if (index === -1) return notFound(res);
  const old = db[name][index];
  db[name][index] = { ...merge(old, req.body), id: old.id }; // The id can't be changed
  saveDatabase(db);
  res.json(db[name][index]);
}

const deleteRoute = (name) => (req, res) => {
  const db = readDatabase();
  const index = findIndex(db[name], req.params.id);
  if (index === -1) return notFound(res);
  const [deleted] = db[name].splice(index, 1);
  // Don't leave orders behind that belong to nobody
  if (name === 'users') db.orders = db.orders.filter(o => o.userId !== deleted.id);
  saveDatabase(db);
  res.json({});
}

// Highest id + 1. Number() because a client can choose a text id, and "200" + 1 is "2001".
const getNextId = (records) =>
  records.reduce((highest, { id }) => (Number(id) > highest ? Number(id) : highest), 0) + 1;
