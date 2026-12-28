# Database

The server uses `database.json`. You can also copy that data to [PostgreSQL](#postgresql).

## Collections

Every record has a numeric `id`, except in `categories`. Dates are ISO text, such as `"2026-07-27T16:15:00.000Z"`.

### users

| Field | Type | Notes |
| --- | --- | --- |
| username | string | Unique |
| password | string | Hashed with bcrypt |
| first, last | string | |
| email, phone | string | Unique |
| imageUrl | string | |
| creditCard | object | `{ pan, expiryMonth, expiryYear }`. `pan` is the card number. |
| adminUser | boolean | Can manage everything |
| isServer | boolean | Restaurant staff. Can manage orders. |

### menuItems

| Field | Type | Notes |
| --- | --- | --- |
| name, description | string | |
| category | string | |
| price | number | Dollars |
| imageUrl | string | |
| available | boolean | `false` = not on the menu |

### categories

A list of menu category names, such as `"burgers"`.

### orders

| Field | Type | Notes |
| --- | --- | --- |
| userId | number | The user who ordered. Missing if they weren't logged in. |
| orderTime, pickupTime | date | |
| area | string | Section of the restaurant |
| location | string | Table or delivery service |
| tax, tip | number | Dollars |
| creditCard | object | Same as in `users` |
| status | string | See below |
| items | array | `{ id, itemId, name, price, notes, firstName }`. `itemId` is the menu item, and `firstName` is who it's for. |

| Status | Meaning |
| --- | --- |
| new | Guest has placed the order |
| cooking | Kitchen is preparing it |
| readyForGuest | Ready for a server to deliver |
| pickedUp | Server is taking it to the guest |
| delivered | Guest has it |
| problem | Something is wrong |
| completed | Paid and closed |

### films

| Field | Type | Notes |
| --- | --- | --- |
| title, tagline, overview | string | |
| homepage, poster_path | string | |
| release_date | date | |
| runtime | number | Minutes |
| popularity, vote_average, vote_count | number | |
| imdb_id | string | |

### theaters

| Field | Type | Notes |
| --- | --- | --- |
| name | string | |
| tables | array | `{ id, table_number, row, column, seats }` |

Each of a table's `seats` is `{ id, seat_number, price }`.

### showings

| Field | Type | Notes |
| --- | --- | --- |
| film_id | number | |
| theater_id | number | |
| showing_time | date | |

### reservations

| Field | Type | Notes |
| --- | --- | --- |
| showing_id | number | |
| seat_id | number | A seat in the showing's theater |
| user_id | number | Missing if the buyer wasn't logged in |
| payment_key | string | Shared by seats bought together |

## PostgreSQL

With PostgreSQL running (`brew services start postgresql@17`), run `npm run load-pg`. It copies `database.json` to a database named `daam`, and asks before replacing an existing one.

To change the connection, set `PGHOST` (default `localhost`), `PGPORT` (`5432`), `PGUSER` (your username on Mac and Linux, or `postgres` on Windows), or `PGPASSWORD` (empty).

PostgreSQL's first user is named after you if you installed it with Homebrew or Postgres.app. Linux packages and the EDB installer name it `postgres`, so you may need `PGUSER=postgres npm run load-pg`.

Column names are in `snake_case`, and nested data gets its own tables or columns:

| JSON | PostgreSQL |
| --- | --- |
| `creditCard` in users and orders | `cc_pan`, `cc_expiry_month`, and `cc_expiry_year` columns |
| `items` in orders | `order_items` table |
| `tables` in theaters | `theater_tables` table |
| `seats` in those tables | `theater_seats` table |
| `category` in menuItems | `category_id` column, pointing to the `categories` table |

The full table definitions are in [loadPostgres.mjs](loadPostgres.mjs).
