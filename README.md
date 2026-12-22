# Ashfall Wiki

Public wiki for the Roblox FPS game "Ashfall Desert" (ทะเลทรายแอชฟอลล์), built with Next.js 16 and Payload CMS 3.

- Project plan: [`docs/plan.md`](docs/plan.md)
- Rules for AI assistants and contributors: [`CLAUDE.md`](CLAUDE.md)

## Run locally

### Prerequisites

- [nvm](https://github.com/nvm-sh/nvm) (or another Node version manager)
- Docker with Docker Compose v2
- `openssl` (to generate secrets)

Install gitleaks before your first commit (see [Install gitleaks](#install-gitleaks)); the
pre-commit hook refuses to commit without it.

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
pnpm lint                  # ESLint, including the layer boundaries from CLAUDE.md section 4
pnpm format                # format every file with Prettier
pnpm format:check          # check formatting without writing
pnpm test                  # unit + integration tests (Vitest)
pnpm test:unit             # unit tests only (tests/unit)
pnpm test:integration      # integration tests only (tests/integration)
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

## Install gitleaks

[gitleaks](https://github.com/gitleaks/gitleaks) scans staged changes for secrets before every
commit. It is a standalone binary, not an npm package, so each developer installs it once.
Version 8.19 or newer is required; the team uses 8.30.1.

Linux x64, installed for your user only (no sudo):

```bash
GITLEAKS_VERSION=8.30.1
cd "$(mktemp -d)"
curl -sSLO "https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz"
curl -sSLO "https://github.com/gitleaks/gitleaks/releases/download/v${GITLEAKS_VERSION}/gitleaks_${GITLEAKS_VERSION}_checksums.txt"
sha256sum --check --ignore-missing "gitleaks_${GITLEAKS_VERSION}_checksums.txt"   # must print: OK
tar -xzf "gitleaks_${GITLEAKS_VERSION}_linux_x64.tar.gz" gitleaks
mkdir -p ~/.local/bin && install -m 0755 gitleaks ~/.local/bin/gitleaks
gitleaks version   # 8.30.1
```

If `gitleaks` is not found afterwards, add `~/.local/bin` to your `PATH`. For other CPUs, use the
matching `linux_arm64` (or other) archive from the same release. Alternatives:
`brew install gitleaks` (Homebrew on Linux) or
`go install github.com/zricethezav/gitleaks/v8@v8.30.1`. Do not use the Ubuntu/Debian `apt`
package: it is too old for the hook.

## Git hooks

`pnpm install` sets up the hooks through [Husky](https://typicode.github.io/husky/). If the
hooks do not run, run `pnpm run prepare` once.

| Hook         | What it does                                                                                                                                                                                                                                                                                                                             |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pre-commit` | 1. `lint-staged`: ESLint (no warnings allowed) and Prettier on the staged files only; Prettier fixes are re-staged. 2. `gitleaks git --pre-commit --staged --redact`: blocks the commit if a staged change contains something that looks like a secret. The commit stops with a clear message if gitleaks is missing or older than 8.19. |
| `commit-msg` | `commitlint`: the message must be `type(scope): summary`, for example `feat(P1.4): add weapons collection`. The scope is a task ID from `docs/plan.md` (`P0.3`, `P1.4e`, …) or `deps` / `plan`.                                                                                                                                          |

If gitleaks blocks a commit, remove the secret from the change. If it was ever committed or
shared, rotate it and follow `docs/runbook.md`. Never bypass the hooks with `--no-verify`; CI
runs the same checks.

The hooks run in a plain shell. If you commit from an editor or GUI that does not load `nvm`,
make sure `node` and `pnpm` are on its `PATH` (see the Husky docs on
`~/.config/husky/init.sh`).
