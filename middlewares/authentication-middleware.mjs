import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { isMaskedPassword } from '../masking.mjs';

export const jwtSecret = "This is the daam-jwt-secret-key! Oooooooh!";
export const SALT_ROUNDS = 10;

/**
 * Runs on every request. If the request has an authorization header, decodes the JWT token and puts
 * the user in req.user. It never refuses a request. Routes check req.user to decide that.
 * @param {boolean} skipAuth Sets req.skipAuth, which tells the routes to allow everyone
 */
export const authenticationMiddleware = (skipAuth) => (req, res, next) => {
  if (skipAuth) req.skipAuth = true;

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
};

// Add this to any route that needs a logged-in user. --skipAuth allows everyone.
export const requireLogin = (req, res, next) => {
  if (!req.user && !req.skipAuth) return res.status(403).send("Please log in first");
  next();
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
