# AI Coding Assistant Instructions

DAAM Server is a REST API for a restaurant and cinema app, used in training courses.

## Rules

1. **Keep it simple.** Students read this code. If you must choose between simple code and tight security, choose simple.
2. **Keep backwards compatibility.** Course labs depend on the API.
3. **Avoid security vulnerabilities** when the code stays easy to read.
4. **Only the server and admins set `adminUser` and `isServer`.** Users must never be able to promote themselves.
5. **Add dependencies only when necessary.**
6. **Never commit `database.json`.** Change the data in `initial_data/` or `reloadDatabase.mjs`.
7. **Mark unfinished work** with a `TODO` comment.
8. **Run `npm test`** after changing code.

## Where to look

| For | Read |
| --- | --- |
| Setup, commands, test accounts, and endpoints | [README.md](README.md) |
| How the parts fit together and where to add things | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| JavaScript style | [docs/CODING-STANDARDS.md](docs/CODING-STANDARDS.md) |
| Patterns for files, routes, data, and tests | [docs/CONVENTIONS.md](docs/CONVENTIONS.md) |
| Collections and fields | [DATABASE.md](DATABASE.md) |
