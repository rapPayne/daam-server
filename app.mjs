// Builds the app without starting it, so tests can import it without opening a port.
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { loggingMiddleware } from './middlewares/logging-middleware.mjs';
import { authenticationMiddleware } from './middlewares/authentication-middleware.mjs';
import { authRouter } from './routers/auth.router.mjs';
import { orderRouter } from './routers/order.router.mjs';
import { showingsRouter } from './routers/showings.router.mjs';
import { reservationsRouter } from './routers/reservations.router.mjs';
import { resourcesRouter } from './routers/resources.router.mjs';
import { delayMiddleware } from './middlewares/delay-middleware.mjs';

// Options are parameters, not command line flags, so each test can choose its own.
export function createApp({ skipAuth = false, delay = 0 } = {}) {
  const app = express();
  app.set('json spaces', 2); // Indent JSON so it's easy to read

  // Order matters from here down.
  app.use(cors({ origin: true, credentials: true })); // Any site may call us, with or without cookies
  app.use((req, res, next) => {
    req.url = req.url.replace(/^\/api\//, '/'); // Makes the /api prefix optional
    next();
  });

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: false })); // For plain HTML forms
  app.use(loggingMiddleware)
  if (delay > 0) app.use(delayMiddleware(delay))
  app.use(express.static('public'));
  app.use((req, res, next) => {
    res.set({ 'Cache-Control': 'no-cache', Pragma: 'no-cache', Expires: '-1' }); // Always show current data
    next();
  });
  app.use(cookieParser());

  app.use(authenticationMiddleware(skipAuth)); // Before the routers because it sets req.user

  app.use(authRouter);         // Login, register, and account
  app.use(orderRouter);        // For food ordering
  app.use(reservationsRouter); // For ticket ordering
  app.use(showingsRouter);
  // TODO: Some labs use query features we don't support (_sort, _page, q, _expand, filtering...). Add them if they're needed.
  app.use(resourcesRouter);    // Last, so it only handles what the others don't

  app.use((req, res) => res.status(404).json({})); // Nothing matched

  return app;
}
