# DAAM API Server

A REST API for the **Dinner-and-a-Movie** (DAAM) restaurant and cinema app. Order food, buy movie tickets, and manage users.

**This is a teaching project. Don't use it in production.** Its security is simplified on purpose, such as a login secret stored in the code.

## Quick Start

You need Node.js 18.11 or later.

```bash
npm install
npm run load-db
npm start
```

The server runs at **http://localhost:3008**, with permission checks off.

## Commands

| Command | Description |
| --- | --- |
| `npm start` | Start with permission checks off |
| `npm run watch` | The same, and restart when the code changes |
| `node apiServer.mjs` | Start with permission checks on |
| `node apiServer.mjs --delay 2000` | Wait 2 seconds before each response, to imitate a slow network |
| `npm run load-db` | Create the database, or reset it to its original data |
| `npm run load-pg` | Copy the data to [PostgreSQL](DATABASE.md#postgresql) |
| `npm test` | Run the automated tests |

Add `--skipAuth` to turn permission checks off, alone or with `--delay`.

To try requests by hand, use [Bruno](https://usebruno.com) (requests included in [`bruno/`](bruno/README.md)), [Postman](https://www.postman.com/), [Hoppscotch](https://hoppscotch.io), [ApiDog](https://apidog.com), or curl.

## Logging In

Send a username and password to `POST /login`:

```json
{ "username": "me", "password": "pass" }
```

The response body is the user. The login token is in the response's `Authorization` header. Send that header with later requests:

```
Authorization: Bearer <token>
```

Every account's password starts as **pass**:

| Username | Role |
| --- | --- |
| `me` | Regular user |
| `server1`, `server2` | Restaurant staff |
| `admin`, `cmac` | Administrator |

## Middlewares and Routers

Express passes each request through a list of functions, in the order `app.mjs` adds them with `app.use()`. There are two kinds:

| | Middleware | Router |
| --- | --- | --- |
| **Job** | Does something to requests on their way through | Answers requests for certain URLs |
| **Runs for** | Every request, unless it's added to a single route | Only requests that match its method and URL |
| **Ends with** | `next()`, to pass the request on, or a response, to refuse it | A response, such as `res.json()` |
| **Example** | Log the request, read the login token | Get the orders, buy tickets |
| **Folder** | `middlewares/` | `routers/` |

```javascript
// A middleware
export const loggingMiddleware = (req, res, next) => {
  console.log(`Request: ${req.method} ${req.url}`);
  next(); // Without this, the request would hang
};

// A router
export const orderRouter = express.Router();
orderRouter.get('/orders', requireLogin, getOrdersRoute); // requireLogin is a middleware for this route only

// app.mjs uses both. Order matters: middlewares first, so they run before the routes.
app.use(loggingMiddleware);
app.use(orderRouter);
```

They work together. `authenticationMiddleware` reads the token and sets `req.user`, then each route uses `req.user` to decide what to allow.

**Which do I need?** To answer a new URL, add a route to a router. To do the same thing for many URLs, write a middleware.

## API Endpoints

This is who may use each endpoint when permission checks are on. "Staff" means restaurant staff and admins.

With permission checks off, `/orders` returns everyone's orders, but `/reservations` returns only your own if you're logged in. The labs need it this way.

### Accounts

| Method | Endpoint | Who | Description |
| --- | --- | --- | --- |
| POST | `/login` | Anyone | Log in |
| POST | `/register` | Anyone | Create an account |
| PATCH | `/account/:id` | That user | Update your own account |
| GET | `/users` | Admins | All users |
| GET | `/users/:id` | That user, admins | One user |
| POST | `/users` | Admins | Create a user |
| PATCH, PUT, DELETE | `/users/:id` | Admins | Change or delete a user |

### Food

| Method | Endpoint | Who | Description |
| --- | --- | --- | --- |
| GET | `/menuItems`, `/menuItems/:id` | Anyone | The menu, or one item |
| POST | `/menuItems` | Admins | Create a menu item |
| PATCH, PUT, DELETE | `/menuItems/:id` | Admins | Change or delete a menu item |
| GET | `/categories` | Anyone | Menu category names |
| POST | `/placeOrder` | Anyone | Place an order |
| GET | `/orders` | Logged-in users | Your orders. Staff see everyone's. |
| GET | `/orders/current` | Logged-in users | The same, without completed orders |
| GET | `/orders/:id` | That user, staff | One order |
| POST | `/orders` | Staff | Create an order record directly |
| PATCH, PUT, DELETE | `/orders/:id` | Staff | Change or delete an order |

### Movies

| Method | Endpoint | Who | Description |
| --- | --- | --- | --- |
| GET | `/films`, `/films/:id` | Anyone | All films, or one |
| GET | `/theaters`, `/theaters/:id` | Anyone | All theaters, or one |
| GET | `/showings`, `/showings/:id` | Anyone | All showings, or one |
| GET | `/showings/:film_id/:date` | Anyone | A film's showings on a date (`YYYY-MM-DD` or `MM-DD`) |
| GET | `/showings/:showing_id/reservations` | Anyone | A showing's reservations |
| POST | `/buyTickets` | Anyone | Buy tickets |
| GET | `/reservations` | Logged-in users | Your reservations. Admins see everyone's. |
| GET | `/reservations/:id` | That user, admins | One reservation |

Admins can also POST, PATCH, PUT, and DELETE films, theaters, showings, and reservations.

PATCH changes only the fields you send. PUT replaces the whole record.

### Example: POST /placeOrder

```json
{
  "area": "patio",
  "location": "Table 5",
  "tip": 5.00,
  "pan": "4532-1234-5678-9010",
  "expiryMonth": 12,
  "expiryYear": 2030,
  "cvv": "123",
  "items": [
    { "id": 1, "itemId": 4, "name": "Burger", "price": 12.99, "notes": "No onions", "firstName": "John" }
  ]
}
```

To pay with the user's saved card, send its masked number, such as `"**** **** **** 9010"`.

Response:

```json
{ "message": "Order placed", "id": 789 }
```

### Example: POST /buyTickets

```json
{
  "showing_id": 5,
  "seats": [7, 8],
  "first_name": "Jo",
  "last_name": "Smith",
  "email": "jo.smith@gmail.com",
  "phone": "555-555-1234",
  "pan": "6011-0087-7345-4323",
  "expiry_month": 1,
  "expiry_year": 2030,
  "cvv": "123"
}
```

The response has one reservation per seat:

```json
[
  { "id": 8639, "showing_id": 5, "seat_id": 7, "user_id": 3, "payment_key": "pk_8413510552" },
  { "id": 8640, "showing_id": 5, "seat_id": 8, "user_id": 3, "payment_key": "pk_8413510552" }
]
```

### Status Codes

| Code | Meaning |
| --- | --- |
| 200 | Success |
| 201 | Created |
| 400 | The request is invalid |
| 401 | Wrong username or password, or you don't have permission |
| 403 | You need to log in |
| 404 | Not found |
| 500 | Server error |

`/orders/:id` and `/reservations/:id` send 403 when the record isn't yours.

## Data and Static Files

[DATABASE.md](DATABASE.md) describes the data. To change the starting data, edit `initial_data/` or `reloadDatabase.mjs`, then run `npm run load-db`.

Files in `public/` are served as they are. For example, `public/images/logo.png` is at `http://localhost:3008/images/logo.png`.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| The database is missing or damaged | Run `npm run load-db`. This erases any changes to the data. |
| Port 3008 is in use | Stop the other program: `lsof -ti:3008 \| xargs kill` |
| Requests are refused | Check that the header is `Authorization: Bearer <token>`, or use `npm start` |
| Code changes have no effect | Restart the server, or use `npm run watch` |

## License

UNLICENSED. For educational use only.

By @RapPayne
