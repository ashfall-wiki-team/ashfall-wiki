# Ashfall Wiki

Public wiki for the Roblox FPS game "Ashfall Desert" (ทะเลทรายแอชฟอลล์), built with Next.js 16 and Payload CMS 3.

- Project plan: [`docs/plan.md`](docs/plan.md)
- Rules for AI assistants and contributors: [`CLAUDE.md`](CLAUDE.md)

## Run locally

### Prerequisites

- [nvm](https://github.com/nvm-sh/nvm) (or another Node version manager)
- Docker with Docker Compose v2
- `openssl` (to generate secrets)

### Steps

```bash
# 1. Node: the version is pinned in .nvmrc
nvm install
nvm use

# 2. pnpm: the version is pinned in package.json "packageManager".
#    Node 26 no longer bundles corepack, so install pnpm with npm.
npm install -g pnpm@11.29.1

# 3. Local environment file (git-ignored, never commit it)
cp .env.example .env
#    Fill in .env:
#    - POSTGRES_PASSWORD: any local password, e.g. the output of `openssl rand -hex 24`
#    - PAYLOAD_SECRET:    the output of `openssl rand -hex 32`
#    - DATABASE_URL:      postgres://ashfall:<POSTGRES_PASSWORD>@127.0.0.1:5432/ashfall
#    - POSTGRES_PORT:     leave empty for 5432; if 5432 is already in use on your machine,
#                         set e.g. 5433 and use the same port in DATABASE_URL

# 4. Start the local Postgres 17 (bound to 127.0.0.1 only)
docker compose up -d
docker compose ps          # wait until the status shows "healthy"

# 5. Install dependencies and start the app
pnpm install
pnpm dev
```

Then open:

- <http://localhost:3000>: the public site
- <http://localhost:3000/admin>: the Payload admin. On an empty database it shows the
  "Create first user" screen.

In development Payload creates the database tables automatically. Migrations for shared
environments come later (task P1.10).

### Other commands

```bash
pnpm typecheck             # tsc --noEmit
pnpm build                 # production build (needs the local Postgres running)
docker compose stop        # stop the database (data is kept in the "pgdata" volume)
docker compose down -v     # delete the local database and its data
```

### Troubleshooting

- **`failed to connect to the docker API … docker.sock`**: your active Docker context points
  to an engine that is not running. Start Docker Desktop, or switch to the system engine with
  `docker context use default`.
- **`Bind for 0.0.0.0:5432 failed: port is already allocated`**: another Postgres uses port 5432.
  Set `POSTGRES_PORT=5433` in `.env`, use port 5433 in `DATABASE_URL`, and run
  `docker compose up -d` again.
- **pnpm says "Ignored build scripts"**: the allowed build scripts are listed under
  `allowBuilds` in `pnpm-workspace.yaml`. Do not approve other packages without review.
