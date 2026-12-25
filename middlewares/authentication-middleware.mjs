// need cookieParser middleware before we can do anything with cookies
import { readDatabase, saveDatabase } from '../repository.mjs';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { maskPan } from '../routers/order.router.mjs';

const jwtSecret = "This is the daam-jwt-secret-key! Oooooooh!";
const SALT_ROUNDS = 10;

export const sanitizeUserForResponse = (user, passwordMask = '****') => {
  const sanitizedUser = { ...user, password: passwordMask };

  delete sanitizedUser.credit_card;

  const card = user.creditCard ?? user.credit_card;
  if (card) {
    sanitizedUser.creditCard = { ...card, pan: maskPan(card.pan) };
  }

  return sanitizedUser;
};

// Our responses hide the password and card number behind asterisks. If a client sends one of those
// user objects back to us, these spot the masked values so we don't save them over the real ones.
const isMaskedPassword = (password) => password === '***' || password === '****'; // The two masks we send
const isMaskedPan = (pan) => String(pan).includes('*'); // A real card number never has an asterisk

// Swaps any masked values a client sent back for the real ones from the saved user
export const restoreMaskedValues = (oldUser, sent) => {
  const restored = { ...sent };
  if (isMaskedPassword(sent.password)) restored.password = oldUser.password;
  if (isMaskedPan(sent.creditCard?.pan)) restored.creditCard = { ...sent.creditCard, pan: oldUser.creditCard?.pan };
  return restored;
};

// Runs before the /users routes that save, so they never store a readable password.
// Hashing here, before the route reads the database, also means other requests' changes aren't lost.
export const hashSentPassword = async (req, res, next) => {
  const { password } = req.body;
  if (password === undefined || isMaskedPassword(password)) return next(); // No new password to hash
  // bcrypt throws if the password isn't a string, which would crash the server
  if (typeof password !== 'string') return res.status(400).send("Password must be text");
  req.body.password = await bcrypt.hash(password, SALT_ROUNDS);
  next();
};

/**
 * This middleware should be run on every request.
 * If the request has an authorization header, decode the JWT token and store the user in req.user.
 * Then, subsequent sensitive functions can just check req.user for authorization.
 * @param {function} app The express app itself
 */
export function authRouter(app) {
  app.use((req, res, next) => {
    // check if client sent our JWT token in the 'authorization' header.
    const authHeader = req.headers['authorization'];
    const jwtToken = authHeader && authHeader.split(' ')[1];
    // Get the username/data from the jwtToken and put it in req.user
    jwt.verify(jwtToken, jwtSecret, (err, user) => {
      if (err) {
        console.warn("No user found")
        return; // user isn't validated
      }
      req.user = user;
    });
    next();
  });

  // Middleware to skip auth for certain routes
  app.use((req, res, next) => {
    if (app.skipAuth)
      req.skipAuth = true;
    next();
  });

  // POST /login - if good username/password, write an auth token.
  app.post("/login", async (req, res) => {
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
  app.post("/register", async (req, res) => {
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

    let user;
    user = users.find(u => u.username === username);
    if (user) {
      res.status(400).send(`${username} already exists. Login or register with a different username.`);
      return;
    }
    user = users.find(u => u.email === email);
    if (user) {
      res.status(400).send(`${email} already exists. Login or register with a different email.`);
      return;
    }

    user = users.find(u => u.phone === phone);
    if (user) {
      res.status(400).send(`${phone} already exists. Login or register with a different phone.`);
      return;
    }

    // Our values come after ...newUser so a client can't choose its own id (and take over an account) or rights
    user = { ...newUser, id: getNextUserId(users), password: hashedPassword, adminUser: false, isServer: false };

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
  app.patch("/account/:id", async (req, res) => {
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

    // The card number can arrive in any of three places. A masked one counts as not sent.
    const sentPan = updatedUser.pan ?? updatedUser.creditCard?.pan ?? updatedUser.credit_card?.pan;
    const newPan = isMaskedPan(sentPan) ? undefined : sentPan;

    // Any field that wasn't sent keeps its old value
    let newUser = {
      ...oldUser,
      username: updatedUser.username ?? oldUser.username, //TODO: Make sure username isn't already taken
      password: newHash ?? oldUser.password,
      email: updatedUser.email ?? oldUser.email, //TODO: Make sure email isn't already taken
      phone: updatedUser.phone ?? oldUser.phone, //TODO: Make sure phone isn't already taken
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
}

function makeJwtToken(user) {
  return jwt.sign({ ...user, password: "***" }, jwtSecret);
}

export const getNextUserId = (users) =>
  users.reduce((prev, curr) => (prev > curr.id) ? prev : curr.id, 0) + 1;
