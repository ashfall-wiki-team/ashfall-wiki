# Runbook

Operational procedures for humans. Deploy, rollback, restore, secret rotation and account
ownership are added in tasks P0.5 and P6.6. Never write a secret value into this file.

## Incident log

Record every leaked or exposed secret here, even a local one, in the same change that handles it
(rule S3 in `docs/plan.md`). Newest first. Name the variable, never its value.

### 2026-12-23 — Local development database password shown in an AI session transcript

- **What leaked:** the password of the local Docker Postgres user (`POSTGRES_PASSWORD`, also part
  of the local `DATABASE_URL`) on one developer machine. It appeared in an AI coding session
  transcript. It was never committed, pushed or shared anywhere else. No preview, production or
  CI value was involved.
- **Cause:** unfiltered test output. While checking that the new pool-error integration test
  (P0.8c) fails without its handler, the test run printed the raw `pg` error object, including
  its connection parameters, and that output was shown in the session without a machine check
  first.
- **Action:** the developer rotated the password (`ALTER USER` inside the container, then updated
  `.env`) on the same day.
- **Prevention:** CLAUDE.md section 6 now requires writing the output of any command that can
  print environment values (failing tests, driver errors, stack traces) to a file and checking it
  by machine before showing any of it. The pool error handler from P0.8a and the Payload logger
  from P0.8c keep raw driver errors out of normal logs; P0.8d covers errors that Next.js prints
  itself.
