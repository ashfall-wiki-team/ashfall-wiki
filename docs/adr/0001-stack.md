# ADR-0001: Technology stack

- **Status:** Accepted
- **Date:** 2026-12-22
- **Deciders:** project team; tech lead to be named (open decision D2 in [`plan.md`](../plan.md))
- **Related tasks:** P0.2, P0.3, P0.4, P0.9

## Context

- **Product:** a public wiki for the Roblox FPS game "Ashfall Desert". Visitors only read. Staff
  (editor, reviewer, admin) create and edit everything in a CMS: structured game data (weapons
  with damage, magazine and recoil values, classes, maps, modes, achievements) plus articles and
  credits. Content is in Thai.
- **Workflow:** drafts, review before publishing, version history with diffs, restore, trash, and
  role-based permissions enforced on the server.
- **Design:** the layout and templates come from a Figma file and live in code. They are never
  edited through the CMS.
- **Team:** a small student team with mixed experience. Heavy use of AI coding assistants is
  expected, so the stack must be mainstream, typed, and easy to keep consistent with written rules.
- **Budget:** free tiers during development. Content and page types will grow after launch.

## Options considered

### Option A: Payload CMS inside Next.js (TypeScript, PostgreSQL)

- Pros: one application and one deployment. Schemas, access control and hooks are TypeScript
  code that can be tested. Generated types. Built-in drafts, versions, trash, diffs and an admin
  UI. The Local API avoids HTTP calls between the site and the CMS. Postgres support through
  official adapters. Very well known to AI coding tools, because it is plain Next.js and TypeScript.
- Cons: Payload releases often, and versions are coupled to Next.js (Next.js 16 needs Payload
  3.73 or later). The Local API bypasses access control unless told otherwise. No general request
  rate limiter. Payload Cloud is not used, so we run the hosting ourselves.

### Option B: Strapi with a separate frontend

- Pros: mature headless CMS with a content-type builder and roles. Large community.
- Cons: a second service to deploy, secure and pay for. Content types are often built in the UI
  and stored as JSON, which is harder to review in pull requests. Typing the frontend needs extra
  tooling. Drafts and review need configuration or paid features, depending on the version.

### Option C: MediaWiki

- Pros: the classic wiki engine, familiar to game-wiki readers. Strong history and diff tools.
- Cons: PHP stack the team does not know. Content is free-form wikitext, so typed stats and
  validated numbers need extensions (Semantic MediaWiki, Cargo). Permissions are page-based and
  designed for open editing, while we need staff-only editing with review. Design lives in skins.
  Hard to keep consistent with an AI-assisted TypeScript workflow.

### Option D: Wiki.js

- Pros: modern Node.js wiki, Markdown pages, good search, simple to host.
- Cons: built for documentation pages, not structured records. No real field-level data model,
  validation or computed values (shots-to-kill). Limited editorial workflow (draft → review →
  publish) and limited control over design in code.

### Option E: WordPress (with custom fields)

- Pros: very well known, many hosts, plugins for almost everything.
- Cons: PHP. Structured data depends on plugins (ACF and others). A large plugin and security
  surface. Themes and page builders blur the "design only in code" rule. Typed, tested access
  control is hard to guarantee.

### Option F: Hosted headless CMS (Sanity, Contentful)

- Pros: fast to start, no CMS hosting, polished editors, good APIs.
- Cons: seat, usage and API limits on free plans. Content lives outside our database, with vendor
  lock-in and export work. Roles and review workflows are limited or paid on lower tiers. Access
  rules are vendor configuration, not code we can test in CI.

## Decision

**Option A: Payload CMS running inside a Next.js App Router application, with PostgreSQL.**

Versions installed today, pinned exactly in `package.json`:

| Concern | Choice | Version |
|---|---|---|
| Runtime | Node.js | 26.15.1 (`.nvmrc`, `engines`) |
| Package manager | pnpm | 11.29.1 (`packageManager`) |
| Language | TypeScript, `strict` | 5.7.3 |
| Web framework | Next.js (App Router) | 16.4.6 |
| UI library | React / React DOM | 19.2.9 |
| CMS | `payload`, `@payloadcms/next`, `@payloadcms/ui` | 3.97.0 |
| Database adapter | `@payloadcms/db-postgres` | 3.97.0 |
| Rich text | `@payloadcms/richtext-lexical` | 3.97.0 |
| Database | PostgreSQL | 17 locally (`postgres:17-alpine`); Neon for preview and production |
| Env validation | zod | 4.6.7 |
| Image processing | sharp | 0.35.4 |
| Lint | ESLint, eslint-config-next, eslint-plugin-boundaries | 9.39.5, 16.4.6, 7.4.5 |
| Formatting | Prettier | 3.10.3 |
| Unit and integration tests | Vitest | 4.0.18 |
| End-to-end tests | Playwright | 1.63.0 |
| Git hooks | Husky, lint-staged, commitlint | 9.1.7, 17.7.1, 21.3.0 |
| Secret scanning | gitleaks (binary) | 8.30.1 |

Chosen but not installed yet. Each arrives with its task, as an exact version, through a reviewed
pull request:

| Concern | Choice | Task |
|---|---|---|
| Styling | Tailwind CSS v4 (CSS-first, `@theme`) with CSS variables from Figma tokens | P3.1 |
| Font | Anuphan through `next/font` | P3.2 |
| Media storage | Cloudflare R2 through `@payloadcms/storage-s3` | P1.3 |
| Hosting | Vercel (Hobby for development; Pro if commercial, decision D1) | P0.5, P0.7 |
| Hosted database | Neon PostgreSQL (`main` and `preview` branches) | P0.5 |
| Errors and logs | Sentry, pino | P0.8 |
| CI | GitHub Actions | P0.6 |
| Search | Postgres substring search behind a `SearchProvider` interface (Meilisearch later if needed) | P5.1 |

## Consequences

**What we gain**

- One TypeScript codebase for the site and the CMS, one deployment, and one place to review
  changes.
- Content schemas, access functions and hooks are code, so the access matrix can be tested in CI
  (plan T3) and reviewed line by line.
- Generated types (`src/payload-types.ts`) keep the frontend in step with the schema.
- Drafts, versions, diffs and trash come built in. The review step is a small addition
  (plan P1.8).
- Mainstream tools that AI assistants handle well. Combined with `CLAUDE.md` and the lint rules,
  this keeps generated code consistent.

**What we accept**

- **The Local API bypasses access control by default.** Every frontend query must pass
  `overrideAccess: false` and `draft: false` (rule S5), proven by tests.
- **Payload's fast release pace and its coupling to Next.js versions.** We pin exact versions and
  upgrade only through dedicated pull requests with full CI (risk R5).
- **No built-in request rate limiting.** Login lockout comes from Payload (P1.1), and IP-based
  limits are decided in P5.4 with an ADR.
- **We operate hosting ourselves.** Vercel and Neon free tiers have limits (risk R6), and
  commercial use needs Vercel Pro (decision D1).
- **A JavaScript wiki engine is not a classic wiki.** There is no public editing or wikitext;
  this matches the scope.

**Revisit when**

- Payload stops supporting PostgreSQL or the Next.js version we need, or a major upgrade changes
  access-control semantics in a way our tests cannot cover.
- Free-tier limits are reached and the paid cost is out of budget.
- The scope changes to public editing or community contributions, where a classic wiki engine fits
  better.
- Hosting moves away from Vercel. Revisit the Next.js deployment model and the `NODE_ENV` check
  (plan P6.4).
