# Architecture

An Express app that keeps its data in one JSON file.

## Files

| File or folder | Job |
| --- | --- |
| `apiServer.mjs` | Reads the command line flags and starts the server |
| `app.mjs` | Builds the app from middlewares and routers |
| `middlewares/` | Logging, delay, and authentication |
| `routers/` | The routes, grouped by area |
| `repository.mjs` | Reads and saves the database |
| `masking.mjs` | Hides passwords and card numbers |
| `initial_data/`, `reloadDatabase.mjs` | Create `database.json` |
| `loadPostgres.mjs` | Copies `database.json` to PostgreSQL |
| `public/` | Static files, such as images |
| `tests/` | Automated tests |
| `bruno/` | Sample requests for demonstrations |

## What happens to a request

`app.mjs` sets this order:

1. Allow calls from any site (CORS)
1. Remove `/api` from the start of the URL, so `/api/films` and `/films` are the same
1. Parse the body
1. Log the request, then delay it if `--delay` is on
1. Send a static file, if the URL matches one in `public/`
1. Tell browsers not to cache the response
1. Read the login token and set `req.user`
1. Run the matching route

The README explains [middlewares and routers](../README.md#middlewares-and-routers).

## Authentication

`/login` returns a signed token (JWT) holding the user. The client sends it with each request, and `authenticationMiddleware` puts the user in `req.user`. The middleware never refuses a request. Each route decides what to allow.

`--skipAuth` sets `req.skipAuth`, which tells the routes to allow everyone.

## Data

`repository.mjs` reads the whole file each time a route needs data, and writes the whole file on each save. Set the `DB_FILE` environment variable to use a different file, as the tests do.

## Adding things

- **A collection with ordinary routes:** Add it to `collections` in `routers/resources.router.mjs`.
- **A special route:** Add it to the matching router. If you create a router, add it in `app.mjs` before `resourcesRouter`.
- **A middleware:** Add it in `app.mjs`. Order matters.
- **A field or collection:** Update `initial_data/` or `reloadDatabase.mjs`, `loadPostgres.mjs`, and [DATABASE.md](../DATABASE.md). Then run `npm run load-db`.
