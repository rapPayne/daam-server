// Plain list/get/create/update/delete routes for our collections.
// Register this after the other routers so their special versions (like GET /orders) win.
import express from 'express';
import { readDatabase, saveDatabase } from '../repository.mjs';
import { sanitizeUserForResponse, sanitizeOrder, restoreMaskedValues } from '../masking.mjs';
import { hashSentPassword } from '../middlewares/authentication-middleware.mjs';

// Who may do something. "id" is the record's id from the URL, if there is one.
const anyone = null; // Not even logged in
const admins = (user) => user.adminUser;
const staff = (user) => user.adminUser || user.isServer;
const adminsOrSelf = (user, id) => user.adminUser || String(user.id) === id;

// Only what's listed here is reachable. Nothing is exposed automatically.
const collections = {
  users: { read: adminsOrSelf, write: admins },
  menuItems: { read: anyone, write: admins },
  films: { read: anyone, write: admins },
  theaters: { read: anyone, write: admins },
  showings: { read: anyone, write: admins },
  // Reading these two is handled, with its own checks, in their own routers
  orders: { read: staff, write: staff }, // Servers and the kitchen update the status
  reservations: { read: admins, write: admins },
};

// Runs before a route and refuses anyone the rule doesn't allow. --skipAuth allows everyone.
const allow = (rule) => (req, res, next) => {
  if (rule === anyone || req.skipAuth) return next();
  if (!req.user) return res.status(403).send("Please log in first");
  if (!rule(req.user, req.params.id)) return res.status(401).send("You don't have permission to do that");
  next();
}

// Hides passwords and card numbers. Everything else is sent as is.
const forResponse = (name, record) => {
  if (name === 'users') return sanitizeUserForResponse(record);
  if (name === 'orders') return sanitizeOrder(record);
  return record;
};

// Compares as text because ids in the URL are always text
const findIndex = (records, id) => records.findIndex(r => String(r.id) === String(id));

const notFound = (res) => res.status(404).json({});

const getOneRoute = (name) => (req, res) => {
  const record = readDatabase()[name].find(r => String(r.id) === req.params.id);
  if (!record) return notFound(res);
  res.json(forResponse(name, record));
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
  res.status(201).json(forResponse(name, record));
}

// "merge" decides how the old record and the request body combine
const updateRoute = (name, merge) => (req, res) => {
  const db = readDatabase();
  const index = findIndex(db[name], req.params.id);
  if (index === -1) return notFound(res);
  const old = db[name][index];
  const sent = restoreMaskedValues(old, req.body); // Don't save our own masks
  db[name][index] = { ...merge(old, sent), id: old.id }; // The id can't be changed
  saveDatabase(db);
  res.json(forResponse(name, db[name][index]));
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

// These come last because the functions above must exist first
export const resourcesRouter = express.Router();
// Users need their passwords hashed. The routes below then save them.
resourcesRouter.post('/users', allow(collections.users.write), hashSentPassword);
resourcesRouter.patch('/users/:id', allow(collections.users.write), hashSentPassword);
resourcesRouter.put('/users/:id', allow(collections.users.write), hashSentPassword);

// Categories are plain strings with no ids, so they can only be listed
resourcesRouter.get('/categories', (req, res) => res.json(readDatabase().categories));

for (const [name, { read, write }] of Object.entries(collections)) {
  resourcesRouter.get(`/${name}`, allow(read), (req, res) => res.json(readDatabase()[name].map(r => forResponse(name, r))));
  resourcesRouter.get(`/${name}/:id`, allow(read), getOneRoute(name));
  resourcesRouter.post(`/${name}`, allow(write), createRoute(name));
  resourcesRouter.patch(`/${name}/:id`, allow(write), updateRoute(name, (old, changes) => ({ ...old, ...changes }))); // Keeps fields not sent
  resourcesRouter.put(`/${name}/:id`, allow(write), updateRoute(name, (old, replacement) => replacement));            // Drops fields not sent
  resourcesRouter.delete(`/${name}/:id`, allow(write), deleteRoute(name));
}
