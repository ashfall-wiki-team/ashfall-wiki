<!-- One task ID per pull request. Title: type(P?.?): summary, e.g. feat(P1.4): add weapons collection -->

## Task

- Task ID: P?.?
- Issue: #
- Risk tier: 🟢 green / 🟡 yellow / 🔴 red <!-- 🔴 needs two reviewers, one of them the tech lead -->

## What and why

<!-- In your own words: what changes, and why. Not a copy of the AI's summary. -->

## How it was tested

<!-- Commands you ran, and the tests you added or changed. For a bug fix: the test that failed before the fix. -->

- [ ] `pnpm typecheck && pnpm lint && pnpm test` pass locally
- New or changed tests:

## Screenshots (UI changes)

<!-- Light and dark theme, and a narrow width (320 px) if the layout changes. Delete if no UI change. -->

## Security impact

<!-- Access, roles, publishing, env or secrets, uploads, migrations, headers. Write "none" if none. -->

## New dependencies

<!-- name@exact-version and why (maintenance, downloads, licence, size). Write "none" if none. -->

## Schema changes

<!-- Migration file and regenerated src/payload-types.ts. Write "none" if none. -->

## AI assistance

<!-- The prompt used (or a link to it) and which parts are AI-generated. -->

## Definition of Done (plan, Appendix A)

- [ ] Every "Done when" item of the task is verified
- [ ] `pnpm typecheck`, `pnpm lint` and `pnpm test` pass locally and in CI
- [ ] New behaviour has tests; a bug fix includes a test that failed before the fix
- [ ] Layer rules, size limits, tokens only, no hard-coded content
- [ ] Schema changes include a migration and regenerated types
- [ ] No secrets, no `any`, no new dependency without approval
- [ ] **I have read every AI-generated change in full and can explain each line**
- [ ] Docs updated if behaviour, setup or extension steps changed (`CLAUDE.md`, README, editor guide, ADR)
- [ ] Checked on the preview deployment (once preview deployments exist, P0.7)

<details>
<summary>Reviewer checklist</summary>

- Is the change within the task's scope?
- Is access control enforced on the server?
- Do frontend queries respect access (`overrideAccess: false`, `draft: false`)?
- Are there tests for the new behaviour and the error paths?
- Does any secret or personal data reach logs or the client?
- Is the code in the right layer?
- Would a new teammate understand it?

</details>
