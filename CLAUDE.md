# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Project

TheWriter is a Windows desktop writing app for novelists (Electron, React, TypeScript, `node:sqlite`): library of novels, manuscript and editor, story bible, plot planner, idea board, writing goals, export, music, English and Arabic, local backups. No accounts and no paid services of any kind; free network use only where a feature needs it (music links, update checks). The repository is public, so never commit anything personal; the owner approves and merges pull requests and owns release publication. The product is defined in `docs/superpowers/specs/2026-12-01-product-rebuild-design.md`; the older web app repositories are a reference for features only.

## Commands

Node 24 or newer and PowerShell 7 (`pwsh`).

```powershell
npm ci
npm run typecheck
npm test
npm test -- src/main/backup.test.ts
npm run test:e2e
npm run dev
npm run dev:headless
pwsh -NoProfile -File ./scripts/verify.ps1
pwsh -NoProfile -File ./scripts/audit-source.ps1
pwsh -NoProfile -File ./scripts/audit-commit-emails.ps1 -Range 'origin/main..HEAD'
```

`verify.ps1` is the acceptance gate: locked install, type check (the lint gate), unit tests, end-to-end test, a fresh Windows package and a check that it holds no database or environment files. A stale `artifacts/verification.json` is not evidence; re-run. Run one build, test or package at a time. If `npm ci` leaves Electron without its binary, run `node node_modules/electron/install.js`.

CI is paused (the owner's choice: nothing that involves payment or billing). `.github/workflows/build.yml` runs only when dispatched by hand; do not add the pull-request trigger back or dispatch it without the owner. Until then the gate is local: `verify.ps1`, the source audit and the commit-address audit.

The app version lives only in `package.json`.

## Architecture

- `src/shared`: types, modules, blueprints, templates, pure workspace layout functions, validation, IPC contract. Imports nothing from main, Electron or Node.
- `src/main`: window and security rules, `db/` (SQLite wrapper, forward-only migrations), backups, repositories, services, IPC handlers, startup sequence.
- `src/preload`: the only bridge; `window.writer` returns raw `IpcResult`, and the renderer unwraps it with `createApi`.
- `src/renderer`: React screens, stores, i18n (`en.json`, `ar.json` must keep identical keys), theme tokens.
- `e2e`: Playwright Electron test.

Design, plans and open follow-ups: `docs/superpowers/specs/`, `docs/superpowers/plans/`. Product vision: `docs/vision/`. Read the follow-ups file before planning new work: some items must be fixed before migration 002, manuscript autosave or any restore feature.

## Data safety

Data lives in the Electron user-data folder (`%APPDATA%\TheWriter`, and `TheWriter-dev` for unpackaged runs): `library.db`, `assets/`, `backups/`. Never create, migrate or modify a database when something is wrong. A backup is taken before every migration and the app does not migrate if it fails. All pending migrations run in one transaction with foreign key enforcement off, so a migration that deletes parent rows must delete the children itself. Migration versions run 1, 2, 3 without gaps, and the fixtures in `src/main/db/fixtures` are never edited. Database transactions and migrations are synchronous.

## Security

`contextIsolation` on, no `nodeIntegration`, sandboxed renderer, strict CSP (no injected styles or inline style attributes in production), locked navigation, single instance, no network traffic except the music players for saved links, and GitHub releases when the writer asks to check for or download an update. IPC arguments are untrusted. The UI shows translated messages chosen by error code, never raw main-process text.

## Testing

Vitest, colocated `*.test.ts(x)`; test output stays free of warnings. Test first.

Every launch by an agent is headless: `THEWRITER_HEADLESS=1` with `THEWRITER_USER_DATA` pointing at a temporary folder. Never show a window, never touch the real data folder.

## Working conventions

- A person verifies the interface, native dialogs and the installer. Do not run the installer or launch the owner's apps to test, and never kill their processes. A green `verify.ps1` does not close `manual-acceptance` issues; the owner closes them.
- No comments in any code, in any file.
- Commit identity: use the GitHub no-reply address (`git config user.email`), never a personal one. The commit-address audit fails otherwise.
- Never add a licence, dependency, package, service, API or tool that needs paying or is not free. Check the licence and pricing of every new or bumped dependency and report what you found.
- Dependencies use exact versions with a committed `package-lock.json`; change them deliberately and review the lock diff.
- Dependabot opens at most one grouped weekly PR each for npm and GitHub Actions. Read changelogs, check licences, run `verify.ps1`, keep Actions pinned by commit SHA with a version comment.
- Feature-sized work gets an issue first, assigned to the person you work for, and the PR links it (`Closes #N`, or `Refs #N` when work remains). A small bug or change may skip the issue. Every issue gets a type label (`bug`, `enhancement`, `chore`, `refactor`, `documentation`, `testing`) and, where it fits, an area label (`ux`, `performance`, `stability`, `security`, `accessibility`, `localization`, `themes`, `ci`, `dependencies`), plus `epic` or `manual-acceptance` when relevant. Create a new label if none fits.
- Work is delivered in stages (GitHub milestones, listed in the roadmap issue). One stage at a time; the owner tests once per stage, not once per issue.
- Start a stage with a `stage/<n>-<name>` branch from `main`. Each issue gets its own `feature/`, `fix/` or `chore/` branch from the stage branch and a pull request into the stage branch, assigned to the person you work for. Merge it yourself once `verify.ps1`, the source audit and the commit-address audit pass on its pushed commit. This permission covers stage branches only.
- Do not wait for approval between issues. Write a short design note for each issue and commit it with the work; ask the owner only when a decision is load-bearing.
- Every issue is proven by automated tests, written first: unit and component tests, plus an end-to-end step in `e2e/` for each behaviour a user can see. Test what a person would otherwise have to retest, so the owner's checklist stays short.
- Review: changes to migrations, backups, saving, security or startup get an independent review before their issue merges; every stage gets one review of the whole stage before handover.
- Stage handover: on the committed stage branch, merge in `main`, write `docs/testing/stage-<n>-<name>.md`, run `verify.ps1` and both audits, then `pwsh -NoProfile -File ./scripts/deliver-build.ps1 -Name stage-<n>-<name> -TestGuide <that file>`. It creates `outputs/Builds/TheWriter-<name>/` (with `HOW-TO-TEST.md`), a ZIP in `outputs/Archives/` and a setup file in `outputs/Installers/`. Never overwrite or delete earlier builds. `outputs/` is never committed. Open the pull request from the stage branch into `main` with a `Closes #N` line for every issue in the stage.
- The test guide is a short checklist of what only a person can judge or that matters most: look and feel, real writing flows, Arabic, anything automation cannot reach. Use the exact labels in the app and never ask for npm or developer tools.
- Tell the owner in chat the full path of the exe, the checklist with expected results, what automation covered, what is not covered and how to report. The owner replies with a pass or the failing step; fix, deliver a new build, and merge the stage into `main` only when the owner agrees. The next stage starts after that.
- Never push to `main` directly. Any pull request into `main` is merged only when the owner agrees. Say in every pull request what was not verified, and whether it touches the installer, packaging, migrations or backups. Delete merged branches (`gh pr merge --delete-branch`).
- For a reported bug: record build, steps, expected and actual; find the failing boundary; add a regression test; fix narrowly; run focused tests, then one full `verify.ps1`.
- Releases: publish only when the owner asks. Each fix or feature is an issue and ships in a new release: raise the version in `package.json`, merge, run `verify.ps1` on `main`, then `pwsh -NoProfile -File ./scripts/release.ps1 -Notes docs/releases/<version>.md -Publish`. A published release reaches installed copies. Installers are unsigned.
- Never commit real writing, databases, credentials, installers or built binaries. Never print or store tokens.
- Interface direction: show only what is needed by default and reveal the rest on demand; keep on-screen text short.
- Resolve routine implementation choices yourself; ask only when a decision is load-bearing.

## Collaboration

This file is shared and changes through pull requests. Keep it free of tokens, personal data and machine-specific paths. Each person works on their own issues and pull requests; read others' but do not edit, comment on, close or merge them.
