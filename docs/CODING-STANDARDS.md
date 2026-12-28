# Coding Standards

How we write JavaScript. For project patterns such as routes and data access, see [CONVENTIONS.md](CONVENTIONS.md).

- **Modules:** Use `import` and `export`, in `.mjs` files.
- **Names:** Use `camelCase`, and `UPPER_SNAKE_CASE` for fixed settings such as `SALT_ROUNDS`. Start function names with a verb.
- **Variables:** Use `const`, or `let` if the value changes.
- **Indentation:** Use 2 spaces.
- **Quotes and semicolons:** Match the file you're in.
- **Braces:** Use them for every block, except a one-line `if`.
- **Asynchronous code:** Use `async` and `await`. Catch errors in async routes, because Express 4 doesn't, and an uncaught one stops the server.
- **Comments:** Explain why, briefly. Use JSDoc when a function's purpose or parameters aren't obvious.
- **Logging:** Use `console.log` for information, `console.warn` for warnings, and `console.error` for errors.
