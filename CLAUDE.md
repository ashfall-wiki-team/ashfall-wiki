# CLAUDE.md — Ashfall Wiki

Instructions for AI coding assistants working in this repository. Read this file fully before every task.
The full plan is in `docs/plan.md`. Architecture is in `docs/architecture.md`. Decisions are in `docs/adr/`.

## 1. Project

Public wiki for the Roblox FPS game "Ashfall Desert" (ทะเลทรายแอชฟอลล์).

- The game has Team Blue vs Red, 10 per side, on the map DESERT OUTPOST with capture points A/B/C.
- Classes: Assault, Medic, Assassin, Sniper, Tank.
- Modes: main mode, zombie survival, shooting range.
- Economy: money and XP buy weapons and classes.
- Achievements: one list page grouped by category (condition + reward per row). No detail pages. The data is still pending.

Who can do what:

- **Visitors** read published content only. There are no public accounts.
- **Staff** (editor, reviewer, admin) edit all content in Payload CMS at `/admin`.
- **Design, layout and templates live in code.** They are never editable from the CMS.

Content is in Thai. Code, comments, commits and technical docs are in English.

## 2. Stack (do not change without an ADR)

Next.js 16 (App Router) · React 19 · Payload CMS 3 · PostgreSQL on Neon · Cloudflare R2 (media) ·
TypeScript `strict` · Tailwind CSS v4 (CSS-first, tokens via `@theme`) + CSS variables · Vitest · Playwright · pnpm · GitHub Actions · Vercel · Sentry

- Node: the newest Active LTS that both Next.js and Payload list in `engines` (26 if supported, otherwise 24), pinned in `.nvmrc`.
- Local database: PostgreSQL 17 in Docker (`docker compose up -d`), bound to 127.0.0.1. Never connect to Neon from a dev machine.

## 3. Commands

```bash
pnpm dev                              # local site + /admin
pnpm build                            # production build
pnpm typecheck                        # tsc --noEmit
pnpm lint                             # eslint (includes layer boundaries)
pnpm test                             # unit + integration (Vitest)
pnpm test:server                      # production server output (run pnpm build first)
pnpm test:e2e                         # Playwright
pnpm payload migrate:create <name>    # after any schema change
pnpm payload migrate                  # apply migrations (local only; never run against preview/prod yourself)
pnpm payload generate:types           # after any schema change; commit the result
pnpm import:wiki --dry-run            # import source wiki data (always dry-run first)
pnpm report:pending                   # list fields still waiting for data
```

Before saying a task is done, run: `pnpm typecheck && pnpm lint && pnpm test`, and report the results.

## 4. Architecture: layers (imports only point down)

```
L5  src/app/            routes, pages, layouts — thin, no logic
L4  src/components/     UI only — typed props, no fetching, no business logic
L3  src/lib/queries/    the ONLY place pages read data
    src/lib/search/     SearchProvider interface + implementation
L2  src/collections/    Payload schemas, access, hooks
    src/globals/        damageRules, site
    src/access/         shared access helpers
L1  src/domain/         pure game logic — no Next.js, no Payload, no I/O
L0  src/shared/         env.ts, logger.ts, messages.th.ts — any layer may import it;
                        it imports nothing else from src/ and holds no business logic
```

A lower layer must never import a higher one. Lint fails the build if it does.
`src/payload.config.ts` may import L2 and `shared/`. `scripts/` may import `domain/`, `shared/` and the Payload config.

## 5. Folder map

```
src/collections/<type>/   index.ts (config) · fields.ts · access.ts · hooks.ts
                          types: users, media, weapons, classes, maps, modes, achievements, articles, credits
src/globals/              damageRules.ts (hit-zone multipliers) · site.ts (nav, footer, announcement)
src/access/roles.ts       isAdmin · isReviewerOrAdmin · isStaff · publishedOrStaff
src/domain/               damage.ts · validation.ts · pending.ts
src/lib/queries/<type>.ts published-only reads
src/shared/env.ts         zod-validated environment — the only place that reads process.env
src/shared/env.schema.ts  pure env schema and parseEnv (no process.env), imported by tests
src/shared/logger.ts      pino logger · src/shared/messages.th.ts  UI labels
src/shared/create-logger.ts  pure logger factory: key redaction, secret scrubbing, error reduction
src/shared/scrub-console.ts  console wrapper: formats, then scrubs; production errors lose their message
src/shared/sanitize-error-args.ts  reduces errors in console arguments to name, code, digest and frames
src/instrumentation.ts    Next.js startup hook, installs the console wrapper; reads only NEXT_RUNTIME
src/lib/health/           check.ts (pure, timeout) · index.ts (database probe for /api/health)
src/components/ui/        Button, Chip, InfoBox, InfoRow, Table, Callout, Card …
src/components/templates/ EntityTemplate, HubTemplate, ArticleTemplate
src/styles/tokens.css     design tokens from Figma (light on :root, dark on [data-theme="dark"])
src/migrations/           generated, committed, never edited after merge
src/payload-types.ts      generated, committed
scripts/                  import-wiki.ts · report-pending.ts
tests/                    unit/ · integration/ · server/ · e2e/
docs/                     plan.md · architecture.md · environment.md · adr/ · design/ (Figma PNGs) · runbook.md
.github/                  pull_request_template.md · ISSUE_TEMPLATE/ (task, bug) · workflows/ (P0.6)
```

## 6. Security rules (never break these)

1. **No secrets in code, logs, tests, commits or chat.** Read config only through `src/shared/env.ts`. Never use `NEXT_PUBLIC_` for a secret. Never print env values. If you see a secret anywhere, stop and tell the human.
2. **Authorization is on the server.** Hiding a UI element is not access control.
3. **Deny by default.** Every collection and global defines every access function explicitly (`read`, `create`, `update`, `delete`, plus field-level access where needed). Use the helpers in `src/access/roles.ts`.
4. **The Payload Local API bypasses access control by default.** Every frontend query must pass `overrideAccess: false` and `draft: false`:
   ```ts
   await payload.find({
     collection: 'weapons',
     where: { slug: { equals: slug } },
     draft: false,
     overrideAccess: false,
     depth: 1,
     limit: 1,
   })
   ```
5. **Roles:** only admins can create users or change `role`. Nobody can change their own role. Public sign-up is disabled.
6. **Publishing:** only reviewers and admins can publish or unpublish. Editors save drafts and submit for review.
7. **Uploads:** only png, jpeg, webp and avif. No SVG. `alt` is required. A size limit applies.
8. **Never render CMS content with `dangerouslySetInnerHTML`.** Rich text goes through the Lexical serializer.
9. **Do not add dependencies** unless the task says so. If you think one is needed, propose it and wait.
10. **Never run** deploys, migrations against preview/production, `git push --force` or destructive commands. Humans do these by following `docs/runbook.md`.
11. When a command can print environment values (failing tests, driver errors, stack traces), write its output to a file and check it by machine before showing any of it.

Access matrix. This is the full matrix from `docs/plan.md` §3.6, and the plan is the source of truth if they ever differ. Every cell has a test in `tests/integration/access-matrix.test.ts`.

| Action | Anonymous | Editor | Reviewer | Admin |
|---|---|---|---|---|
| Read published content | ✓ | ✓ | ✓ | ✓ |
| Read drafts/versions | ✗ | ✓ | ✓ | ✓ |
| Create/update drafts | ✗ | ✓ | ✓ | ✓ |
| Publish/unpublish | ✗ | ✗ | ✓ | ✓ |
| Trash a never-published item | ✗ | ✓ | ✓ | ✓ |
| Trash a published item | ✗ | ✗ | ✓ | ✓ |
| Restore from trash (returns as unpublished draft) | ✗ | ✗ | ✓ | ✓ |
| Delete permanently | ✗ | ✗ | ✗ | ✓ |
| Read media | ✓ | ✓ | ✓ | ✓ |
| Upload/edit media | ✗ | ✓ | ✓ | ✓ |
| Trash media | ✗ | ✗ | ✓ | ✓ |
| Edit globals | ✗ | ✗ | ✗ | ✓ |
| Read users: own account | — | ✓ | ✓ | ✓ |
| Read users: others' displayName and role | ✗ | ✓ | ✓ | ✓ |
| Read users: others' email | ✗ | ✗ | ✗ | ✓ |
| Create users / change roles | ✗ | ✗ | ✗ | ✓ |
| Change own role | ✗ | ✗ | ✗ | ✗ |
| Sign up publicly | ✗ | — | — | — |
| Open /admin | ✗ (redirect to login) | ✓ | ✓ | ✓ |

Status fields: `_status` (Payload: draft/published) decides what is live. `reviewStatus` (editing/in_review/changes_requested) only describes the pending draft and is reset to `editing` on publish. Anonymous reads also exclude trashed documents explicitly (`deletedAt` does not exist), on top of Payload's default.

If a change touches access, roles, publishing, uploads, env or migrations, update the access tests in the same change and flag it clearly in your summary.

## 7. Data rules

- **Missing data is `null`.** Never use a magic string, `0` or `"-"`. Pages hide `null` fields. The importer converts the source marker `รอข้อมูล` to `null`.
- **Never store derived values.** Head/limb damage and shots-to-kill are computed in `src/domain`:
  - `damageForZone(base, zone, rules)` = base × the zone multiplier from `damageRules`, **no rounding** (24 × 2.7 = 64.8).
  - `shotsToKill(hp, damage)` = `Math.ceil(hp / damage - 1e-9)`. The epsilon stops float noise from adding a shot. For example, M4A1 body shots on Tank: `ceil(150 / 24)` = 7.
  - Pages display damage with at most one decimal.
- **Recoil uses a 0–6 scale for every weapon.**
- **Validation rules live in `src/domain/validation.ts`.** The collections and the importer both use them; never duplicate them.
- **Slugs are unique and stable.**
- **Schema changes:** edit `fields.ts` → `migrate:create` → `generate:types` → commit all three. Never edit a merged migration.

## 8. Code rules

- TypeScript strict. No `any`. No `@ts-ignore` without a comment explaining why.
- One responsibility per component, about 150 lines max. Any file: about 250 lines max. Markup repeated twice becomes a component.
- Components receive ready-to-render props. Computation goes in `domain`; fetching goes in `lib/queries`.
- No hard-coded content in components. UI labels come from the messages file; everything else comes from the CMS.
- Styling uses tokens only (CSS variables / Tailwind theme). No hex colours in components.
- Server Components by default. Add `'use client'` only for interactivity.
- Internal links use `<Link>`. Imports use the `@/` alias.
- Don't swallow errors: catch only to add context or recover, and log with `logger` (never log tokens, passwords or emails).
- Comments explain why, not what. No commented-out code. A TODO must carry a task ID: `// TODO(P4.2): …`.
- Comments must stay neutral: no names, dates, chat references or step numbers other than task IDs.

## 9. Tests

- `src/domain` has 100% unit-test coverage.
- `tests/unit/fixtures/shots-to-kill.json` is the golden table. Never edit it to make a test pass; report the mismatch instead.
- Integration tests use a real test Postgres and the Local API with `overrideAccess: false`, acting as each role.
- **Every bug fix starts with a failing test** at the lowest layer that shows the bug.
- Tests seed their own data. They never touch preview or production.

## 10. How to work on a task

Every task has an ID such as `P1.4` (see `docs/plan.md`). Work on one task at a time.

1. **Plan first.** Reply with: the files you will change, the functions you will add, the tests you will write, and the risks. Then **wait for approval**.
2. **Stay in scope.** Touch only the files the task lists. Ask before going outside them.
3. **Make the smallest change** that meets the task's "Done when".
4. **Verify:** run typecheck, lint and tests, and report the results honestly, including failures.
5. **Summarise** the diff in plain language. Flag anything about security, schema, dependencies or behaviour changes.

Stop and ask instead of guessing when:

- the task is unclear, or conflicts with this file or the plan;
- a fix has failed twice;
- you need a new dependency, a schema change the task didn't mention, or files outside scope;
- you would need to weaken a rule in section 6.

Branches and pull requests:

- Work on a branch named after the task, such as `p0.6-ci`, created from an up-to-date `main`. Never commit to `main`.
- Commit there and push the branch. The human opens and merges the pull request.
- Never push to `main`, merge or approve a pull request, or change repository settings.

Commit format: `type(TaskID): summary`, for example `feat(P1.4): add weapons collection` or `fix(P3.5): hide null stats in infobox`.

### Risk tiers

| Tier | Examples | What you may do |
|---|---|---|
| 🟢 Green | UI from tokens, tests, docs, refactors covered by tests | Implement after plan approval |
| 🟡 Yellow | Fields, queries, templates, hooks without security impact, search | Implement after plan approval; add tests for every new behaviour |
| 🔴 Red | Auth, roles, access, publishing rules, migrations, env, uploads, CSP, deploy config, data deletion | Propose and explain only; the human writes or approves line by line |

## 11. Debugging

Find the layer before changing code:

| Symptom | Layer | Check first |
|---|---|---|
| Wrong computed number | L1 domain | Unit test with the same inputs; `damageRules` values |
| In the admin but not on the page | L3 query / L2 access | Published? `draft`, `overrideAccess`, `depth`, field `read` access |
| Old content after publishing | Revalidation hook | `afterChange` log; the paths/tags that were revalidated |
| Staff get "forbidden" or an empty list | L2 access | The access-matrix test for that role and action |
| Wrong colours or layout in one theme | L4 / tokens | Token values; hard-coded colours |
| Works locally, fails on preview | Environment | Env validation error at startup; migrations applied |
| Build fails after a schema change | Migrations/types | Missing migration; `generate:types` diff |
| Broken images | Media/R2 | R2 URL; `next.config` remote patterns; MIME allow-list |

Don't edit the frontend and the backend back and forth on a guess. Reproduce the bug, find the layer, write a failing test, fix only that layer.

## 12. Definition of Done

- [ ] The task's "Done when" items are verified.
- [ ] Typecheck, lint and tests pass.
- [ ] New behaviour has tests; bug fixes have a test that failed before the fix.
- [ ] Layers, size limits, tokens-only and no hard-coded content are respected.
- [ ] Schema changes include the migration and regenerated types.
- [ ] No secrets, no `any`, no unapproved dependencies.
- [ ] Docs updated if setup, behaviour or extension steps changed (including this file's folder map).
