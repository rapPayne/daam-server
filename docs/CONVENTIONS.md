# Project Conventions

Patterns specific to this project. For JavaScript style, see [CODING-STANDARDS.md](CODING-STANDARDS.md).

## File names

| Kind | Pattern | Example |
| --- | --- | --- |
| Middleware | `[name]-middleware.mjs` | `delay-middleware.mjs` |
| Router | `[name].router.mjs` | `order.router.mjs` |
| Test | `[name].test.mjs` | `orders.test.mjs` |
| Seed data | `[collection].json` | `menuItems.json` |

## Routes

Refuse bad requests first and return early. The success response comes last.

```javascript
const getThingRoute = (req, res) => {
  const thing = readDatabase().things.find(t => t.id === +req.params.id); // URL values are text, so + makes a number
  if (!thing) {
    res.status(404).send("Thing not found");
    return;
  }
  if (!req.skipAuth && !req.user.adminUser && thing.userId !== req.user.id) {
    res.status(403).send("That's not yours");
    return;
  }
  res.send(thing);
};

// requireLogin refuses anyone who isn't logged in
thingRouter.get("/things/:id", requireLogin, getThingRoute);
```

- Every permission check also allows `req.skipAuth`.
- Status codes are listed in the [README](../README.md#status-codes).
- Hide passwords and card numbers in responses with the functions in `masking.mjs`.

## Data

Read and save only through `repository.mjs`:

```javascript
const db = readDatabase();
db.things.push(newThing);
saveDatabase(db);
```

**Never `await` between reading and saving**, or changes made by other requests in the meantime are lost. Do slow work, such as hashing a password, first.

A new record's id is the highest existing id plus one.

## Tests

Automated tests go in `tests/`. Mark a known bug's test `todo`. Requests for class demonstrations go in [`bruno/`](../bruno/README.md).

## Commit messages

Say what to do, in the present tense: "Fix the login error".
