# Ashfall Wiki — Development Plan

| | |
|---|---|
| Project | Ashfall Desert (ทะเลทรายแอชฟอลล์) wiki for a Roblox FPS game |
| Document | Engineering development plan |
| Plan version | 1.10 (2026-12-23) |
| Status | Draft for team review |
| Design source | Figma file: link in the team's private notes; page "Wiki · Acrylic" (light) and "Wiki · Acrylic (Dark)" |
| Stack decision | See the team's stack proposal (internal) and ADR-0001 (to be written in task P0.9) |

---

## 0. How to use this plan

- Every unit of work has an **ID** such as `P1.4`: `P1` is the phase and `.4` is the task. Use the ID in the branch name, the commit, the PR title and the bug report (`feat(P1.4): weapons collection`). When something breaks, the ID tells you which task introduced it.
- Every phase ends with a **gate**: a short checklist that must be true before the next phase starts. A failed gate stops the line; you do not "fix it later".
- Every task states **Done when**: checks that anyone can verify (a test passes, a command prints X, a page shows Y). "Looks fine" is never a done condition.
- Every task has a **size** and a **risk tier**:
  - Size: **S** = up to half a day, **M** = 1–2 days. There are no L tasks: if a task feels larger than M, split it (`P3.5a`, `P3.5b`) before starting.
  - Risk tier: 🟢 green, 🟡 yellow, 🔴 red. Section 5.5 says how much AI autonomy and human review each tier gets.
- Track tasks as GitHub Issues, one issue per task ID, on a GitHub Project board with the columns `Backlog → Ready → In progress → In review → Done`.
- To change the plan, follow Section 11. Do not edit tasks silently.

---

## 1. Project context

### 1.1 What we are building

A public wiki for the game. The content covers:

- **Weapons**, with damage, hit-zone multipliers, magazine, reload, recoil and shots-to-kill per class.
- **Classes**: Assault, Medic, Assassin, Sniper, Tank.
- **Map**: DESERT OUTPOST, with capture points A/B/C. Teams are Blue vs Red, 10 per side.
- **Modes**: the main mode, zombie survival (abandoned town) and the shooting range.
- **Economy**: money and XP from matches and daily missions, used to buy weapons and classes.
- **Achievements**: one page listing every achievement, grouped by category, with its unlock condition and reward. The data is still pending from the game team.
- **Articles and guides**, plus a credits page.

Only **staff** can edit. Visitors can only read.

### 1.2 Scope

**In scope**

- Public site: home, hub/list pages (including the achievements page), entity pages (weapon, class, map, mode), articles, credits, search and 404. That is 36 page designs built from 5 templates.
- CMS for staff: create, read, update and delete (CRUD) every piece of content, including data inside pages (stats, tables, infobox values), images and articles. Also drafts, review, publishing, version history with diff, restore, trash and recent changes.
- Light and dark mode, responsive down to 320 px.

**Out of scope**

- Changing design, layout or templates through the CMS. These live in code and change only through a reviewed pull request.
- Public accounts, comments, public editing, payments and in-game API integration.

### 1.3 Constraints and assumptions

- Small student team with mixed experience. Heavy use of AI coding assistants is expected, so this plan is written to keep AI output safe and understandable.
- Content will grow. New weapons, modes and page types will be added after launch.
- Budget: free tiers during development. Production hosting cost depends on open decision D1 (Section 13).
- Thai is the main language. Content is in Thai; code, commits and technical docs are in English.

---

## 2. Why this plan exists: four failure modes and their countermeasures

AI-assisted ("vibe") coding fails in four predictable ways. Every rule and task in this plan traces back to one of them.

| # | Failure mode | What it looks like | Countermeasures in this plan | Where it is enforced |
|---|---|---|---|---|
| F1 | **Security holes and leaked keys** | A secret committed to the repo. An admin route "protected" only by hiding a button. Drafts readable through the API. An editor who can make themselves admin. | Secrets only in env vars, validated at startup (S1–S3). Deny-by-default access control on the server (S4–S6). An access-matrix test suite (T3). A pre-launch security review (Section 9). | Pre-commit hook, CI secret scan, integration tests, Gate 1, Gate 5 |
| F2 | **Fixing one thing breaks another; the root cause can't be found** | "The button doesn't work" → the AI edits the frontend, then the backend, then the frontend again. The code compiles, but the feature is broken. | Strict layers with a one-way dependency rule (C1). Every bug is localised to a layer first (Section 8). A failing test before every fix (T5). Small PRs with diff review (G2–G4). Structured logs and error tracking (O1–O3). | Boundary lint, CI, PR template, bug template |
| F3 | **The structure can't scale or be maintained** | Logic copied into components. One 900-line file. Adding a new content type means touching 20 files. The AI wastes tokens searching the repo. | One module per content type (C2). Pure domain functions (C3). Generated types (C4). Size limits (C5). Written recipes for extending the system (Section 10). ADRs for decisions (Section 11). | Lint, CI type check, review checklist |
| F4 | **Briefs that are too short (zero-shot), so the result doesn't match** | "Make a weapons page." The AI picks its own database, invents fields and skips access control. | `CLAUDE.md` holds the project context (Appendix B). A mandatory task-prompt template with stack, files, inputs/outputs, security requirements and acceptance criteria (Section 5.2). Plan-first, then code. | Prompt template, PR template ("prompt used" field) |

**Golden rule:** nobody merges code they cannot explain. If you cannot say in your own words what a diff does and why, ask the AI to explain it, read the relevant docs, or reject it.

---

## 3. Architecture

### 3.1 Technology stack

| Concern | Choice | Notes |
|---|---|---|
| Language | TypeScript, `strict: true` | No `any`. Payload generates the content types. |
| Web framework | Next.js 16 (App Router), React 19 | Server Components by default. Client components only where interactive. |
| CMS | Payload CMS 3.x (≥ 3.73 for Next.js 16) | Runs inside the same Next.js app. Provides auth, access control, drafts/versions, trash, hooks and the admin UI. |
| Database | PostgreSQL on Neon | Neon branches for preview environments. Schema changes only through Payload migrations. |
| Media storage | Cloudflare R2 through `@payloadcms/storage-s3` | S3-compatible, no egress fees. Bucket token scoped to one bucket. |
| Rich text | Payload Lexical editor | Rendered by the official serializer, never as raw HTML. |
| Styling | Tailwind CSS v4 (CSS-first) + CSS variables generated from the Figma tokens | Tokens are mapped with `@theme` in CSS; there is no `tailwind.config` file. Light/dark through variables. No raw hex values in components. |
| Font | Anuphan through `next/font` | Self-hosted, no layout shift. |
| Search | v1: Postgres substring search behind a `SearchProvider` interface. v2: Meilisearch if needed. | Substring search works for Thai without word segmentation. |
| Hosting | Vercel (Hobby for development; Pro if the project is commercial, decision D1) | Preview deployment per PR. |
| Testing | Vitest (unit + integration), Playwright (end-to-end) | Integration tests run against a real Postgres. |
| Quality gates | ESLint (with import-boundary rules), Prettier, Husky + lint-staged, commitlint, gitleaks | Run locally and in CI. |
| CI | GitHub Actions | Required checks on `main`. |
| Monitoring | Sentry (errors), structured logs (pino), uptime monitor | No secrets or personal data in logs. |
| Package manager | pnpm with a committed lockfile | Node: the newest Active LTS that both Next.js and Payload list in `engines` (26 if supported, otherwise 24). Pin it in `.nvmrc` and `engines`. |
| Local database | PostgreSQL 17 in Docker (`docker-compose.yml`, bound to 127.0.0.1) | Used for local development and integration tests. CI uses a Postgres service container. Developers never connect to Neon directly. |

Version policy: pin exact versions in `package.json`. Upgrade on purpose through a dedicated PR (`chore(deps): …`) that has passing CI and a changelog read. Dependabot opens upgrade PRs weekly; security updates are handled within 48 hours.

### 3.2 System context

```mermaid
flowchart LR
  V[Visitor browser] -->|HTTPS| E[Vercel edge / CDN]
  S[Staff browser] -->|HTTPS + session cookie| E
  E --> N[Next.js app<br/>public pages + /admin + /api]
  N -->|Payload Local API| P[(PostgreSQL / Neon)]
  N -->|S3 API, scoped token| R[(Cloudflare R2<br/>media)]
  V -->|images| R
  N --> X[Sentry]
  GH[GitHub repo] -->|CI + deploy| E
```

### 3.3 Layers and the dependency rule

The code is split into layers. **Imports only point downward.** A lower layer never imports a higher one. A lint rule (`eslint-plugin-boundaries` or dependency-cruiser) fails CI when this rule is broken.

```
┌───────────────────────────────────────────────────────────┐
│ L5  app/            routes, pages, layouts (thin)         │
├───────────────────────────────────────────────────────────┤
│ L4  components/     UI only, typed props, no data fetching│
├───────────────────────────────────────────────────────────┤
│ L3  lib/queries/    the ONLY place the frontend reads data│
│     lib/search/     SearchProvider interface + impl       │
├───────────────────────────────────────────────────────────┤
│ L2  collections/    Payload schemas, access, hooks        │
│     access/         shared access helpers                 │
├───────────────────────────────────────────────────────────┤
│ L1  domain/         pure game logic (damage, shots-to-kill│
│                     validation). No Next, no Payload.     │
└───────────────────────────────────────────────────────────┘
  L0  shared/         env.ts, logger.ts, messages.th.ts
                      Any layer (and payload.config.ts) may import it.
                      It imports nothing else from src/ and holds no
                      business logic.
```

`payload.config.ts` sits at the root of `src/` and may import L2 (collections, globals) and `shared/`. `scripts/` may import `domain/`, `shared/` and the Payload config.

The exact import rules, which are stricter than 'any lower layer', are enforced in `eslint.config.mjs` and documented in `docs/architecture.md`; those two are the source of truth.

Why this matters for debugging (F2): a wrong number points to L1, missing data to L3 or L2, a broken layout to L4. Each layer has its own tests, so a failure points to a layer before anyone opens a file.

### 3.4 Folder structure

```
.
├── CLAUDE.md                     # AI context: rules, map, commands (Appendix B)
├── README.md                     # how to run, in under 15 minutes
├── docs/
│   ├── architecture.md           # this section, kept current
│   ├── adr/                      # architecture decision records (0001-stack.md …)
│   ├── editor-guide.th.md        # CMS guide for staff, in Thai
│   ├── runbook.md                # deploy, rollback, restore, rotate secrets
│   └── design/                   # PNG exports of Figma frames, used as visual reference
├── scripts/
│   ├── import-wiki.ts            # source markdown → CMS (idempotent, --dry-run)
│   └── report-pending.ts         # counts fields still waiting for data
├── src/
│   ├── app/
│   │   ├── (frontend)/           # public routes
│   │   └── (payload)/            # admin + API (generated by Payload)
│   ├── components/
│   │   ├── ui/                   # primitives: Button, Chip, InfoBox, InfoRow, Table …
│   │   └── templates/            # EntityTemplate, HubTemplate, ArticleTemplate …
│   ├── lib/
│   │   ├── queries/              # weapons.ts, classes.ts … (published-only reads)
│   │   └── search/
│   ├── shared/                   # L0: importable by every layer
│   │   ├── env.ts                # zod-validated environment
│   │   ├── logger.ts
│   │   └── messages.th.ts        # UI labels (not content)
│   ├── collections/
│   │   ├── users/
│   │   ├── media/
│   │   ├── weapons/              # index.ts, fields.ts, access.ts, hooks.ts
│   │   ├── classes/
│   │   ├── maps/
│   │   ├── modes/
│   │   ├── achievements/
│   │   ├── articles/
│   │   └── credits/
│   ├── globals/                  # damageRules, site
│   ├── access/                   # roles.ts (isAdmin, isReviewerOrAdmin, publishedOrStaff)
│   ├── domain/                   # damage.ts, validation.ts, pending.ts
│   ├── migrations/               # generated by Payload, committed
│   ├── payload.config.ts
│   └── payload-types.ts          # generated, committed, checked in CI
├── tests/
│   ├── unit/                     # mirrors src/domain
│   ├── integration/              # access matrix, workflow, hooks, import
│   └── e2e/                      # Playwright
└── .github/
    ├── workflows/ci.yml
    ├── pull_request_template.md
    └── ISSUE_TEMPLATE/ (task.md, bug.md)
```

### 3.5 Data model

| Collection / global | Purpose | Key fields | Versions/drafts | Trash |
|---|---|---|---|---|
| `users` | Staff accounts (auth) | email, displayName, `role` (editor / reviewer / admin) | — | — |
| `media` | Images | file, `alt` (required), credit | — | ✓ |
| `weapons` | Weapon pages | name, slug (unique), category, damage (body), fire interval, magazine, reload, recoil (0–6 scale), price, unlock, images, description (rich text) | ✓ | ✓ |
| `classes` | Class pages | name, slug, HP, role summary, abilities, price, allowed weapons (relationship) | ✓ | ✓ |
| `maps` | Map pages | name, slug, capture points (array A/B/C), spawn info, images | ✓ | ✓ |
| `modes` | Mode pages | name, slug, rules, team size, map (relationship), rewards | ✓ | ✓ |
| `achievements` | Rows on the achievements page (no page of their own) | name, slug, category, unlock condition, reward (money / XP / other, each nullable), icon (media), sort order. Final fields are confirmed when the data arrives (D6). | ✓ | ✓ |
| `articles` | Guides and news | title, slug, category, body (Lexical with allowed blocks), related entities | ✓ | ✓ |
| `credits` | Credits page entries | person/team, role, link | ✓ | ✓ |
| global `damageRules` | Game-wide numbers | hit-zone multipliers (head, body, limb) | ✓ | — |
| global `site` | Navigation, footer, announcements | menu items, footer text | ✓ | — |

Data rules:

- **Missing data is `null`**, never a magic string, `0` or `"-"`. The public site hides a `null` field. `pnpm report:pending` lists every `null` that still needs data. The importer converts the source file's `รอข้อมูล` marker to `null`.
- **Derived values are never stored.** Shots-to-kill and head/limb damage are computed in `src/domain` from stored base values, so they can never drift from them.
- **Damage keeps its decimals.** Zone damage = base × multiplier with no rounding (for example 24 × 2.7 = 64.8). Shots-to-kill = `ceil(hp / damage)` computed on the exact value, with a small epsilon (`1e-9`) so float noise such as 64.80000000001 cannot add a shot. Pages display damage with at most one decimal.
- **The recoil scale is 0–6 for every weapon.** This fixes the inconsistent scales in the source file. Validation rejects values outside the range.
- **Slugs are unique and stable.** Renaming a page keeps its slug unless an admin changes it on purpose.

### 3.6 Access-control matrix (the security contract)

Everything denies by default. Every cell below becomes at least one integration test (T3).

| Action | Anonymous | Editor | Reviewer | Admin |
|---|---|---|---|---|
| Read published content | ✓ | ✓ | ✓ | ✓ |
| Read drafts and versions | ✗ | ✓ | ✓ | ✓ |
| Create / update draft content | ✗ | ✓ | ✓ | ✓ |
| Publish / unpublish | ✗ | ✗ | ✓ | ✓ |
| Move to trash, never-published item | ✗ | ✓ | ✓ | ✓ |
| Move to trash, published item (removes a live page) | ✗ | ✗ | ✓ | ✓ |
| Restore from trash (comes back as an unpublished draft) | ✗ | ✗ | ✓ | ✓ |
| Delete permanently | ✗ | ✗ | ✗ | ✓ |
| Read media (images) | ✓ | ✓ | ✓ | ✓ |
| Upload / edit media | ✗ | ✓ | ✓ | ✓ |
| Trash media | ✗ | ✗ | ✓ | ✓ |
| Read users: own account | — | ✓ | ✓ | ✓ |
| Read users: other staff's `displayName` and `role` | ✗ | ✓ | ✓ | ✓ |
| Read users: other staff's email | ✗ | ✗ | ✗ | ✓ |
| Edit globals (`damageRules`, `site`) | ✗ | ✗ | ✗ | ✓ |
| Create users / change roles | ✗ | ✗ | ✗ | ✓ |
| Change own role | ✗ | ✗ | ✗ | ✗ (another admin must do it) |
| Sign up publicly | ✗ | — | — | — |
| Open `/admin` | ✗ (redirect to login) | ✓ | ✓ | ✓ |

### 3.7 Content workflow

```mermaid
stateDiagram-v2
  [*] --> Draft: editor creates
  Draft --> InReview: editor submits
  InReview --> Draft: reviewer requests changes
  InReview --> Published: reviewer publishes
  Published --> Draft: editor saves a new draft (live page unchanged)
  Published --> Unpublished: reviewer unpublishes
  Draft --> Trash: editor trashes (never published)
  Published --> Trash: reviewer trashes
  Unpublished --> Trash: reviewer trashes
  Trash --> Draft: reviewer restores (always as an unpublished draft)
  Trash --> [*]: admin deletes permanently
```

Payload provides drafts, versions, trash and diffs. The **in-review** state is our addition: a `reviewStatus` field plus a hook that only lets reviewers and admins publish.

How the two status fields work together:

- `_status` (Payload's own field: `draft` / `published`) decides **what is live**. Only `published` is public.
- `reviewStatus` (ours: `editing` / `in_review` / `changes_requested`) describes **the pending draft**. It sits alongside `_status` and never makes anything public.
- When a reviewer publishes, a hook resets `reviewStatus` to `editing`.
- A restored item always comes back with `_status: draft` and `reviewStatus: editing`, so it stays hidden until a reviewer publishes it again. If Payload's restore keeps the old `_status`, a hook forces `draft`; an integration test checks this.

### 3.8 Environments

| Environment | URL | Database | Secrets | Indexing |
|---|---|---|---|---|
| Local | `localhost:3000` | Local Postgres (Docker) or a personal Neon branch | `.env.local` (git-ignored) | — |
| Preview | Vercel preview per PR | Neon `preview` branch, **never production** | Vercel env "Preview" | `noindex` |
| Production | Final domain | Neon `main` branch | Vercel env "Production", rotated at launch | Indexed |

---

## 4. Engineering rules (non-negotiable)

Each rule has an ID so reviews can cite it ("violates S4").

### 4.1 Security (F1)

- **S1 — Secrets only in environment variables.** Commit `.env.example` with names and no values. `.env*` is git-ignored. A gitleaks pre-commit hook and a CI job block commits that contain secrets. Turn on GitHub secret scanning with push protection.
- **S2 — The environment is validated at startup.** `src/shared/env.ts` parses `process.env` with zod and fails fast with a clear message (for example, `PAYLOAD_SECRET` must be at least 32 characters). Secrets never use the `NEXT_PUBLIC_` prefix.
- **S3 — Never paste secrets into AI prompts, issues, screenshots or chat.** Mask them (`DATABASE_URL=postgres://***`). If a secret leaks anywhere, rotate it immediately and log it in `docs/runbook.md`.
- **S4 — Authorization happens on the server, never only in the UI.** Hiding a button is not access control. Every collection and global defines **every** access function explicitly (`read`, `create`, `update`, `delete`, plus field-level access where needed). A meta-test fails if any collection is missing one.
- **S5 — Frontend reads always respect access control.** The Payload Local API **bypasses access control by default** (`overrideAccess: true`). Every query in `lib/queries` must pass `overrideAccess: false` and `draft: false`, or use a helper that does. A test proves that an anonymous query never returns a draft.
- **S6 — No privilege escalation.** The `role` field has field-level `create`/`update` access for admins only, so editors cannot promote themselves. Public sign-up is disabled (`users.create` is admin only).
- **S7 — Login hardening.** Set `maxLoginAttempts` and `lockTime` (per-account lockout, from P1.1), a sensible `tokenExpiration`, and `secure` + `sameSite` cookies. Payload 3 has no general request rate limiter, so an IP-based limit for `/api/users/login` is added in P5.4. The mechanism (a Vercel Firewall rule if the chosen plan allows it, Cloudflare in front of the site, or a small rate-limit library) is chosen there and recorded in an ADR. Turn on 2FA on GitHub, Vercel, Neon and Cloudflare for everyone with access.
- **S8 — Upload safety.** Allow only `image/png`, `image/jpeg`, `image/webp` and `image/avif` (no SVG, which can carry scripts). Set a maximum file size. `alt` text is required.
- **S9 — No raw HTML from content.** Render rich text through the Lexical serializer. `dangerouslySetInnerHTML` with CMS data is forbidden; lint flags it.
- **S10 — Security headers.** Set a Content-Security-Policy, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `frame-ancestors 'none'` (except where the admin live preview needs it) and HSTS after launch.
- **S11 — Least privilege for services.** The R2 token is scoped to one bucket. The database user is not a superuser. Preview and production have different credentials. Unused APIs are disabled (GraphQL is off unless a task needs it).
- **S12 — Dependency hygiene.** Commit the lockfile. CI runs `pnpm audit --prod` and fails on high/critical. **No new dependency without approval in the PR** (check maintenance, downloads, licence and size).
- **S13 — Backups exist and have been restored at least once** (P5.5).

### 4.2 Code structure (F2, F3)

- **C1 — Respect the layers** (Section 3.3). Lint enforces this in CI.
- **C2 — One module per content type.** Each collection has its own folder: `index.ts` (config), `fields.ts`, `access.ts`, `hooks.ts`. Shared logic goes in `src/access` or `src/domain`, never copied.
- **C3 — Game rules are pure functions in `src/domain`.** No I/O and no framework imports. Domain code has 100% unit-test coverage.
- **C4 — Types come from the schema.** Run `payload generate:types` and commit `payload-types.ts`. CI regenerates it and fails if it differs (the schema and types drifted).
- **C5 — Size limits.** A component has one responsibility and is about 150 lines or less; any file is about 250 lines or less. Markup repeated in 2 places becomes a component.
- **C6 — No business logic in components.** Components receive typed, ready-to-render props. Computation happens in `domain` and fetching in `lib/queries`.
- **C7 — No hard-coded content.** All visible text comes from the CMS or from a single `messages` file for UI labels. Checked by grep in review.
- **C8 — Design tokens only.** Colours, radii and spacing come from CSS variables generated from the Figma variables. No hex values in components.
- **C9 — Schema changes only through migrations.** Run `payload migrate:create` and commit the migration. Database `push` mode is disabled outside local development. Never edit a migration that has already been merged.
- **C10 — Errors are never swallowed.** Catch only to add context or recover, and log with context. User-facing errors are friendly; logs are detailed.
- **C11 — Comments explain why, not what.** No commented-out code, no TODO without an issue ID (`// TODO(P4.2): …`).

### 4.3 Testing (F2)

- **T1 — Unit tests** for everything in `src/domain` (Vitest).
- **T2 — Golden tests:** the shots-to-kill table from the source data is a fixture, and the domain functions must reproduce every cell.
- **T3 — Access-matrix tests:** every cell of Section 3.6 is an integration test against a real test database through the Payload Local API, using each role.
- **T4 — End-to-end tests** (Playwright) for critical flows: the public page renders, staff log in, a draft goes through review to publish and appears live, the 404 page works, and an anonymous user cannot reach `/admin`.
- **T5 — Every bug fix starts with a failing test** that reproduces the bug. The PR shows the test failing before the fix and passing after.
- **T6 — Tests never touch production or the development database.** Integration tests use their own database, `ashfall_test`, on the local or CI Postgres server; it is created if missing and the setup refuses to run against any other database name. From P1.1, when integration tests start writing data, each run starts from a clean `ashfall_test` (reset under the same name guard).

### 4.4 Git and review (F2, F3)

- **G1 — Trunk-based.** `main` is protected: no direct pushes, PR required, CI must pass, at least one human approval, linear history (squash merge).
- **G2 — Small PRs.** One task ID per PR, ideally under about 400 changed lines (excluding generated files). Bigger work is split first.
- **G3 — Conventional commits with the task ID:** `feat(P1.4): add weapons collection`, `fix(P3.5): infobox hides null fields`.
- **G4 — The PR template is mandatory** (what, why, task ID, how it was tested, screenshots, security impact, new dependencies, AI-generated parts the author has read and can explain).
- **G5 — The reviewer checks the diff, not the description.** Use the checklist in Appendix A.

### 4.5 Observability (F2)

- **O1 — Sentry** on server and client, with release tags = git SHA, so an error points to the exact deploy.
- **O2 — Structured logs** (`pino`) with `requestId`, route, user role (never email or tokens) and duration.
- **O3 — Audit trail:** Payload versions record who changed what and when. Hooks fill `createdBy`/`updatedBy`.
- **O4 — Health and uptime:** `/api/health` checks the database connection. An external monitor alerts the team channel.

---

## 5. Working with AI (protocol against F4)

### 5.1 Context the AI always gets

1. `CLAUDE.md` at the repo root (Appendix B): project summary, stack, rules, folder map, commands, do's and don'ts.
2. The **task issue** (ID, goal, Done when, files).
3. Only the files relevant to the task. Point the AI to them by path instead of letting it scan the repo.
4. For UI tasks, the matching PNG in `docs/design/`.

### 5.2 Task prompt template (copy, fill every field, no `<…>` left)

```markdown
## Task P<x.y>: <title>

### Goal
<one or two sentences: the outcome, not the implementation>

### Context
- Stack: Next.js 16 App Router, Payload CMS 3, PostgreSQL (Neon), TypeScript strict, Tailwind + CSS variables.
- Read first: CLAUDE.md, <file paths>
- Design reference: docs/design/<file>.png (if UI)

### Inputs → Outputs
- Input: <data shape / props / request>
- Output: <data shape / rendered result / response>

### Constraints
- Touch only: <file paths or folders>
- Follow layers (C1). No new dependencies. No changes to migrations already merged.

### Security requirements
- <e.g. anonymous users must only see published docs; use overrideAccess:false>
- <e.g. only reviewers can publish>

### Done when
1. <verifiable check>
2. <test name> passes
3. pnpm typecheck && pnpm lint && pnpm test pass

### Out of scope
- <things the AI must not do>

### How to respond
First reply with a short plan: files you will change, functions you will add, tests you will write, and risks. Wait for my approval before writing code.
```

### 5.3 The one-task loop

1. **Plan:** the AI proposes a plan. The human checks it against the task and the rules, and corrects it.
2. **Test first** (for logic and bugs): write or ask for the failing test.
3. **Implement the smallest change** that makes the test pass.
4. **Run locally:** `pnpm typecheck && pnpm lint && pnpm test`, then look at the result in the browser.
5. **Read the whole diff yourself.** Ask the AI to explain any line you don't understand. Reject changes outside the task's files.
6. **Explain it back:** write the PR description in your own words.
7. **Commit, push, open a PR,** and wait for CI and review.

Stop and re-plan when the AI has tried twice without progress, wants to change files outside scope, or proposes a new dependency.

### 5.4 Reporting a bug to the AI (or a teammate)

Never send just "it doesn't work". Use `.github/ISSUE_TEMPLATE/bug.md`:

```markdown
**Where:** URL / page / admin screen, environment (local / preview / prod), commit SHA
**Layer guess:** domain / collection+access / query / component / route / infra (see Section 8)
**Steps to reproduce:** 1. … 2. … 3. …
**Expected:** …
**Actual:** …
**Exact error text / log line / Sentry link:** (paste, with secrets masked)
**What changed recently:** task IDs / PRs merged since it last worked
**Already tried:** …
```

Keep one conversation thread per bug so the AI remembers what was already tried.

### 5.5 AI autonomy by risk tier

| Tier | Examples | AI may | Human review required |
|---|---|---|---|
| 🟢 Green | UI components from tokens, copy, tests, docs, refactors already covered by tests | Write code after plan approval | 1 reviewer, normal diff review |
| 🟡 Yellow | New collection fields, queries, templates, hooks without security impact, search | Write code after plan approval | 1 reviewer, plus tests for every new behaviour |
| 🔴 Red | Auth, roles, access functions, publish rules, migrations, env/secrets, uploads, CSP, deploy config, anything that deletes data | Propose code or explain options only; the human assembles and owns it | 2 reviewers (one is the tech lead), line-by-line review, access tests updated in the same PR |

The AI never runs deploys, database migrations against preview/production, or destructive commands. Humans do these by following `docs/runbook.md`.

---

## 6. Phased plan

Phase overview:

| Phase | Name | Main output | Gate |
|---|---|---|---|
| P0 | Foundations | Repo, tooling, CI, environments, docs | Gate 0 |
| P1 | Data model and access control | Collections, roles, workflow, migrations, import | Gate 1 (**most critical**) |
| P2 | Domain logic | Damage and shots-to-kill functions, validation, pending report | Gate 2 |
| P3 | Frontend templates | Tokens, layout, 5 templates, 36 pages from real data | Gate 3 |
| P4 | Editorial system | Review queue, history/diff, recent changes, revalidation, editor guide | Gate 4 |
| P5 | Search, SEO, performance, hardening | Search, metadata, performance budget, security review, backups | Gate 5 |
| P6 | Launch and operations | Domain, production secrets, monitoring, handover | Gate 6 |

P2 can run in parallel with the second half of P1. P3.1–P3.3 (tokens and UI primitives) can start after Gate 0, using mock data.

---

### Phase 0 — Foundations

**P0.1 Repository and branch protection** · S · 🔴
- Output: GitHub repo owned by the team's organization (not a personal account), protected `main`, required checks placeholder, CODEOWNERS (tech lead owns `src/access`, `src/collections/users`, `src/migrations`, `.github`, `next.config.*`).
- Done when: a direct push to `main` is rejected; a PR without approval cannot merge.

**P0.2 Scaffold the app** · S · 🟡
- Output: Next.js 16 + Payload 3 from the official template, pnpm, Node LTS pinned in `.nvmrc` and `engines`, `tsconfig` strict, path alias `@/`.
- Done when: `pnpm dev` opens the site and `/admin` locally; `pnpm build` passes.

**P0.3 Quality tooling** · S · 🟢
- Output: ESLint (including layer boundaries C1 and a ban on `dangerouslySetInnerHTML`), Prettier, Husky + lint-staged, commitlint, gitleaks pre-commit.
- Done when: a commit that contains a fake AWS key is blocked locally; an import from `components/` into `domain/` fails lint.

**P0.4 Environment management** · S · 🔴
- Output: `.env.example`, `src/shared/env.ts` (zod), documented list of every variable and where it is stored.
- Done when: starting without `PAYLOAD_SECRET` fails with a clear message; `git log -p | gitleaks` finds nothing.

**P0.5 Infrastructure accounts** · S · 🔴
- Output: Neon project with branches `main` (production) and `preview`; R2 bucket with a token scoped to it; Vercel project linked to the repo; 2FA on for all members; account ownership recorded in `docs/runbook.md`.
- Done when: each service has at least two team admins, and no shared passwords exist.

**P0.6 CI pipeline** · M · 🟡
- Output: `.github/workflows/ci.yml` with install (frozen lockfile), typecheck, lint, unit tests, integration tests (Postgres service container), build, gitleaks, `pnpm audit --prod`, generated-types drift check.
- Done when: all checks are required on `main`; a PR with a type error, a failing test or a fake secret is blocked.

**P0.7 Preview deployments** · S · 🟡
- Output: a Vercel preview per PR connected to the Neon `preview` branch; `noindex` header and meta on everything except production.
- Done when: opening a PR posts a working preview URL, and its `/admin` uses the preview database.

**P0.8 Observability baseline** · split into P0.8a to P0.8e
- Sentry needs the accounts from P0.5, and redacting Payload's own log output is separate work, so the logger and health check go first.

**P0.8a Logger and health check** · S · 🟡
- Output: `src/shared/logger.ts` (pino, redacts sensitive keys and secret values, reduces errors to name and code), `LOG_LEVEL` in the env schema, `/api/health`.
- Done when: `/api/health` returns 200 with the database up and 503 within about 3 seconds with it stopped, with no secrets or hostnames in the response or the server log; redaction and health tests pass.

**P0.8b Sentry** · S · 🟢 · after P0.5
- Output: Sentry (server + client, release = git SHA).
- Done when: a test error thrown on preview appears in Sentry with the commit SHA.

**P0.8c Payload logger** · S · 🔴
- Output: Route Payload's internal logging through `src/shared/logger.ts` so driver messages are redacted too.
- Done when: a Postgres connection error logged by Payload itself (for example, starting the app with the database stopped) shows no connection string, password or database hostname, and a test covers it; an integration test proves the pool error handler logs through our logger when the database drops a connection.

**P0.8d Framework console output** · S · 🔴
- Output: Scrub framework console output (errors Next.js prints itself, such as getPayload failures) with the shared scrubber.
- Done when: requesting `/admin` while the database is down prints no connection string, password or database hostname in the server log, and a test covers it. Not met until P0.8e is merged, because our own logger still prints the database user.

**P0.8e Database user in our logger** · S · 🔴 · right after P0.8d
- Output: The shared scrubber also hides the database user, which Postgres quotes in messages such as a failed password and Payload copies into the log text. It also closes two gaps in how secrets are matched.
  - Common user names such as `postgres` are hidden only where a message names the database user, not in ordinary text such as `postgres:17`.
  - A password that contains a quote is hidden whole; today the connection-string pattern stops at the quote and the rest can print.
  - Secrets are also matched in their JSON-escaped form (`%j`, `JSON.stringify`), not only as `inspect` escapes them.
- Done when: requesting `/admin` with a wrong database password prints no database user in the server log, and the expected-failure test in `tests/server/console-leak.test.ts` is a normal passing test; unit tests cover the three points above.

**P0.9 Project documents** · S · 🟢
- Output: `README.md`, `CLAUDE.md` (Appendix B), `docs/architecture.md`, `docs/adr/0001-stack.md`, PR template, issue templates (task, bug).
- Done when: a teammate who has never seen the repo gets it running in under 15 minutes by following the README alone.

**P0.10 Resolve known dependency vulnerabilities** · S · 🟡
- Output: sharp and vitest upgraded to fixed versions; pnpm overrides for happy-dom and dompurify; advisories that are not fixed recorded in `docs/security/accepted-advisories.md` with a reason and a revisit date.
- Done when: `pnpm audit --prod --audit-level high` passes; typecheck, lint, tests and build pass on a clean install; `/admin` loads.

**Gate 0**
- [ ] Fresh clone to a running site and admin in under 15 minutes, following the README.
- [ ] CI blocks: type error, lint error, failing test, fake secret, layer violation.
- [ ] Preview deployment works and uses the preview database.
- [ ] gitleaks full-history scan is clean.
- [ ] 2FA confirmed on GitHub, Vercel, Neon and Cloudflare for all members.

---

### Phase 1 — Data model and access control (most critical)

Mistakes here are the most expensive to fix later: they cause data leaks, migrations of live content and rework in every template. Go slowly and test everything.

**P1.1 Users and roles** · M · 🔴
- Output: `users` auth collection: `role` select (`editor`, `reviewer`, `admin`) with `saveToJWT: true`; field-level access so only admins can set roles; `create` admin only (no public sign-up); `read`: staff can read every user's `displayName` and `role`, `email` is readable only by admins and the account owner, anonymous users read nothing; `maxLoginAttempts`, `lockTime`, `tokenExpiration`, secure cookies; first-admin creation documented in the runbook.
- Done when: integration tests prove that an editor cannot change any role (including their own), anonymous users cannot create or read users, an editor cannot read another user's email, and an account locks after the configured number of failed logins.
- Also: these are the first integration tests that write data, so the integration setup resets `ashfall_test` to a clean state at the start of each run, guarded by the existing database-name check (T6). It never touches the development database.

**P1.2 Shared access helpers and the meta-test** · S · 🔴
- Output: `src/access/roles.ts`:
  ```ts
  import type { Access } from 'payload'

  export const isAdmin: Access = ({ req: { user } }) => user?.role === 'admin'
  export const isReviewerOrAdmin: Access = ({ req: { user } }) =>
    user?.role === 'reviewer' || user?.role === 'admin'
  export const isStaff: Access = ({ req: { user } }) => Boolean(user)
  export const publishedOrStaff: Access = ({ req: { user } }) =>
    user
      ? true
      : { and: [{ _status: { equals: 'published' } }, { deletedAt: { exists: false } }] }
  ```
  The `deletedAt` condition is defence in depth: Payload already leaves trashed documents out of normal queries, but anonymous reads must not depend on that default alone. Confirm the trash field name against the installed Payload version and lock it with a test.

  Plus a test that loads the Payload config and fails if any collection or global lacks an explicit function for each operation.
- Done when: the meta-test passes and fails when an access function is removed on purpose; a test proves an anonymous query returns neither drafts nor trashed documents.

**P1.3 Media collection** · S · 🔴
- Output: `media` with the R2 storage adapter, a MIME allow-list (no SVG), a size limit, required `alt`, image sizes for card/infobox/hero. Access: public read; staff upload and edit; reviewers and admins trash; admins delete permanently.
- Done when: uploading an SVG or an oversized file is rejected; an uploaded image is served from R2; tests cover the allow-list.

**P1.4 Entity collections: weapons, classes, maps, modes, achievements** · M (split into P1.4a–e, one per collection; P1.4e = achievements) · 🟡
- Output: one folder per collection (C2) with fields from Section 3.5, unique slugs, relationships (class ↔ allowed weapons, mode → map), `versions: { drafts: true }`, `trash: true`, access from P1.2, Thai admin labels and field descriptions.
- Done when: an editor can create each entity in the admin; required fields and ranges are validated (for example recoil 0–6, magazine > 0); generated types are committed.

**P1.5 Articles** · S · 🟡
- Output: `articles` with a Lexical body limited to approved blocks (heading, paragraph, list, image, callout, table, entity link); related-entity relationships.
- Done when: an article containing every allowed block saves and reloads; disallowed formatting is not available in the editor.

**P1.6 Credits** · S · 🟢
- Output: `credits` collection.
- Done when: entries can be created, ordered and published.

**P1.7 Globals: damageRules and site** · S · 🔴
- Output: `damageRules` (head/body/limb multipliers) and `site` (navigation, footer, announcement), editable by admins only, versioned.
- Done when: an editor cannot change either global (test); changes appear in the version history.

**P1.8 Review workflow** · M · 🔴
- Output: a `reviewStatus` field (`draft`, `in_review`, `changes_requested`) on content collections; a `beforeChange` hook that throws `APIError(…, 403)` when a non-reviewer tries to publish or unpublish; `createdBy`/`updatedBy` hooks.
- Done when: integration tests prove that an editor can submit for review but not publish; a reviewer can publish; an editor saving a new draft of a published page does **not** change the live page.

**P1.9 Trash and permanent delete** · S · 🔴
- Output: `trash: true` on content collections; editors may trash only items that were never published; restore limited to reviewers/admins and always returns an unpublished draft (Section 3.7); permanent delete limited to admins.
- Done when: matrix tests for trash, restore and delete pass; an editor cannot trash a published page; a restored item is not public; trashed documents never appear on the public site.

**P1.10 Migrations baseline** · S · 🔴
- Output: database `push` disabled outside local; initial migration created and committed; `pnpm payload migrate` documented; CI runs migrations on a fresh database before integration tests.
- Done when: a fresh database built from migrations alone matches the schema (CI proves it).

**P1.11 Content import from the source wiki file** · M · 🟡
- Output: `scripts/import-wiki.ts` parses the team's markdown, validates every record with zod against the same rules as the schema, maps `รอข้อมูล` to `null`, upserts by slug (idempotent), supports `--dry-run`, and prints a report (created / updated / skipped / errors / pending fields).
- Done when: running it twice produces the same database state; the dry-run report shows 0 errors; every entity from the source appears in the admin.

**P1.12 Access-matrix test suite** · M · 🔴
- Output: `tests/integration/access-matrix.test.ts`, one test per cell of Section 3.6 per relevant collection, running as anonymous, editor, reviewer and admin through the Local API with `overrideAccess: false`.
- Done when: every cell is covered and green; deliberately loosening one access function makes at least one test fail.

**Gate 1**
- [ ] The access-matrix suite is complete and green.
- [ ] An anonymous REST request for a draft returns nothing (tested against preview, not only locally).
- [ ] An editor cannot publish, change roles or edit globals.
- [ ] The import runs idempotently with 0 errors; the pending-data report is reviewed by the content team.
- [ ] A fresh database built from migrations passes all integration tests.
- [ ] The tech lead has reviewed every 🔴 PR in this phase line by line.

---

### Phase 2 — Domain logic

**P2.1 Damage functions** · S · 🟢
- Output: `src/domain/damage.ts`: `damageForZone(baseDamage, zone, rules)` = base × multiplier with no rounding, and `shotsToKill(hp, damagePerHit)` = `Math.ceil(hp / damagePerHit - 1e-9)`, with guards (damage ≤ 0 → error, `null` input → `null`). Rule: Section 3.5, "Damage keeps its decimals".
- Done when: unit tests cover normal values, decimal damage (64.8, 13.5), float noise (a value like 64.80000000001 must not add a shot), boundaries (exact division, rounding up) and invalid inputs.

**P2.2 Golden fixture** · S · 🟢
- Output: the shots-to-kill table from the source file as a fixture (`tests/unit/fixtures/shots-to-kill.json`), compared against the functions for every weapon × class × zone.
- Done when: every cell matches, for example M4A1 body shots on Tank = `ceil(150 / 24)` = 7. Any mismatch is investigated and the source of truth is decided with the content team, never "fixed" by editing the test.

**P2.3 Validation rules** · S · 🟢
- Output: `src/domain/validation.ts` (recoil 0–6, positive integers, multiplier ranges), reused by the collection validators and the importer, so both enforce the same rules.
- Done when: the collection and the importer reject the same invalid inputs (shared tests).

**P2.4 Pending-data helpers and report** · S · 🟢
- Output: `src/domain/pending.ts` (`isPending`), `scripts/report-pending.ts` (`pnpm report:pending` prints counts per collection and field).
- Done when: the report's counts match a manual check on the seeded data.

**Gate 2**
- [ ] Domain unit-test coverage is 100%.
- [ ] The golden fixture matches every cell, or mismatches are resolved with the content team and recorded.
- [ ] The domain folder has no imports from Next.js or Payload (lint proves it).

---

### Phase 3 — Frontend templates

**P3.1 Design tokens** · S · 🟢
- Output: the 23 colour tokens plus the background token from the Figma collection "Ashfall Wiki / Theme" exported to `src/styles/tokens.css` (`:root` = light, `[data-theme="dark"]` = dark), mapped to Tailwind v4 utilities with `@theme` in CSS.
- Done when: a token preview page shows every token in both modes and matches the Figma values.

**P3.2 Base layout and theme** · S · 🟢
- Output: Anuphan via `next/font`, header, navigation from the `site` global, footer, theme toggle that respects `prefers-color-scheme` and stores the choice without a flash of the wrong theme.
- Done when: switching themes has no flash on reload; layout works from 320 px to 1920 px.

**P3.3 UI primitives** · M · 🟢
- Output: `components/ui`: Button, Chip, SegmentedControl, InfoBox, InfoRow (matches the Figma component `Wiki / InfoRow`), Table, Callout, Breadcrumb, Card. Each takes typed props only.
- Done when: each primitive renders in both themes on a preview page and matches `docs/design/` screenshots.

**P3.4 Query layer** · M · 🔴
- Output: `lib/queries/*.ts`, one file per content type, every read using `overrideAccess: false`, `draft: false`, explicit `depth`, typed return values, and caching tags. Example:
  ```ts
  const { docs } = await payload.find({
    collection: 'weapons',
    where: { slug: { equals: slug } },
    draft: false,
    overrideAccess: false,
    depth: 1,
    limit: 1,
  })
  ```
- Done when: integration tests prove that every query returns only published, non-trashed documents to anonymous users.

**P3.5 Entity template and weapon page** · M · 🟡
- Output: `EntityTemplate` (infobox + sections), weapon page with stats as plain wiki text and tables (the agreed non-slider design), shots-to-kill table computed by `src/domain`, `null` fields hidden.
- Done when: every imported weapon renders; the page matches the Figma frame; no stat value is duplicated between the infobox and the body.

**P3.6 Class, map and mode pages** · M (split per type) · 🟡
- Output: pages reusing `EntityTemplate` sections. The map page shows capture points A/B/C.
- Done when: every imported class, map and mode renders and matches Figma.

**P3.7 Hub / list pages** · S · 🟢
- Output: `HubTemplate` for weapons, classes, maps/modes, articles and achievements, with sorting/filtering where the design has it. The achievements page is a single page: summary tiles (total, categories, total rewards computed from the rows), then one list per category. It has no detail pages.
- Done when: lists show every published item and none of the drafts; with no published achievements, the page shows an empty state instead of placeholder rows.

**P3.8 Article and credits pages** · S · 🟢
- Output: `ArticleTemplate` rendering Lexical through the serializer (S9), table of contents, related entities; credits page.
- Done when: an article containing every allowed block renders correctly in both themes.

**P3.9 Home page** · S · 🟢
- Output: home page per Figma, with sections fed from the CMS (featured items, announcement from `site`).
- Done when: changing the announcement in the CMS changes the home page after publishing.

**P3.10 Error and system pages** · S · 🟢
- Output: 404, `error.tsx` boundary (friendly message plus an error ID that matches Sentry), a branded login screen for the admin (styling only).
- Done when: an unknown slug returns HTTP 404 with the designed page; a thrown error shows the boundary and appears in Sentry.

**P3.11 Draft preview for staff** · S · 🔴
- Output: Payload Live Preview or Next.js Draft Mode, available only to an authenticated staff session.
- Done when: staff see the draft; an anonymous visitor using the preview URL gets the published version or a 404 (test).

**P3.12 Responsive and accessibility pass** · M · 🟢
- Output: fixes from checking every template at 320, 768, 1280 and 1920 px, with 200% text zoom, keyboard-only navigation, and AA contrast in both themes.
- Done when: no horizontal overflow at any width; Lighthouse accessibility ≥ 90 on each template type.

**Gate 3**
- [ ] All 36 designed pages render from database data, not mocks.
- [ ] Visual comparison against the Figma exports is signed off by the design owner.
- [ ] No hard-coded content in components (grep check per C7).
- [ ] Lighthouse accessibility ≥ 90 for every template, in both themes.
- [ ] e2e: the public pages smoke test passes on preview.

---

### Phase 4 — Editorial system

**P4.1 Admin usability** · S · 🟢
- Output: list columns, default sort, search fields, field groups and tabs, Thai labels and help text, `useAsTitle` on every collection.
- Done when: an editor can find any item in under 10 seconds (team test).

**P4.2 Review queue** · S · 🟡
- Output: a saved filter or custom admin view listing `in_review` items for reviewers.
- Done when: an item submitted by an editor appears for reviewers immediately.

**P4.3 Version history, diff and restore** · S · 🟡
- Output: confirm Payload's built-in versions and diff for every collection; document how to restore.
- Done when: a reviewer restores an older version and the public page shows it after publishing.

**P4.4 Recent changes page** · S · 🟡
- Output: a page built from `findVersions` across collections, showing title, collection, time and the editor's display name only (decision D3 sets staff-only or public).
- Done when: the 50 latest changes are listed correctly, and no email address or draft content leaks to a page that anonymous users can see.

**P4.5 Cache revalidation on publish** · S · 🟡
- Output: `afterChange` / `afterDelete` hooks that revalidate the affected page, its hub page and the home page (Next.js 16 cache APIs), with logging.
- Done when: a published change is live within 60 seconds without a redeploy (e2e test on preview).

**P4.6 Editor guide** · S · 🟢
- Output: `docs/editor-guide.th.md`, in Thai with screenshots: creating, editing, submitting, reviewing, publishing, restoring, uploading images and what "pending data" means.
- Done when: a team member who has never used the CMS completes the Gate 4 dry-run using only the guide.

**Gate 4**
- [ ] Dry-run: an editor updates one weapon end to end, a reviewer publishes it, and it is live within 60 seconds, with no developer help.
- [ ] Restoring a previous version works.
- [ ] e2e test of draft → review → publish passes on preview.

---

### Phase 5 — Search, SEO, performance and hardening

**P5.1 Search v1** · M · 🟡
- Output: a `SearchProvider` interface plus a Postgres implementation (case-insensitive substring search on title, aliases and summary; published only); search page per Figma; debounced input.
- Done when: searching "รีโหลด" (reload), "M4" and a class name returns the expected pages; drafts never appear; swapping the provider requires changing one file.

**P5.2 SEO** · S · 🟢
- Output: `generateMetadata` per template (title, description, Open Graph image), `sitemap.ts`, `robots.ts`, canonical URLs, `noindex` on preview (from P0.7).
- Done when: the sitemap lists every published page and nothing else; preview responses carry `noindex`.

**P5.3 Performance** · M · 🟢
- Output: static generation / ISR for public pages, `next/image` with R2 remote patterns and correct sizes, font subsetting, bundle check.
- Done when: mobile Lighthouse performance ≥ 80 and LCP < 2.5 s on home, a weapon page and an article.

**P5.4 Security review** · M · 🔴
- Output: work through the Section 9 checklist; run an automated baseline scan (for example OWASP ZAP baseline) against preview; check headers with a header-checking tool; run manual access tests with each role; review every 🔴 file once more.
- Also: Monaco's loader fetches from the jsDelivr CDN by default; decide on self-hosting or a CSP allowance.
- Done when: every checklist item passes or has a written, approved waiver; findings are fixed in their own PRs with tests.

**P5.5 Backups and restore drill** · S · 🔴
- Output: understand Neon's restore window on the chosen plan; a scheduled GitHub Action that runs `pg_dump` to a private R2 bucket; R2 versioning or a copy of the media bucket; restore steps in the runbook.
- Done when: the team restores yesterday's backup into a scratch Neon branch and the site runs against it.

**Gate 5**
- [ ] The Section 9 security checklist is complete, or waivers are approved.
- [ ] The restore drill has been done and recorded.
- [ ] Performance budgets are met on three template types.
- [ ] No high/critical findings in `pnpm audit --prod`.

---

### Phase 6 — Launch and operations

**P6.1 Domain and HTTPS** · S · 🔴
- Output: production domain on Vercel, `www` → apex (or the reverse) with a 301 redirect, HTTPS enforced.
- Done when: every variant of the URL ends at one canonical HTTPS address.

**P6.2 Production secrets** · S · 🔴
- Output: new production values for every secret (no development secret is reused), stored only in Vercel production env; the old ones revoked.
- Done when: a checklist confirms each secret was rotated, and `.env.example` still has no values.

**P6.3 Production accounts** · S · 🔴
- Output: real staff accounts with correct roles; test accounts deleted; at least two admins.
- Done when: the user list is reviewed by the tech lead and the content lead.

**P6.4 Launch checklist** · S · 🟡
- Output: `noindex` removed in production only, sitemap submitted to Google Search Console, share-preview check (LINE, Facebook, Discord), HSTS turned on after HTTPS is stable. Production runs with `NODE_ENV=production`; `env.ts` defaults an unset `NODE_ENV` to development, so check it on any host other than Vercel.
- Done when: every item is ticked in `docs/launch-checklist.md`.

**P6.5 Monitoring and alerts** · S · 🟢
- Output: uptime monitor on `/api/health`, Sentry alert rules sent to the team channel.
- Done when: a test outage and a test error both reach the channel.

**P6.6 Handover and maintenance cadence** · S · 🟢
- Output: `docs/runbook.md` (deploy, rollback to a previous Vercel deployment, restore, rotate secrets, add a staff member); maintenance cadence: weekly dependency PR review, monthly restore check, quarterly access review.
- Done when: someone other than the author performs a rollback by following the runbook alone.

**Gate 6 (launch)**
- [ ] All earlier gates passed.
- [ ] Production secrets rotated; test accounts removed.
- [ ] Monitoring alerts verified.
- [ ] Rollback rehearsed.

---

## 7. Testing strategy

| Level | Tool | What | When it runs | Target |
|---|---|---|---|---|
| Static | TypeScript, ESLint, gitleaks | Types, layer boundaries, banned APIs, secrets | Pre-commit + CI | 0 errors |
| Unit | Vitest | `src/domain`, utilities | Pre-push + CI | 100% of domain |
| Integration | Vitest + Payload Local API + Postgres | Access matrix, workflow, hooks, queries, import | CI | Every matrix cell |
| End-to-end | Playwright | Critical user and staff flows | CI on preview URL | All critical flows |
| Visual | Manual vs `docs/design/` (optional Playwright screenshots) | Templates in both themes | Per UI PR | Signed off at Gate 3 |
| Security | ZAP baseline, header check, manual role tests | Running preview | P5.4 and before each major release | No high findings |

Test data: tests seed their own data through factories. They never depend on imported production content, and never run against production.

---

## 8. Debugging and incident playbook (against F2)

### 8.1 Locate the layer first

| Symptom | Most likely layer | First thing to check |
|---|---|---|
| A computed number is wrong (shots-to-kill, head damage) | L1 domain | Unit test with the same inputs; values of `damageRules` |
| Data exists in admin but not on the page | L3 query or L2 access | Is it published? `draft`/`overrideAccess`/`depth`/`select` in the query; field-level `read` access |
| Old content after publishing | Cache / revalidation (P4.5) | `afterChange` hook log; the revalidated paths/tags |
| A staff member gets "forbidden" or sees an empty list | L2 access | The access-matrix test for that role and operation |
| Layout broken or wrong colours in one theme | L4 components / tokens | Token values for the theme; hard-coded colour (C8) |
| Works locally, fails on preview/production | Environment | Startup log from env validation (S2); Vercel env scope; migrations applied? |
| Build fails after a schema change | Migrations / generated types | `payload generate:types` diff; missing migration (C9) |
| Images broken | Media / storage | R2 URL and token scope; `next.config` remote patterns; MIME allow-list |
| Admin very slow | Query depth / missing index | `depth` too high; add an index through a migration |

### 8.2 Bug-fix protocol

1. **Reproduce** and write the bug report (Section 5.4), including the environment and commit SHA.
2. **Locate the layer** using 8.1, logs and Sentry. Use `git bisect` or the deploy history to find the first bad commit or task ID.
3. **Write a failing test** at the lowest layer that shows the bug (T5).
4. **Fix with the smallest change** in that layer only.
5. **Verify:** the test passes, the full suite passes, and you check it on preview.
6. **For production incidents:** roll back first (previous Vercel deployment), fix second. Then write a short post-mortem in `docs/incidents/` (what happened, impact, root cause, fix, prevention).

---

## 9. Pre-launch security checklist

- [ ] No secrets in the repo or its history (gitleaks full scan); GitHub push protection is on.
- [ ] Env validation is in place; no secret uses `NEXT_PUBLIC_`.
- [ ] Every collection and global has explicit access for every operation (meta-test).
- [ ] The access matrix is fully tested and green.
- [ ] Every frontend query uses `overrideAccess: false` and `draft: false` (code search + tests).
- [ ] Anonymous requests to `/api/<collection>?draft=true` return no drafts (tested on preview).
- [ ] Public sign-up is disabled; editors cannot change roles.
- [ ] Login lockout is configured; a rate limit exists on the login and admin routes.
- [ ] Cookies are `secure` and `sameSite`; the token expiry is reasonable.
- [ ] Uploads: MIME allow-list (no SVG), size limit.
- [ ] No `dangerouslySetInnerHTML` with CMS content; rich text uses the serializer.
- [ ] Security headers (CSP, nosniff, Referrer-Policy, frame-ancestors) are present; HSTS is planned for after launch.
- [ ] GraphQL is disabled if unused; there are no debug or test endpoints in production.
- [ ] Least-privilege tokens for R2 and the database; preview and production credentials are separate.
- [ ] `pnpm audit --prod` shows no high/critical findings; Dependabot is on.
- [ ] 2FA is on for every account with access to GitHub, Vercel, Neon and Cloudflare.
- [ ] Logs contain no tokens, passwords or email addresses.
- [ ] A backup has been restored successfully.
- [ ] Draft preview requires a staff session.
- [ ] Error pages do not expose stack traces.

---

## 10. Extending the system (against F3)

### 10.1 Recipe: add a new content type (for example "Vehicles")

1. Write an ADR if it changes the architecture; otherwise open a task issue.
2. Create `src/collections/vehicles/` with `index.ts`, `fields.ts`, `access.ts` (using the helpers from `src/access`) and `hooks.ts` (reusing the shared workflow hooks).
3. Register it in `payload.config.ts`.
4. Run `payload migrate:create add-vehicles` and `payload generate:types`; commit both.
5. Add rows for the new collection to the access-matrix test.
6. Put any game math in `src/domain` with unit tests.
7. Add `src/lib/queries/vehicles.ts` (published-only).
8. Reuse `EntityTemplate` for the page; add a route under `src/app/(frontend)/vehicles/[slug]`.
9. Add it to the navigation through the `site` global, plus sitemap, search and revalidation hooks.
10. Update `docs/editor-guide.th.md` and `CLAUDE.md` (folder map).

### 10.2 Recipe: add a field to an existing type

1. Add it to `fields.ts` with validation and field-level access if it is sensitive.
2. Create the migration and regenerate types.
3. Update the query `select` and the template; hide the field when it is `null`.
4. Update the importer if the source file contains it.
5. Add or extend the tests.

### 10.3 Recipe: replace search with Meilisearch

1. Implement `MeilisearchProvider` behind the existing `SearchProvider` interface.
2. Index from `afterChange`/`afterDelete` hooks (published documents only).
3. Switch the provider with a config flag; run both providers in parallel on preview and compare the results.
4. Write an ADR documenting the change.

---

## 11. Changing this plan

- The plan lives in the repo (`docs/plan.md`) and changes only through a PR labelled `plan`, approved by the tech lead.
- **Re-plan triggers:** a gate fails twice; a task takes more than twice its size; a new requirement appears; a risk from Section 12 occurs.
- When a task is split, keep the ID and add a suffix (`P3.6a`, `P3.6b`). When one is removed, strike it through and give the reason; don't delete it. IDs are never reused.
- Architectural decisions (changing a library, a hosting provider, the data model shape) get an ADR in `docs/adr/` with context, options, decision and consequences.
- Record every change in the plan changelog below.

### Plan changelog

| Version | Date | Change | Approved by |
|---|---|---|---|
| 1.0 | 2026-12-22 | First version | — |
| 1.1 | 2026-12-22 | Added the achievements page: `achievements` collection (P1.4e), achievements hub (P3.7), 36 pages, decision D6 | — |
| 1.2 | 2026-12-22 | Answered the open questions from the first AI review: L0 `shared/` layer for env/logger/messages; trash and restore rules; how `reviewStatus` and `_status` work together; media and users access; damage keeps decimals; Tailwind v4 `@theme`; Node LTS rule; Docker Postgres for local; rate-limit mechanism decided in P5.4; command names unified | — |
| 1.3 | 2026-12-23 | Added P0.8c: route Payload's internal logging through the redacting logger | — |
| 1.4 | 2026-12-23 | Split P0.8 into P0.8a (logger and health check), P0.8b (Sentry, after P0.5) and P0.8c (Payload's logger); P0.8c also requires an integration test for the pool error handler | — |
| 1.5 | 2026-12-23 | Added P0.8d: scrub errors that Next.js prints itself with the shared scrubber | — |
| 1.6 | 2026-12-23 | T6: integration tests use their own `ashfall_test` database, created if missing; a clean state per run starts in P1.1, the first task whose integration tests write data | — |
| 1.7 | 2026-12-23 | Removed the Figma file key and the internal document title; recorded D1 (non-commercial, Vercel Hobby allowed) and D2 (tech lead) | — |
| 1.8 | 2026-12-23 | Added P0.10: resolve known dependency vulnerabilities; P5.4 now covers Monaco's CDN loader | — |
| 1.9 | 2026-12-23 | Recorded D7: temporary solo review in place of G1's human approval, section 5.5's second reviewer and Gate 1's tech-lead review | — |
| 1.10 | 2026-12-23 | Added P0.8e: hide the database user in our logger and match quoted and JSON-escaped secrets; P0.8d is not done until it merges | — |

---

## 12. Risk register

| ID | Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|---|
| R1 | Access-control mistake leaks drafts or lets editors escalate | Medium | High | S4–S6, access-matrix tests, 🔴 review, Gate 1, P5.4 | Tech lead |
| R2 | A secret is committed or pasted into an AI chat | Medium | High | S1–S3, gitleaks, push protection, rotation runbook | Everyone |
| R3 | Game data changes often, or the source file is inconsistent | High | Medium | `null` for missing data, shared validation, idempotent import, pending report | Content lead |
| R4 | AI-generated code nobody understands | High | Medium | Section 5 protocol, golden rule, PR template, small PRs | Everyone |
| R5 | Payload or Next.js upgrade breaks the build | Medium | Medium | Pinned versions, dedicated upgrade PRs, full CI, preview check | Tech lead |
| R6 | Free-tier limits reached (database compute, storage) | Low–Medium | Medium | Monitor usage monthly; caching; decision D1 | Tech lead |
| R7 | Team members leave; knowledge is lost | Medium | Medium | README, runbook, ADRs, editor guide, accounts owned by the team organization | Tech lead |
| R8 | Design drift between Figma and code | Medium | Low | Tokens generated from Figma, visual sign-off at Gate 3 | Design owner |

---

## 13. Open decisions

| ID | Decision | Options | Needed before |
|---|---|---|---|
| D1 | Is the game or wiki commercial (in-game purchases, ads, sponsors)? | **Decided 2026-12-23: non-commercial** (a project among friends, no income), so Vercel Hobby is allowed. Options were: non-commercial → Vercel Hobby; commercial → Vercel Pro (about $20/month) or another host. | P0.5 |
| D2 | Who are the tech lead, content lead and design owner? | **Tech lead decided 2026-12-23: `@lenoadaaa-desig`** (CODEOWNERS). Content lead and design owner: still open. | P0.1 |
| D3 | Is "recent changes" public or staff-only? | Public with display names only / staff-only | P4.4 |
| D4 | Final domain name and who pays for it | — | P6.1 |
| D5 | Is a second language needed later? | Default until decided: Thai only. If yes, enable Payload localization before the first content import, because adding it later needs a data migration | P1.4 |
| D6 | Achievement data: the list, categories, unlock conditions, reward types | The game team provides it. Until then, build the collection with nullable fields and keep the page in its empty state. | P1.4e (fields), P1.11 (import) |
| D7 | Who approves pull requests while the team is not invited yet (rule G1)? | **Decided 2026-12-23, temporary:** G1's human approval and section 5.5's second reviewer are replaced by an organisation-admin bypass, for pull requests only, on the `protect-main` ruleset. Required checks stay enforced without bypass. Compensation: 🔴 PRs get a line-by-line self-review plus an independent AI review. Until revisited, Gate 1's line-by-line tech-lead review of 🔴 PRs is a self-review plus the independent AI review. | Revisit before the Phase 1 🔴 tasks (P1.1), or when a second person joins |

---

## Appendix A — Definition of Done (every task)

- [ ] Every "Done when" item for the task is verified.
- [ ] `pnpm typecheck`, `pnpm lint` and `pnpm test` pass locally and in CI.
- [ ] New behaviour has tests; bug fixes include a test that failed before the fix.
- [ ] Layer rule (C1), size limits (C5), tokens only (C8), no hard-coded content (C7).
- [ ] Schema changes include a migration and regenerated types.
- [ ] No secrets, no new dependency without approval, no `any`.
- [ ] The diff was read in full by the author; the author can explain every line.
- [ ] The PR template is filled in, including security impact and screenshots for UI.
- [ ] Docs updated if behaviour, setup or extension steps changed (`CLAUDE.md`, README, editor guide, ADR).
- [ ] Checked on the preview deployment.

**Reviewer checklist:** Is the change within the task's scope? Is access control enforced on the server? Do frontend queries respect access? Are there tests for the new behaviour and the error paths? Does any secret or personal data reach logs or the client? Is the code in the right layer? Would a new teammate understand it?

---

## Appendix B — `CLAUDE.md` starter

```markdown
# Ashfall Wiki — instructions for AI assistants

## What this is
Public wiki for the Roblox FPS game "Ashfall Desert". Staff edit content in Payload CMS;
visitors only read. Design and templates live in code, never in the CMS.

## Stack (do not change without an ADR)
Next.js 16 App Router · React 19 · Payload CMS 3 · PostgreSQL (Neon) · Cloudflare R2 ·
TypeScript strict · Tailwind + CSS variables · Vitest · Playwright · pnpm

## Commands
pnpm dev · pnpm build · pnpm typecheck · pnpm lint · pnpm test · pnpm test:e2e
pnpm payload migrate:create <name> · pnpm payload generate:types · pnpm report:pending

## Layers (imports only point down)
app → components → lib/queries → collections/access → domain
- domain: pure functions, no Next/Payload imports, 100% tested
- lib/queries: the only place pages read data; always overrideAccess:false and draft:false
- components: typed props only, no fetching, no business logic, tokens only (no hex)

## Rules you must follow
- Never hardcode secrets; read them from src/shared/env.ts. Never print them.
- Never weaken access control. Every collection defines every access function explicitly.
- Never render CMS content with dangerouslySetInnerHTML.
- Schema changes need a migration and regenerated types. Never edit merged migrations.
- Missing data is null; hide null on the page. Never store derived values.
- No new dependencies unless the task says so.
- Touch only the files the task lists. Ask before going outside them.
- Bug fixes start with a failing test.

## How to work
1. Reply with a plan (files, functions, tests, risks) and wait for approval.
2. Make the smallest change that meets "Done when".
3. Run typecheck, lint and tests; report the results.
4. Summarise the diff in plain language, flagging anything security-related.

## Map
src/collections/<type>/{index,fields,access,hooks}.ts · src/access/roles.ts ·
src/domain/{damage,validation,pending}.ts · src/lib/queries/<type>.ts ·
src/components/{ui,templates} · tests/{unit,integration,e2e} · docs/{adr,design}
```

---

## Appendix C — Glossary (shared vocabulary for precise bug reports)

| Term | Meaning in this project |
|---|---|
| Frontend | What the visitor's browser shows: pages and components (L4–L5). |
| Backend | Server-side code: Payload, access control, hooks, database (L1–L3). |
| Database | PostgreSQL. Data that persists after the browser closes. |
| State | Data the screen remembers temporarily (for example the theme toggle or search input). Lost on reload unless saved. |
| API | The way code asks for data. Payload exposes a REST API at `/api` and a Local API used inside the server. |
| Authentication (authn) | Proving who you are (login). |
| Authorization (authz) | What you are allowed to do (roles, access functions). |
| Access function | A Payload function that returns allow/deny (or a query filter) for one operation. |
| Hook | Code that Payload runs before or after an operation (for example: block publishing, revalidate a page). |
| Draft / Published | Payload version states. Only published content is public. |
| Migration | A versioned script that changes the database schema. |
| Environment variable (env) | A setting outside the code, used for secrets and per-environment config. |
| Revalidation | Telling Next.js to rebuild a cached page after content changes. |
| Slug | The URL-safe identifier of a page (`/weapons/m4a1`). |
| Idempotent | Running it twice gives the same result as running it once. |
| Gate | A checklist that must pass before the next phase starts. |
| ADR | Architecture Decision Record: a short note explaining a technical decision and why. |

---

## Appendix D — References

Sources the team provided on vibe-coding risks:

- https://www.youtube.com/watch?v=dLlepKTL6PQ
- https://www.youtube.com/watch?v=n2EmL51cYDo
- https://www.youtube.com/watch?v=3c3G3Uv3JOI
- https://solutionsimpact.com/digital-skills/vibe-coding-limitations-risks/
- https://arnondora.in.th/when-i-use-ai-for-code-tips-for-vibe-coder/
- https://vibecodingthailand.com/blog/programming-basics-for-vibecoders
- https://www.facebook.com/borntodev/posts/1688233083304681/
- https://www.facebook.com/ArtificialThailand/posts/1451097900563077/
- https://www.facebook.com/contentshifu/videos/29897852216511820/

Technical references:

- Payload CMS documentation — https://payloadcms.com/docs
- Next.js documentation — https://nextjs.org/docs
- OWASP Top 10 — https://owasp.org/www-project-top-ten/
- OWASP Application Security Verification Standard — https://owasp.org/www-project-application-security-verification-standard/
