# Testing and Review

- Determine the relevant existing test commands from `package.json`, project docs, build files or CI before running commands.
- Run focused tests first, then broader checks appropriate to the change.
- For UI changes, check responsive behavior, accessibility, loading, empty, error and success states.
- For API changes, test authentication, authorization, validation, error responses and boundary conditions.
- For database changes, review migration safety, indexes, constraints, rollback and data integrity.
- Review diffs for unrelated changes, secrets, generated artifacts and accidental lockfile churn.
- Security-sensitive code requires a separate security review perspective.
- Record checks as passed, failed, blocked or not run. Include exact commands and concise results.
