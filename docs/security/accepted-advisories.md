# Accepted advisories

Dependency advisories the team has reviewed and decided not to fix yet. Every entry needs a reason
and a date to look at it again. Advisories that are fixed through an override are listed in
`pnpm-workspace.yaml` instead.

| Advisory | Package | Severity | Comes in through | Accepted | Revisit |
|---|---|---|---|---|---|
| [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99) | esbuild 0.18.20 (fixed in 0.25.0) | Moderate | `@payloadcms/db-postgres` → `drizzle-kit` → `@esbuild-kit/esm-loader` → `@esbuild-kit/core-utils` | 2026-12-23 | When Payload upgrades drizzle-kit, or by 2027-03-31 |

## GHSA-67mh-4wv8-2f99 (esbuild)

- **The flaw:** any website can send requests to esbuild's development server and read the responses.
- **Why it is not reachable:** it only applies while esbuild's own development server (its `serve`
  mode) is running. `@esbuild-kit/core-utils` contains no call to it, and this project does not
  start it: the site runs on the Next.js server.
- **Why it is not overridden:** `@esbuild-kit/core-utils` requires `~0.18.20`, so moving it to 0.25 or
  newer would cross several breaking releases for no security gain.
- **Tree:** the package is in the production dependency tree, so it is accepted as unused, not as
  dev-only. It is moderate, so `pnpm audit --prod --audit-level high` does not fail on it.
