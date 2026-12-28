// Logging in, registering, and updating your own account.
// Reading the token on each request is in authentication-middleware.mjs
import express from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { readDatabase, saveDatabase } from '../repository.mjs';
import { sanitizeUserForResponse, isMaskedPassword, isMaskedPan } from '../masking.mjs';
import { jwtSecret, SALT_ROUNDS } from '../middlewares/authentication-middleware.mjs';

export const authRouter = express.Router();

// POST /login - if good username/password, write an auth token.
authRouter.post("/login", async (req, res) => {
  const { username, password } = req.body;
  const db = readDatabase();
  const users = db.users;

  // Find user by username only
  const user = users.find(u => u.username === username);

  // bcrypt throws if either password isn't a string, which would crash the server.
  // The saved one can be missing if an admin created the user without a password.
  if (typeof user?.password !== 'string' || typeof password !== 'string') {
    res.status(401).send("Bad username or password");
    return;
  }

  // Compare plaintext password with hashed password
  const passwordMatch = await bcrypt.compare(password, user.password);

  if (!passwordMatch) {
    res.status(401).send("Bad username or password");
    return;
  }

  // Success
  const jwtToken = makeJwtToken(user);
  res.header('Authorization', `Bearer ${jwtToken}`);
  const sanitizedUser = sanitizeUserForResponse(user, '****');
  res.status(200).send(sanitizedUser);
});

// POST /register
authRouter.post("/register", async (req, res) => {
  const newUser = req.body;
  const { username, password, email, phone, } = newUser;
  console.log('hit register', newUser) // Shows the whole record for class demos

  if (!username || !password) {
    res.status(401).send(`Username and password are needed to register`);
    return;
  }
  // bcrypt throws if the password isn't a string, which would crash the server
  if (typeof password !== 'string') {
    res.status(400).send("Password must be text");
    return;
  }
  // Hash before reading the database. Nothing may "await" between reading and saving, or we'd
  // overwrite changes that other requests made while we waited.
  const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);

  const db = readDatabase();
  const { users } = db;

  const duplicate = findDuplicateField(users, newUser);
  if (duplicate) {
    res.status(400).send(`${newUser[duplicate]} already exists. Login or register with a different ${duplicate}.`);
    return;
  }

  const card = newUser.creditCard ?? newUser.credit_card ?? newUser; // Clients send the card in any of these ways
  // List each field so a client can't choose its own id or rights, or save anything we don't expect
  const user = {
    id: getNextUserId(users),
    username,
    password: hashedPassword,
    first: newUser.first,
    last: newUser.last,
    email,
    phone,
    imageUrl: newUser.imageUrl,
    creditCard: { pan: card.pan, expiryMonth: card.expiryMonth, expiryYear: card.expiryYear }, // Never save the CVV
    adminUser: false,
    isServer: false,
  };

  db.users.push(user);
  saveDatabase(db);

  const jwtToken = makeJwtToken({ ...user });
  res.header('Authorization', `Bearer ${jwtToken}`);
  const sanitizedUser = sanitizeUserForResponse(user, '***');
  res.status(200).send(sanitizedUser);
});

// PATCH /account/:id
/**
 * For updating an existing account */
authRouter.patch("/account/:id", async (req, res) => {
  let userId = +req.params.id;
  let user = req.user;  // Get the authenticated user (set in the auth middleware from JWT)
  console.log("Updating account info for user", userId);
  if (!user && !req.skipAuth) {
    res.status(403).send("Please log in before trying to update your account info")
    return;
  }
  if ((user?.id !== userId) && !req.skipAuth) {
    res.status(401).send(`You can only update info for account ${user?.id}`)
    return;
  }

  const updatedUser = req.body;
  // bcrypt throws if the password isn't a string, which would crash the server
  if (updatedUser.password !== undefined && typeof updatedUser.password !== 'string') {
    res.status(400).send("Password must be text");
    return;
  }

  // Only hash a real new password, not a missing one or our own mask.
  // Do it before reading the database, for the same reason as in /register.
  const hasNewPassword = updatedUser.password !== undefined && !isMaskedPassword(updatedUser.password);
  const newHash = hasNewPassword ? await bcrypt.hash(updatedUser.password, SALT_ROUNDS) : undefined;

  const db = readDatabase();

  let oldUser = db.users.find(u => u.id === userId);
  if (!oldUser) {
    res.status(400).send(`User ${userId} doesn't exist. Try again with your user id`);
    return;
  }

  const otherUsers = db.users.filter(u => u.id !== userId); // Keeping your own username is fine
  const duplicate = findDuplicateField(otherUsers, updatedUser);
  if (duplicate) {
    res.status(400).send(`${updatedUser[duplicate]} already exists. Please choose a different ${duplicate}.`);
    return;
  }

  // The card number can arrive in any of three places. A masked one counts as not sent.
  const sentPan = updatedUser.pan ?? updatedUser.creditCard?.pan ?? updatedUser.credit_card?.pan;
  const newPan = isMaskedPan(sentPan) ? undefined : sentPan;

  // Any field that wasn't sent keeps its old value
  let newUser = {
    ...oldUser,
    username: updatedUser.username ?? oldUser.username,
    password: newHash ?? oldUser.password,
    email: updatedUser.email ?? oldUser.email,
    phone: updatedUser.phone ?? oldUser.phone,
    first: updatedUser.first ?? oldUser.first,
    last: updatedUser.last ?? oldUser.last,
    imageUrl: updatedUser.imageUrl ?? oldUser.imageUrl,
    creditCard: {
      pan: newPan ?? oldUser.creditCard?.pan,
      expiryMonth: updatedUser.expiryMonth ?? updatedUser.creditCard?.expiryMonth ?? updatedUser.credit_card?.expiryMonth ?? oldUser.creditCard?.expiryMonth,
      expiryYear: updatedUser.expiryYear ?? updatedUser.creditCard?.expiryYear ?? updatedUser.credit_card?.expiryYear ?? oldUser.creditCard?.expiryYear,
    },
    // NOTE: Do not change adminUser or isServer here or any user can self-promote.
  }
  db.users = db.users.map(user => user.id === userId ? newUser : user); // Replace existing user with modified user

  saveDatabase(db);

  // const jwtToken = makeJwtToken({ ...user, password: "***" });
  // res.header('Authorization', `Bearer ${jwtToken}`);
  const sanitizedUser = sanitizeUserForResponse(newUser, '***');
  res.status(200).send(sanitizedUser);
});

// Anyone holding a token can read what's in it, so hide the password and card number
function makeJwtToken(user) {
  return jwt.sign(sanitizeUserForResponse(user), jwtSecret);
}

// Returns the name of the first field that another user already has, such as "email".
// Skips fields that weren't sent, because email and phone are optional.
const findDuplicateField = (otherUsers, user) =>
  ["username", "email", "phone"].find(field =>
    user[field] && otherUsers.some(other => other[field] === user[field]));

const getNextUserId = (users) =>
  users.reduce((prev, curr) => (prev > curr.id) ? prev : curr.id, 0) + 1;
