// Builds the app without starting it, so tests can import it without opening a port.
import jsonServer from 'json-server';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { dbFile } from './repository.mjs';
import { loggingMiddleware } from './middlewares/logging-middleware.mjs';
import { authRouter } from './middlewares/authentication-middleware.mjs';
import { orderRouter } from './routers/order.router.mjs';
import { showingsRouter } from './routers/showings.router.mjs';
import { reservationsRouter } from './routers/reservations.router.mjs';
import { delayMiddleware } from './middlewares/delay-middleware.mjs';

// Options are parameters, not command line flags, so each test can choose its own.
export function createApp({ skipAuth = false, delay = 0 } = {}) {
  const app = jsonServer.create()
  app.skipAuth = skipAuth; // authRouter copies this to req.skipAuth

  // TODO: json-server keeps its own in-memory copy of this file, so its writes can erase changes made by saveDatabase().
  // TODO: Some labs use json-server's query features (_sort, _page, q, _expand...). Check them if we replace it.
  const router = jsonServer.router(dbFile)
  const middlewares = jsonServer.defaults(); // noCors b/c cookies aren't written when CORS is set to '*'

  // Order matters from here down.
  //app.use(cors({ origin: 'http://localhost:4200', credentials: true }));
  app.use(cors({ origin: '*' }));
  app.use(jsonServer.rewriter({ "/api/*": "/$1" }));

  app.use(jsonServer.bodyParser)
  app.use(loggingMiddleware)
  if (delay > 0) app.use(delayMiddleware(delay))
  app.use(middlewares)
  app.use(cookieParser());

  authRouter(app);         // Before the other routers because it sets req.user
  orderRouter(app);        // For food ordering
  reservationsRouter(app); // For ticket ordering
  showingsRouter(app);

  app.use(router); // Last, so json-server only handles what our routes don't

  return app;
}
