# Ashfall Wiki

Public wiki for the Roblox FPS game "Ashfall Desert" (ทะเลทรายแอชฟอลล์). Visitors read; staff edit
everything in Payload CMS at `/admin`. One Next.js 16 app with Payload CMS 3 inside it, backed by
PostgreSQL.

Status: Phase 0 (foundations). Content collections arrive in Phase 1 (see
[`docs/plan.md`](docs/plan.md)).

## Run locally

This takes about 15 minutes on a new machine, most of it downloads.

### Prerequisites

| Tool                                 | Version                                            | How to get it                                                                                                                             |
| ------------------------------------ | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| git                                  | any recent                                         | your system package manager                                                                                                               |
| [nvm](https://github.com/nvm-sh/nvm) | 0.40.x (tested with 0.40.1)                        | the nvm install script                                                                                                                    |
| Node.js                              | 26.15.1, pinned in `.nvmrc`                        | `nvm install` (step 2)                                                                                                                    |
| pnpm                                 | 11.29.1, pinned in `package.json` `packageManager` | `npm install -g pnpm@11.29.1` (step 3). Node 26 no longer bundles corepack; if your Node still has corepack, `corepack enable` works too. |
| Docker Engine with Compose v2        | tested with Engine 29 and Compose 5                | Docker Engine or Docker Desktop. The database image is `postgres:17-alpine`.                                                              |
| gitleaks                             | 8.30.1 (the hook needs 8.19 or newer)              | see [Install gitleaks](#install-gitleaks) (step 4)                                                                                        |
| openssl                              | any                                                | your system package manager; used to generate secrets                                                                                     |

### Steps

1. **Clone the repository.**

   ```bash
   git clone https://github.com/ashfall-wiki-team/ashfall-wiki.git
   cd ashfall-wiki
   ```

2. **Install and select Node** (reads `.nvmrc`):

   ```bash
   nvm install
   nvm use
   node --version   # v26.15.1
   ```

   `nvm use` only affects the current terminal. Run it again in every new terminal in this folder,
   or make this version your default once with `nvm alias default 26.15.1`.

3. **Install pnpm** in the same terminal, after `nvm use`. npm installs global tools per Node
   version, so pnpm installed under another Node version is not available here.

   ```bash
   npm install -g pnpm@11.29.1
   pnpm --version   # 11.29.1
   ```

4. **Install gitleaks** by following [Install gitleaks](#install-gitleaks). The pre-commit hook
   refuses to commit without it.

5. **Create your local environment file.** It is git-ignored; never commit it.

   ```bash
   cp .env.example .env
   openssl rand -hex 24   # copy the output into POSTGRES_PASSWORD
   openssl rand -hex 32   # copy the output into PAYLOAD_SECRET
   ```

   Then edit `.env`:

   - `POSTGRES_PASSWORD=`: the first value above.
   - `PAYLOAD_SECRET=`: the second value above.
   - `POSTGRES_PORT=`: leave it empty to use port 5432. If 5432 is already in use on your machine,
     set another port, for example `5433`.
   - `DATABASE_URL=`: `postgres://ashfall:<POSTGRES_PASSWORD>@127.0.0.1:<port>/ashfall`, with your
     password and port (5432 if `POSTGRES_PORT` is empty).

   Every variable is explained in [`docs/environment.md`](docs/environment.md).

6. **Start the local database** (PostgreSQL 17, reachable only from your machine):

   ```bash
   docker compose up -d
   docker compose ps   # repeat until STATUS shows "(healthy)"
   ```

7. **Install dependencies.** This also installs the git hooks.

   ```bash
   pnpm install
   ```

8. **Start the app:**

   ```bash
   pnpm dev
   ```

9. **Open the admin** at <http://localhost:3000/admin>. On an empty database it redirects to
   **Create first user**: create your local admin account there. The public site is at
   <http://localhost:3000>. To confirm that the app reaches the database, open
   <http://localhost:3000/api/health>: it must show `{"status":"ok","db":"ok"}`.

10. **Optional check** in a second terminal, in the project folder:

    ```bash
    nvm use
    pnpm typecheck && pnpm lint && pnpm test
    ```

In local development Payload creates the database tables automatically. Migrations for shared
environments come in task P1.10.

### Other commands

```bash
pnpm typecheck             # tsc --noEmit
pnpm lint                  # ESLint, including the layer rules (docs/architecture.md)
pnpm format                # format every file with Prettier
pnpm format:check          # check formatting without writing
pnpm test                  # unit + integration tests (Vitest)
pnpm test:unit             # unit tests only (tests/unit)
pnpm test:integration      # integration tests only (tests/integration)
pnpm test:server           # server output leak test (run pnpm build first)
pnpm build                 # production build (needs a valid .env; no database until P5.3, see below)
pnpm generate:types        # regenerate src/payload-types.ts after a schema change
docker compose stop        # stop the database (data is kept in the "pgdata" volume)
docker compose down -v     # delete this project's local database and its data
```

`pnpm build` does not connect to the database today, because no page reads content at build time.
Expect that to change with P5.3, which plans static generation for the public pages.

### Integration tests

Integration tests (`tests/integration/`) need the local database running (`docker compose up -d`).
They never use your development database:

- They use a separate database, `ashfall_test`, on the same Postgres server. The test setup builds
  its connection string from `DATABASE_URL` by replacing only the database name, for the test
  process only; `.env` is not changed.
- The first run creates `ashfall_test` if it does not exist, and Payload pushes the schema into
  it. The setup never drops or truncates anything, and it refuses to run if the database name is
  not `ashfall_test`.
- If the database server is not reachable, the integration suite is skipped with the message
  "local Postgres is not reachable; start it with `docker compose up -d`". Unit tests still run.

### Troubleshooting

- **`failed to connect to the docker API … docker.sock`**: your active Docker context points to
  an engine that is not running, often Docker Desktop. Start Docker Desktop, or switch to the
  system engine with `docker context use default`. `docker context ls` shows which context is
  active.
- **`Bind for 0.0.0.0:5432 failed: port is already allocated`**: another Postgres already uses
  port 5432. Set `POSTGRES_PORT=5433` (or any free port) in `.env`, use the same port in
  `DATABASE_URL`, and run `docker compose up -d` again.
- **`Invalid environment variables: - PAYLOAD_SECRET: is required`** (or another variable): the
  app refuses to start until `.env` is complete and valid. Fix the variables named in the message;
  see [`docs/environment.md`](docs/environment.md).
- **`TS2307: Cannot find module '…/route.js'` in `.next/types/validator.ts`** after deleting or
  moving a route: the type-check sees stale build output. Delete it with `rm -rf .next` and run
  the command again.
- **Git hooks fail in a GUI client or editor** (for example `pnpm: command not found` or `node:
not found`): the hooks run in a plain shell that does not load nvm. Make `node` and `pnpm`
  available to that app, for example through Husky's `~/.config/husky/init.sh` (see the
  [Husky docs](https://typicode.github.io/husky/)), or commit from a terminal.
- **`pnpm: command not found`, or a different pnpm or Node version, in a new terminal**: that
  terminal uses another Node version. Run `nvm use` in the project folder (or set
  `nvm alias default 26.15.1`). If pnpm is still missing, install it for this Node version:
  `npm install -g pnpm@11.29.1`.
- **Git hooks do not run at all:** run `pnpm run prepare` once. It points git to `.husky/`.
- **pnpm says "Ignored build scripts":** the packages allowed to run install scripts are listed
  under `allowBuilds` in `pnpm-workspace.yaml`. Do not approve other packages without review.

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
cd -
gitleaks version   # 8.30.1
```

If `gitleaks` is not found afterwards, add `~/.local/bin` to your `PATH`. For other CPUs, use the
matching archive (for example `linux_arm64`) from the same release. Alternatives:
`brew install gitleaks` (Homebrew on Linux) or
`go install github.com/zricethezav/gitleaks/v8@v8.30.1`. Do not use the Ubuntu/Debian `apt`
package: it is too old for the hook.

## Git hooks

`pnpm install` sets up the hooks through [Husky](https://typicode.github.io/husky/).

| Hook         | What it does                                                                                                                                                                                                                                                                                                                             |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pre-commit` | 1. `lint-staged`: ESLint (no warnings allowed) and Prettier on the staged files only; Prettier fixes are re-staged. 2. `gitleaks git --pre-commit --staged --redact`: blocks the commit if a staged change contains something that looks like a secret. The commit stops with a clear message if gitleaks is missing or older than 8.19. |
| `commit-msg` | `commitlint`: the message must be `type(scope): summary`, for example `feat(P1.4): add weapons collection`. The scope is a task ID from `docs/plan.md` (`P0.3`, `P1.4e`, …) or `deps` / `plan`.                                                                                                                                          |

If gitleaks blocks a commit, remove the secret from the change. If it was ever committed or
shared, rotate it and record it in the runbook (`docs/runbook.md`, task P0.5). Never bypass the
hooks with `--no-verify`. CI repeats the lint, format and secret checks, but it does not run
commitlint. Pull requests are squash-merged, and GitHub fills in the commit message from the pull
request title (or from the commit itself when there is only one), so **pull request titles must
follow the commit convention too**.

## How we work

- Every change belongs to one task ID from [`docs/plan.md`](docs/plan.md). Use one branch and one
  pull request per task, and commit as `type(P?.?): summary`.
- Open tasks and bugs with the [task](.github/ISSUE_TEMPLATE/task.md) and
  [bug](.github/ISSUE_TEMPLATE/bug.md) templates. Fill in the
  [pull request template](.github/pull_request_template.md) completely.
- AI-assisted work follows plan section 5: plan first, the smallest change, then read and be able
  to explain every line before merging.

## Project docs

| Document                                       | What it covers                                                                                       |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| [`CLAUDE.md`](CLAUDE.md)                       | Rules for AI assistants and contributors: layers, security rules, data rules, how to work on a task  |
| [`docs/plan.md`](docs/plan.md)                 | The development plan: phases, tasks with IDs, gates, rules, risks, open decisions                    |
| [`docs/architecture.md`](docs/architecture.md) | How the repository is built today: system context, layers and import rules, folder map, environments |
| [`docs/environment.md`](docs/environment.md)   | Every environment variable, where it lives, and who may change it                                    |
| [`docs/adr/`](docs/adr/)                       | Architecture decision records, starting with [ADR-0001: technology stack](docs/adr/0001-stack.md)    |

## License

The source code in this repository is released under the [MIT License](LICENSE).

The license covers the source code only. The game's name, content, images and data belong to the
game's creators and are not covered by it.
