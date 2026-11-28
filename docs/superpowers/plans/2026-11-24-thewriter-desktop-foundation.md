# TheWriter Desktop — Plan 1: Foundation, Projects and Workspace Shell

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Windows desktop app that installs, opens a Library, creates Novel or Blank projects, and shows a customizable modular workspace (placeholder module screens), with a safe local database, backups, English/Arabic and light/dark themes.

**Architecture:** Electron main process owns a `node:sqlite` database behind repositories and services; the renderer (React + TypeScript) only talks to it through a typed, validated IPC bridge. Blueprints, modules, entity types and layouts are data in `src/shared`, with pure functions for all layout edits.

**Tech Stack:** Electron 45.4.1 (Node 24.22.3), electron-vite 6.0.0, Vite 8.3.8, `@vitejs/plugin-react` 6.3.0, React 19.3.1, TypeScript 7.0.2 (if a tool rejects it, pin the newest 6.x), Vitest 5.1.1, jsdom 31.0.1, `@testing-library/react` 16.3.3, `@testing-library/user-event` 14.6.13, `@testing-library/jest-dom` 8.0.0, zustand 5.1.0, i18next 27.2.7, react-i18next 18.0.3, react-router 8.5.3, lucide-react 1.79.0, electron-builder 26.18.0, `@playwright/test` 1.65.1, `@types/node` 24.x.

**Spec:** `docs/superpowers/specs/2026-11-24-thewriter-desktop-design.md` (this plan implements its build-order steps 1 and 2). Read it first.

**Plan series:** Plan 1 (this) = spec steps 1–2. Plans 2–5 (manuscript and editor; items, links, notes, search; fiction modules; dashboard, stats, tasks, assets, history, export, archives) are written after this one lands, because their interfaces depend on the real code.

## Global Constraints

- Windows 10/11 first; single user, no login; data under the Electron user-data folder: `library.db`, `assets/`, `backups/`.
- No network traffic of any kind. No remote content.
- `contextIsolation` on, `nodeIntegration` off, renderer sandboxed, strict CSP, navigation locked, single-instance lock.
- SQLite via `node:sqlite` only; WAL mode and `foreign_keys=ON` on every connection; forward-only versioned migrations.
- Backups: last seven daily plus one before every migration.
- English and Arabic; UI `dir` follows the language; routing is react-router `MemoryRouter` (never `BrowserRouter`).
- No comments in any code, in any file.
- Repository is a new git repo at `THE_WRITER_DESKTOP/` (sibling of the two web-app folders). All paths below are relative to it. Commit steps commit in that repo.
- Tests are colocated as `*.test.ts(x)`; `npm test` runs `vitest run`.

## Decisions made in this plan (not in the spec)

- Built-in layout templates live in code; the `layout_templates` table stores only user templates. Built-ins: "Full Novel", "Minimal Writing" (Manuscript, Notes), "Blank".
- Every module is renamable (label override); the spec's "where applicable" is dropped.
- Backup retention: 7 daily, 5 pre-migration, 10 manual.
- Language defaults to Arabic when the OS locale starts with `ar`, else English; theme defaults to `system`.
- IDs are `crypto.randomUUID()` strings; timestamps are ISO-8601 UTC strings.
- Entity type `fields` are seeded empty here; the fiction plan adds field schemas with a migration.

## Review Focus

1. **Unicode titles and paths.** Arabic, emoji, and whitespace-only project titles, and a data folder whose path contains Arabic characters and spaces. Expected: whitespace-only is rejected, Arabic and emoji round-trip exactly, the database opens and persists in such a path. (Tests in Tasks 2, 4, 5.)
2. **Newer-schema or corrupt database.** A user downgrades the app, or `library.db` is damaged. Expected: the app refuses to run migrations, leaves the file untouched, and shows an error naming the backups folder instead of crashing or "fixing" data. (Tasks 2 and 7.)
3. **Stale or corrupt saved layout.** A stored layout names a module that no longer exists, repeats a module, references a missing group, or is invalid JSON. Expected: the workspace still opens with the bad parts dropped, or falls back to the blueprint default. (Tasks 4 and 5.)
4. **Backups that cannot be written.** Backup folder read-only, disk full, or file locked. Expected: the app starts normally, reports a non-blocking warning, never throws from startup. (Tasks 3 and 7.)
5. **Deleting the open project or the last project.** Expected: related rows disappear, the user lands on the Library, and an empty Library shows the create prompt. (Tasks 5, 9 and 10.)

---

### Task 1: Repo scaffold and secure shell

**Files:**
- Create: `package.json`, `electron.vite.config.ts`, `tsconfig.json`, `tsconfig.node.json`, `tsconfig.web.json`, `vitest.config.ts`, `.gitignore`
- Create: `src/main/index.ts`, `src/main/window.ts`, `src/main/security.ts`, `src/preload/index.ts`
- Create: `src/renderer/index.html`, `src/renderer/src/main.tsx`, `src/renderer/src/App.tsx`, `src/renderer/src/test-setup.ts`
- Test: `src/main/security.test.ts`

**Interfaces:**
- Produces (`src/main/security.ts`):
  - `SECURE_WEB_PREFERENCES: { contextIsolation: true; nodeIntegration: false; sandbox: true; webSecurity: true; allowRunningInsecureContent: false }`
  - `buildCsp(opts: { dev: boolean }): string`
  - `isNavigationAllowed(targetUrl: string, appUrl: string): boolean`
- Produces: path aliases `@shared/*` → `src/shared/*` in Vite, Vitest and tsconfig; scripts `dev`, `build`, `typecheck`, `test`, `test:e2e`, `package`.
- Produces: Vitest config with two projects: `node` environment for `src/main/**` and `src/shared/**`; `jsdom` for `src/renderer/**` (setup file `test-setup.ts` loads `@testing-library/jest-dom`).

- [ ] **Step 1: Initialise** `git init` in `THE_WRITER_DESKTOP/`, write `package.json` (`"main": "./out/main/index.js"`, `"engines": { "node": ">=24" }`) with the pinned versions above, run `npm install`.
- [ ] **Step 2: Write the failing test** `security.test.ts`:
  - `SECURE_WEB_PREFERENCES` equals the exact object above.
  - `buildCsp({dev:false})` contains `default-src 'self'` and `connect-src 'self'`, and contains neither `http:` nor `https:` nor `'unsafe-eval'`; `buildCsp({dev:true})` additionally allows `ws://localhost:*`.
  - `isNavigationAllowed('http://localhost:5173/x','http://localhost:5173/')` is true; `'https://example.com'`, `'javascript:alert(1)'`, `'data:text/html,hi'` are false.
  - With `appUrl='file:///C:/app/out/renderer/index.html'`: `'file:///C:/app/out/renderer/other.html'` is true, `'file:///C:/Windows/win.ini'` is false.
- [ ] **Step 3: Run** `npm test -- src/main/security.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 4: Implement** `security.ts`. `window.ts` exports `createMainWindow(): BrowserWindow` using `SECURE_WEB_PREFERENCES` and `preload`, denies `window.open`, blocks `will-navigate` unless `isNavigationAllowed`, and installs CSP through `session.webRequest.onHeadersReceived` using `buildCsp({ dev: !app.isPackaged })`.
- [ ] **Step 5: Implement** `src/main/index.ts`: `app.requestSingleInstanceLock()`; if the lock is not obtained call `app.quit()`; on `second-instance` restore and focus the existing window; create the window on `ready`. Renderer shows `<h1>TheWriter</h1>`.
- [ ] **Step 6: Run** `npm test -- src/main/security.test.ts` (PASS), then `npm run typecheck` (no errors), then `npm run dev` and confirm a window titled TheWriter opens.
- [ ] **Step 7: Commit** `chore: scaffold electron app with secure window`.

### Task 2: SQLite wrapper and migration runner

**Files:**
- Create: `src/main/db/db.ts`, `src/main/db/migrate.ts`
- Test: `src/main/db/db.test.ts`, `src/main/db/migrate.test.ts`

**Interfaces:**
- Produces (`db.ts`):
  - `type SqlParam = string | number | bigint | null | Uint8Array`
  - `interface Db { readonly file: string; exec(sql: string): void; run(sql: string, ...p: SqlParam[]): { changes: number; lastInsertRowid: number | bigint }; get<T>(sql: string, ...p: SqlParam[]): T | undefined; all<T>(sql: string, ...p: SqlParam[]): T[]; transaction<T>(fn: () => T): T; backupTo(file: string): Promise<void>; close(): void }`
  - `openDatabase(file: string): Db` (creates the parent folder; sets `journal_mode=WAL`, `foreign_keys=ON`, `busy_timeout=5000`).
  - `class DatabaseOpenError extends Error`
- Produces (`migrate.ts`):
  - `interface Migration { version: number; name: string; up(db: Db): void }`
  - `class NewerSchemaError extends Error { found: number; supported: number }`
  - `currentVersion(db: Db): number`; `pendingMigrations(db: Db, all: Migration[]): Migration[]`
  - `runMigrations(db: Db, all: Migration[], hooks?: { beforeMigrate?(info: { from: number; to: number }): Promise<void> }): Promise<{ from: number; to: number }>`

- [ ] **Step 1: Write failing tests.**
  - `db.test.ts`: `openDatabase` on a temp path inside a folder named `مجلد اختبار` (Arabic, with a space) creates the file; `PRAGMA journal_mode` returns `wal`; `PRAGMA foreign_keys` returns 1; inserting then reading `'مرحبا 😀'` round-trips; a throwing `transaction` rolls back (row absent); a nested `transaction` inside `transaction` works and an inner throw rolls back only the inner work; `backupTo` writes a file that opens and contains the row; opening a file containing random bytes throws `DatabaseOpenError`.
  - `migrate.test.ts`: `runMigrations` on an empty db applies versions 1,2,3 in order and `currentVersion` is 3; running again is a no-op returning `{from:3,to:3}`; a migration that throws leaves `currentVersion` at the previous version and its changes absent; `beforeMigrate` is awaited with `{from:0,to:3}` only when something is pending; a db recorded at version 5 with migrations up to 3 throws `NewerSchemaError` (`found 5`, `supported 3`) and runs nothing.
- [ ] **Step 2: Run** `npm test -- src/main/db`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement** `db.ts` over `DatabaseSync` (`backupTo` uses the exported `backup` function from `node:sqlite`; nested `transaction` uses savepoints). Verify the main bundle externalises `node:sqlite`: run `npm run build`; if the bundler tries to bundle it, add `node:sqlite` to `build.rollupOptions.external` for the main target in `electron.vite.config.ts`.
- [ ] **Step 4: Implement** `migrate.ts` with a `schema_migrations(version INTEGER PRIMARY KEY, name TEXT, applied_at TEXT)` table; each migration runs in its own transaction together with its version row.
- [ ] **Step 5: Run** `npm test -- src/main/db`. Expected: PASS.
- [ ] **Step 6: Commit** `feat: sqlite wrapper and migration runner`.

### Task 3: Core schema, data paths and backups

**Files:**
- Create: `src/main/paths.ts`, `src/main/db/migrations/001-core.ts`, `src/main/db/migrations/index.ts`, `src/main/backup.ts`
- Test: `src/main/paths.test.ts`, `src/main/db/migrations/migrations.test.ts`, `src/main/backup.test.ts`

**Interfaces:**
- Consumes: `Db`, `Migration`, `runMigrations` (Task 2).
- Produces:
  - `resolveDataPaths(userDataDir: string): { root: string; dbFile: string; assetsDir: string; backupsDir: string }`; `getUserDataDir(electronUserData: string, env: NodeJS.ProcessEnv): string` (returns `env.THEWRITER_USER_DATA` when set).
  - `MIGRATIONS: Migration[]` (version 1 = `core`).
  - Tables (version 1): `projects(id TEXT PK, title TEXT NOT NULL, blueprint_id TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT 'en', settings TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`; `entity_types(project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE, key TEXT NOT NULL, label_key TEXT NOT NULL, icon TEXT NOT NULL, parent_key TEXT, fields TEXT NOT NULL DEFAULT '[]', PRIMARY KEY(project_id,key))`; `workspaces(project_id TEXT PK REFERENCES projects(id) ON DELETE CASCADE, layout TEXT NOT NULL, updated_at TEXT NOT NULL)`; `layout_templates(id TEXT PK, name TEXT NOT NULL, layout TEXT NOT NULL, created_at TEXT NOT NULL)`; `settings(key TEXT PK, value TEXT NOT NULL)`.
  - `type BackupResult = { ok: true; file: string } | { ok: false; error: string }`
  - `interface BackupInfo { file: string; kind: 'daily' | 'premigrate' | 'manual'; createdAt: string; sizeBytes: number }`
  - `createBackup(db: Db, dir: string, kind: BackupInfo['kind'], now: Date, label?: string): Promise<BackupResult>` (never throws). Names: `daily-YYYY-MM-DD.db` (local date), `premigrate-v{from}-to-v{to}-{timestamp}.db`, `manual-{timestamp}.db`.
  - `ensureDailyBackup(db: Db, dir: string, now: Date): Promise<BackupResult | { ok: true; skipped: true }>`
  - `preMigrationBackup(db: Db, dir: string, info: { from: number; to: number }, now: Date): Promise<BackupResult>`
  - `pruneBackups(dir: string): void` (keeps newest 7 daily, 5 pre-migration, 10 manual)
  - `listBackups(dir: string): BackupInfo[]` (newest first)

- [ ] **Step 1: Write failing tests.**
  - `paths.test.ts`: `resolveDataPaths('C:/Users/x/AppData/Roaming/TheWriter')` returns `library.db`, `assets`, `backups` under it; `getUserDataDir('a', {THEWRITER_USER_DATA:'b'})` is `'b'`, and `'a'` when unset.
  - `migrations.test.ts`: after `runMigrations(db, MIGRATIONS)`, all five tables exist; deleting a `projects` row cascades to its `entity_types` and `workspaces` rows (foreign keys enforced); inserting an `entity_types` row for a missing project fails.
  - `backup.test.ts`: `ensureDailyBackup` creates `daily-2026-11-24.db` once and returns `{skipped:true}` on the second call the same local day; a created backup opens as a database containing the source rows; with 9 daily files present `pruneBackups` leaves the newest 7; `createBackup` into a path that cannot be created (a file used as the folder) returns `{ok:false}` and does not throw; `preMigrationBackup` produces `premigrate-v1-to-v2-*.db`.
- [ ] **Step 2: Run** `npm test -- src/main/paths.test.ts src/main/db/migrations src/main/backup.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the modules to match the Interfaces block exactly (`createBackup` uses `db.backupTo`, creates the folder with `recursive`, and catches every error into `{ok:false, error}`).
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat: core schema, data paths and rolling backups`.

### Task 4: Shared domain model and pure layout functions

**Files:**
- Create: `src/shared/types.ts`, `src/shared/modules.ts`, `src/shared/entityTypes.ts`, `src/shared/blueprints.ts`, `src/shared/templates.ts`, `src/shared/workspace.ts`, `src/shared/validation.ts`
- Test: `src/shared/workspace.test.ts`, `src/shared/blueprints.test.ts`, `src/shared/validation.test.ts`

**Interfaces:**
- Produces (`types.ts`): `Language = 'en' | 'ar'`; `ThemeSetting = 'system' | 'light' | 'dark'`; `BlueprintId = 'novel' | 'blank'`; `ModuleId` = union of `'manuscript' | 'notes' | 'search' | 'assets' | 'version-history' | 'export' | 'tasks' | 'statistics' | 'dashboard' | 'characters' | 'locations' | 'timeline' | 'relationships' | 'scenes' | 'glossary'`; `Project { id; title; blueprintId; summary; language; createdAt; updatedAt }`; `ModuleEntry { moduleId: ModuleId; groupId: string | null; hidden: boolean; label: string | null }`; `LayoutGroup { id: string; label: string }`; `WorkspaceLayout { version: 1; groups: LayoutGroup[]; modules: ModuleEntry[] }`; `LayoutTemplate { id; name; builtIn: boolean; layout }`; `FieldDef { key; type: 'text' | 'longtext' | 'date' | 'select'; labelKey; options?: string[] }`; `EntityTypeDef { key; labelKey; icon; parentKey: string | null; fields: FieldDef[] }`; `Blueprint { id; labelKey; descriptionKey; icon; entityTypeKeys: string[]; layout: WorkspaceLayout }`; `ModuleManifest { id: ModuleId; titleKey; icon; scope: 'universal' | 'fiction'; requiredEntityTypeKeys: string[] }`; `AppSettings { language: Language; theme: ThemeSetting }`.
- Produces: `MODULES: ModuleManifest[]` (9 universal: manuscript, notes, search, assets, version-history, export, tasks, statistics, dashboard; 6 fiction: characters needs `character`; locations needs `world`,`location`; timeline needs `event`; relationships needs `character`; scenes needs none; glossary needs `term`), `getModule(id)`; `ENTITY_TYPES: EntityTypeDef[]` for `character`, `world`, `location` (parentKey `world`), `event`, `term`, all with `fields: []`; `BLUEPRINTS: Blueprint[]` (exactly `novel` and `blank`; novel lists all five entity type keys and all 15 modules with fiction modules after universal; blank lists no entity types and only manuscript, notes, search, dashboard); `getBlueprint(id)`; `BUILT_IN_TEMPLATES: LayoutTemplate[]` (ids `builtin-full-novel`, `builtin-minimal-writing`, `builtin-blank`).
- Produces (`workspace.ts`), all pure and immutable: `addModule(l, id)`, `removeModule(l, id)`, `moveModule(l, id, toIndex)`, `setHidden(l, id, hidden)`, `renameModule(l, id, label: string | null)` (trims; empty becomes null), `createGroup(l, label): { layout: WorkspaceLayout; groupId: string }`, `renameGroup(l, groupId, label)`, `deleteGroup(l, groupId)` (members become ungrouped), `assignGroup(l, id, groupId: string | null)`, `visibleModules(l): ModuleEntry[]`, `availableModules(l): ModuleManifest[]`, `requiredEntityTypeKeys(l): string[]` (union over modules present), `normalizeLayout(raw: unknown, fallback: WorkspaceLayout): WorkspaceLayout`.
- Produces (`validation.ts`): `class ValidationError extends Error { code: 'validation' }`; `normalizeTitle(raw: unknown): string` (string required, trimmed, 1–200 chars after trim).

- [ ] **Step 1: Write failing tests.**
  - `blueprints.test.ts`: `BLUEPRINTS.map(b=>b.id)` is exactly `['novel','blank']`; novel has 15 modules, blank has exactly `['manuscript','notes','search','dashboard']`; every `requiredEntityTypeKeys` of every module exists in `ENTITY_TYPES`; novel's `entityTypeKeys` covers every key required by its modules; module ids are unique; each built-in template layout equals `normalizeLayout` of itself.
  - `workspace.test.ts`: `addModule` appends once and is a no-op when present; adding an unknown id throws; `moveModule` to index 0 and to the end reorders correctly; `setHidden` removes it from `visibleModules` but keeps it in the layout; `renameModule(l,'notes','  Ideas ')` stores `'Ideas'` and `renameModule(l,'notes','   ')` stores null; `deleteGroup` ungroups members; `availableModules` excludes present modules; `requiredEntityTypeKeys` of a layout with characters and locations is `['character','world','location']` in any order; `normalizeLayout` drops unknown module ids, keeps the first of duplicates, nulls a `groupId` that has no group, accepts a valid layout unchanged, and returns the fallback for `null`, a string and a layout with `version: 2`; inputs are never mutated (deep-freeze them).
  - `validation.test.ts`: `normalizeTitle('  مرحبا 😀  ')` is `'مرحبا 😀'`; `''`, `'   '`, `42`, `undefined`, and a 201-character string throw `ValidationError`; a 200-character string passes.
- [ ] **Step 2: Run** `npm test -- src/shared`. Expected: FAIL.
- [ ] **Step 3: Implement** the shared modules to match the Interfaces. Group ids come from `crypto.randomUUID()`; `createGroup` is the only impure function and takes the id from an optional third parameter `newId = () => crypto.randomUUID()` so tests can pin it.
- [ ] **Step 4: Run** `npm test -- src/shared` and `npm run typecheck`. Expected: PASS, no errors.
- [ ] **Step 5: Commit** `feat: shared domain model, blueprints and pure layout functions`.

### Task 5: Repositories and services

**Files:**
- Create: `src/main/repos/projectsRepo.ts`, `src/main/repos/workspacesRepo.ts`, `src/main/repos/entityTypesRepo.ts`, `src/main/repos/settingsRepo.ts`
- Create: `src/main/services/projectService.ts`, `src/main/services/workspaceService.ts`, `src/main/services/errors.ts`
- Test: `src/main/services/projectService.test.ts`, `src/main/services/workspaceService.test.ts`, `src/main/repos/settingsRepo.test.ts`

**Interfaces:**
- Consumes: `Db`, `MIGRATIONS`, shared types and functions (Tasks 2–4).
- Produces (`errors.ts`): `class NotFoundError extends Error { code: 'not_found' }` (`ValidationError` from Task 4 is reused).
- Produces:
  - `class ProjectService { constructor(db: Db, deps?: { now?: () => Date; newId?: () => string }); list(): Project[]; get(id: string): Project; create(input: { title: unknown; blueprintId: unknown }): Project; rename(id: string, title: unknown): Project; delete(id: string): void }` — `list` is newest-updated first; `create` runs in one transaction: inserts the project, seeds the blueprint's entity types, stores the blueprint's layout; unknown `blueprintId` throws `ValidationError`.
  - `class WorkspaceService { constructor(db: Db, deps?: { now?: () => Date; newId?: () => string }); get(projectId: string): WorkspaceLayout; save(projectId: string, layout: unknown): WorkspaceLayout; enableModule(projectId: string, moduleId: unknown): WorkspaceLayout; listTemplates(): LayoutTemplate[]; saveTemplate(projectId: string, name: unknown): LayoutTemplate; deleteTemplate(id: string): void; applyTemplate(projectId: string, templateId: string): WorkspaceLayout }` — `get` and `save` pass through `normalizeLayout` with the project's blueprint layout as fallback; `enableModule`, `save` and `applyTemplate` install any entity types the resulting layout requires that the project lacks; built-in templates cannot be deleted (`ValidationError`); `listTemplates` returns built-ins first, then user templates by creation time.
  - `class SettingsRepo { constructor(db: Db); get(): AppSettings; set(patch: Partial<AppSettings>): AppSettings }` — defaults `{ language: 'en', theme: 'system' }`; invalid values throw `ValidationError`.

- [ ] **Step 1: Write failing tests** (each uses an in-memory-equivalent temp database migrated with `MIGRATIONS`).
  - `projectService.test.ts`: creating a Novel project stores the five entity types and a 15-module layout; a Blank project stores zero entity types and 4 modules; the title round-trips as `'رواية 😀'` and is trimmed; `create({title:'   ',blueprintId:'novel'})` throws `ValidationError` and inserts nothing; unknown blueprint throws; `rename` updates `updatedAt` (inject `now`); `list` orders by `updatedAt` descending; `get('missing')` throws `NotFoundError`; `delete` removes the project and its `entity_types` and `workspaces` rows and leaves other projects intact.
  - `workspaceService.test.ts`: `enableModule(blankId,'characters')` adds the module and installs `character`; calling it twice changes nothing; `save` with a layout containing an unknown module and a duplicate returns a cleaned layout and persists the cleaned version; corrupt JSON written directly into `workspaces.layout` makes `get` return the blueprint default; `saveTemplate` then `applyTemplate` onto a second project reproduces the layout exactly (deep-equal, including order, hidden flags, labels, groups) and installs required entity types; `deleteTemplate('builtin-full-novel')` throws; user templates survive deleting the project they were saved from.
  - `settingsRepo.test.ts`: defaults; `set({language:'ar'})` persists across a new `SettingsRepo`; `set({theme:'neon'})` and `set({language:'fr'})` throw.
- [ ] **Step 2: Run** `npm test -- src/main/services src/main/repos`. Expected: FAIL.
- [ ] **Step 3: Implement** repos as plain SQL over `Db` returning typed rows (no ORM), services per the Interfaces. Layout JSON is stored with `JSON.stringify`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat: project and workspace services with repositories`.

### Task 6: Typed IPC bridge

**Files:**
- Create: `src/shared/ipc.ts`, `src/main/ipc/handlers.ts`, `src/main/ipc/register.ts`
- Modify: `src/preload/index.ts`
- Test: `src/shared/ipc.test.ts`, `src/main/ipc/handlers.test.ts`

**Interfaces:**
- Consumes: services and repos (Task 5), `BackupInfo`, `BackupResult` (Task 3), `isNavigationAllowed` (Task 1).
- Produces (`ipc.ts`):
  - `type IpcResult<T> = { ok: true; value: T } | { ok: false; error: { code: 'validation' | 'not_found' | 'internal'; message: string } }`
  - `class WriterError extends Error { code: 'validation' | 'not_found' | 'internal' }`; `unwrap<T>(r: IpcResult<T>): T` (throws `WriterError`).
  - `CHANNELS` — the string channel names (one per `WriterApi` method, e.g. `'projects:create'`), `type Channel = (typeof CHANNELS)[keyof typeof CHANNELS]`, and `interface WriterApi { projects: { list(): Promise<Project[]>; get(id: string): Promise<Project>; create(input: { title: string; blueprintId: BlueprintId }): Promise<Project>; rename(id: string, title: string): Promise<Project>; delete(id: string): Promise<void> }; workspace: { get(projectId: string): Promise<WorkspaceLayout>; save(projectId: string, layout: WorkspaceLayout): Promise<WorkspaceLayout>; enableModule(projectId: string, moduleId: ModuleId): Promise<WorkspaceLayout>; listTemplates(): Promise<LayoutTemplate[]>; saveTemplate(projectId: string, name: string): Promise<LayoutTemplate>; deleteTemplate(id: string): Promise<void>; applyTemplate(projectId: string, templateId: string): Promise<WorkspaceLayout> }; settings: { get(): Promise<AppSettings>; set(patch: Partial<AppSettings>): Promise<AppSettings> }; backups: { runNow(): Promise<BackupResult>; list(): Promise<BackupInfo[]>; openFolder(): Promise<void> }; startup: { warnings(): Promise<string[]> } }`
- Produces: `buildHandlers(deps: { projects: ProjectService; workspace: WorkspaceService; settings: SettingsRepo; backups: { runNow(): Promise<BackupResult>; list(): BackupInfo[]; openFolder(): Promise<void> }; warnings: () => string[] }): Record<Channel, (...args: unknown[]) => Promise<IpcResult<unknown>>>` — every handler converts thrown `ValidationError`/`NotFoundError` to the matching error code and anything else to `internal` with a generic message (no stack, no paths).
- Produces: `registerIpc(ipcMain, handlers, appUrl)` — registers each channel with `ipcMain.handle`, and returns an error result without running the handler when `event.senderFrame.url` fails `isNavigationAllowed(url, appUrl)`.
- Produces: preload exposes `window.writer: WriterApi` via `contextBridge`, each method calling `ipcRenderer.invoke(channel, ...args)` then `unwrap`.

- [ ] **Step 1: Write failing tests.**
  - `ipc.test.ts`: `unwrap({ok:true,value:5})` is 5; `unwrap` of an error result throws `WriterError` with the same `code` and message.
  - `handlers.test.ts` (real services on a temp database): `projects.create` with `{title:'', blueprintId:'novel'}` returns `{ok:false,error:{code:'validation'}}`; with a valid payload returns `ok:true` and the project; `projects.get('nope')` returns `code:'not_found'`; a service that throws `new Error('C:\\secret\\path boom')` produces `code:'internal'` and a message that does not contain `secret`; sending a non-object, `null` or missing argument to `projects.create` returns `validation`, never throws; `workspace.enableModule(id,'not-a-module')` returns `validation`; `registerIpc` with a fake `ipcMain` rejects an event whose `senderFrame.url` is `https://evil.example` without invoking the handler.
- [ ] **Step 2: Run** `npm test -- src/shared/ipc.test.ts src/main/ipc`. Expected: FAIL.
- [ ] **Step 3: Implement** the contract, handlers (hand-written argument guards, no schema library) and preload. Add a `window.writer` type declaration for the renderer in `src/renderer/src/env.d.ts`.
- [ ] **Step 4: Run** the same command and `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: typed validated ipc bridge`.

### Task 7: Startup sequence and failure handling

**Files:**
- Create: `src/main/bootstrap.ts`
- Modify: `src/main/index.ts`
- Test: `src/main/bootstrap.test.ts`

**Interfaces:**
- Consumes: `openDatabase`, `DatabaseOpenError`, `runMigrations`, `NewerSchemaError`, `MIGRATIONS`, `resolveDataPaths`, backup functions, services, `buildHandlers`.
- Produces: `bootstrap(opts: { userDataDir: string; now?: () => Date }): Promise<{ ok: true; db: Db; services: AppServices; warnings: string[]; paths: DataPaths } | { ok: false; kind: 'newer-schema' | 'corrupt'; message: string; backupsDir: string }>` where `AppServices = { projects: ProjectService; workspace: WorkspaceService; settings: SettingsRepo }`.
- Sequence: resolve paths → `openDatabase` → `runMigrations` with `beforeMigrate` taking a pre-migration backup (only when the database already had a version above 0) → `ensureDailyBackup` → `pruneBackups` → build services. Backup failures are appended to `warnings` and never fail the bootstrap.

- [ ] **Step 1: Write failing tests** (temp user-data dirs):
  - Fresh dir: `ok:true`, `library.db` exists, version equals the last migration, `warnings` empty, a `daily-*.db` exists in `backups`.
  - A database at version 1 plus a test-only second migration injected through the optional `migrations` option of `bootstrap`: a `premigrate-v1-to-v2-*.db` file exists afterwards and that backup does not contain the second migration's table, while the live database does.
  - A database recorded at a higher version than supported: result is `{ok:false, kind:'newer-schema'}`, the file's bytes and modified time are unchanged, `backupsDir` is returned.
  - A `library.db` containing garbage: `{ok:false, kind:'corrupt'}` and the file is unchanged.
  - A user-data dir whose `backups` path is a regular file: `ok:true` and `warnings` has one entry.
  - User-data dir path containing Arabic characters and spaces: `ok:true`.
- [ ] **Step 2: Run** `npm test -- src/main/bootstrap.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `bootstrap` (adds the optional `migrations` parameter defaulting to `MIGRATIONS`) and wire `index.ts`: on `ok:false` show `dialog.showErrorBox` naming the problem and the backups folder, then quit without touching the database; on success register IPC, create the window, close the database on `before-quit`.
- [ ] **Step 4: Run** `npm test` (whole suite) and `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: startup sequence with migration safety and backup warnings`.

### Task 8: Renderer foundation (API, i18n, theme, router)

**Files:**
- Create: `src/renderer/src/api.ts`, `src/renderer/src/i18n/index.ts`, `src/renderer/src/i18n/en.json`, `src/renderer/src/i18n/ar.json`, `src/renderer/src/theme/theme.ts`, `src/renderer/src/theme/tokens.css`, `src/renderer/src/state/settingsStore.ts`, `src/renderer/src/components/Icon.tsx`
- Modify: `src/renderer/src/main.tsx`, `src/renderer/src/App.tsx`
- Test: `src/renderer/src/i18n/i18n.test.ts`, `src/renderer/src/theme/theme.test.ts`, `src/renderer/src/state/settingsStore.test.tsx`

**Interfaces:**
- Produces:
  - `getApi(): WriterApi` and `setApi(api: WriterApi): void` (tests inject a fake; default is `window.writer`).
  - `detectLanguage(locale: string): Language` (`ar`, `ar-SA` → `ar`, otherwise `en`); `applyLanguage(lang: Language): void` (sets `document.documentElement.lang` and `dir` to `rtl` for `ar`, `ltr` otherwise, and switches i18next).
  - `resolveTheme(setting: ThemeSetting, prefersDark: boolean): 'light' | 'dark'`; `applyTheme(setting: ThemeSetting): void` (sets `data-theme` on `document.documentElement`).
  - `useSettingsStore` (zustand): `{ settings: AppSettings | null; load(): Promise<void>; update(patch: Partial<AppSettings>): Promise<void> }`; `update` persists through `getApi().settings.set`, then applies language and theme.
  - `Icon` component: `<Icon name={string} size?={number} />` mapping manifest icon names to lucide-react icons, with a fallback icon for unknown names.
  - `App` renders inside `MemoryRouter` with routes `/` (Library), `/project/:projectId/:moduleId?` (Workspace), `/settings`; screens are stubs until Tasks 9–11.
  - Translation keys used by shared data (`module.<id>.title`, `blueprint.<id>.label`, `blueprint.<id>.description`, `entityType.<key>.label`) exist in both language files.

- [ ] **Step 1: Write failing tests.**
  - `i18n.test.ts`: `detectLanguage('ar-EG')` is `ar`, `'en-US'` and `''` are `en`; `applyLanguage('ar')` sets `dir="rtl"` and `lang="ar"`, and `applyLanguage('en')` sets `dir="ltr"`; `en.json` and `ar.json` have identical flattened key sets; every `titleKey`, `labelKey` and `descriptionKey` in `MODULES`, `BLUEPRINTS` and `ENTITY_TYPES` exists in both files; no value in either file is an empty string.
  - `theme.test.ts`: `resolveTheme('system', true)` is `dark`; `resolveTheme('light', true)` is `light`; `applyTheme('dark')` sets `data-theme="dark"`.
  - `settingsStore.test.tsx`: with a fake api, `load()` stores settings and applies the language; `update({language:'ar'})` calls `settings.set({language:'ar'})` and sets `dir="rtl"`; if the api rejects, the store keeps the previous settings and rethrows.
- [ ] **Step 2: Run** `npm test -- src/renderer`. Expected: FAIL.
- [ ] **Step 3: Implement** everything above. `tokens.css` defines color, spacing, radius and type tokens as CSS custom properties for `[data-theme="light"]` and `[data-theme="dark"]`, and uses logical properties (`margin-inline-start`, etc.) throughout so RTL needs no overrides. Visual identity beyond tokens is out of scope for this plan.
- [ ] **Step 4: Run** `npm test` and `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: renderer foundation with i18n, themes and router`.

### Task 9: Library home and new-project flow

**Files:**
- Create: `src/renderer/src/screens/LibraryScreen.tsx`, `src/renderer/src/components/NewProjectDialog.tsx`, `src/renderer/src/components/ConfirmDialog.tsx`, `src/renderer/src/state/projectsStore.ts`
- Test: `src/renderer/src/screens/LibraryScreen.test.tsx`, `src/renderer/src/state/projectsStore.test.tsx`

**Interfaces:**
- Consumes: `getApi`, `Icon`, `BLUEPRINTS`, translations (Task 8).
- Produces: `useProjectsStore`: `{ projects: Project[]; loaded: boolean; load(): Promise<void>; create(title: string, blueprintId: BlueprintId): Promise<Project>; rename(id: string, title: string): Promise<void>; remove(id: string): Promise<void> }`.
- Screen behaviour: empty state with a "create your first project" prompt; project cards showing title, blueprint label and updated date; clicking a card navigates to `/project/:id`; "What are you creating?" dialog with exactly the two blueprint cards (Novel, Blank) and a title field; rename inline; delete asks for confirmation naming the project.

- [ ] **Step 1: Write failing tests** (fake api, `MemoryRouter`, `userEvent`):
  - Empty library shows the create prompt; with two projects both titles render.
  - The new-project dialog shows exactly two blueprint options; submitting with a blank title keeps the dialog open and shows a validation message and does not call `projects.create`; submitting `'رواية'` with Novel calls `projects.create({title:'رواية',blueprintId:'novel'})` and navigates to `/project/<newId>`.
  - Deleting: clicking delete shows a confirmation with the project's title; cancelling calls nothing; confirming calls `projects.delete(id)` and removes the card; deleting the last project returns to the empty state.
  - An api rejection on create shows an error message and leaves the dialog open.
- [ ] **Step 2: Run** `npm test -- src/renderer/src/screens src/renderer/src/state/projectsStore`. Expected: FAIL.
- [ ] **Step 3: Implement** the screen, dialogs and store; dialogs trap focus and close on Escape.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat: library home and blueprint-based project creation`.

### Task 10: Workspace shell, customization and templates

**Files:**
- Create: `src/renderer/src/screens/WorkspaceScreen.tsx`, `src/renderer/src/workspace/Sidebar.tsx`, `src/renderer/src/workspace/CustomizePanel.tsx`, `src/renderer/src/workspace/TemplatesPanel.tsx`, `src/renderer/src/modules/registry.tsx`, `src/renderer/src/modules/ModulePlaceholder.tsx`, `src/renderer/src/state/workspaceStore.ts`
- Test: `src/renderer/src/workspace/Sidebar.test.tsx`, `src/renderer/src/workspace/CustomizePanel.test.tsx`, `src/renderer/src/screens/WorkspaceScreen.test.tsx`

**Interfaces:**
- Consumes: shared layout functions (Task 4), `getApi`.
- Produces: `MODULE_COMPONENTS: Record<ModuleId, ComponentType<{ projectId: string }>>` (all `ModulePlaceholder` for now: shows the module's current label and "coming soon"); `useWorkspaceStore`: `{ layout: WorkspaceLayout | null; load(projectId: string): Promise<void>; apply(change: (l: WorkspaceLayout) => WorkspaceLayout): Promise<void>; enableModule(id: ModuleId): Promise<void>; templates: LayoutTemplate[]; loadTemplates(): Promise<void>; saveTemplate(name: string): Promise<void>; applyTemplate(id: string): Promise<void>; deleteTemplate(id: string): Promise<void> }` (`apply` saves optimistically through `workspace.save` and restores the previous layout if the save rejects).
- Behaviour: the sidebar is generated from `layout` — groups as headings, hidden modules absent, label overrides shown, group order following first appearance; the route `/project/:id/:moduleId` renders that module; `/project/:id` redirects to the first visible module; if the route's module is hidden or removed it redirects to the first visible module; the customize panel offers add (from `availableModules`), remove, move up/down, hide/show, rename, create/rename/delete group, assign group; the templates panel lists built-ins and user templates, saves the current layout under a name, applies a template after confirmation, deletes user templates only; a project whose id does not exist redirects to the Library.

- [ ] **Step 1: Write failing tests.**
  - `Sidebar.test.tsx`: renders one link per visible module in layout order; a hidden module is not rendered; a module with `label:'Ideas'` shows `Ideas`; grouped modules appear under their group heading; the active module is marked `aria-current="page"`.
  - `CustomizePanel.test.tsx`: renaming Notes to `'  Ideas '` yields label `Ideas` in the saved layout; hide then show restores it; move down changes order; adding Characters on a Blank project calls `workspace.enableModule(projectId,'characters')` (so entity types are installed) rather than a plain save; a failed save restores the previous sidebar and shows an error.
  - `WorkspaceScreen.test.tsx`: route `/project/p1` redirects to the first visible module; a route naming a hidden module redirects; an unknown project id (api rejects `not_found`) redirects to `/`; applying a template asks for confirmation first and replaces the sidebar with the template's layout; saving a template and applying it reproduces the same sidebar order, labels and hidden state.
- [ ] **Step 2: Run** `npm test -- src/renderer/src/workspace src/renderer/src/screens/WorkspaceScreen`. Expected: FAIL.
- [ ] **Step 3: Implement** the screens and store. Reordering uses move-up/move-down buttons (no drag and drop here).
- [ ] **Step 4: Run** `npm test` and `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: modular workspace shell with customization and templates`.

### Task 11: Settings screen and backup controls

**Files:**
- Create: `src/renderer/src/screens/SettingsScreen.tsx`, `src/renderer/src/components/StartupWarnings.tsx`
- Modify: `src/main/index.ts` (implements `backups.openFolder` with `shell.openPath(backupsDir)`)
- Test: `src/renderer/src/screens/SettingsScreen.test.tsx`

**Interfaces:**
- Consumes: `useSettingsStore`, `getApi().backups`, `getApi().startup` (Tasks 6, 8).
- Behaviour: language select (English, العربية), theme select (System, Light, Dark), a "Back up now" button showing success or the error text, a list of recent backups (kind, date, size), an "Open backups folder" button; `StartupWarnings` shows any `startup.warnings()` once on the Library screen as a dismissible, non-blocking notice.

- [ ] **Step 1: Write failing tests** (fake api): changing language to Arabic calls `settings.set({language:'ar'})` and flips `dir`; changing theme calls `settings.set({theme:'dark'})`; "Back up now" calls `backups.runNow()` and shows a success message, or shows the returned error text when `{ok:false}`; the backups list renders what `backups.list()` returned; `StartupWarnings` renders each warning and disappears after dismissal; with no warnings it renders nothing.
- [ ] **Step 2: Run** `npm test -- src/renderer/src/screens/SettingsScreen`. Expected: FAIL.
- [ ] **Step 3: Implement** the screen and notice; add the settings link to the Library header.
- [ ] **Step 4: Run** `npm test` and `npm run typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: settings screen with language, theme and backup controls`.

### Task 12: End-to-end test and Windows installer

**Files:**
- Create: `playwright.config.ts`, `e2e/app.e2e.ts`, `electron-builder.yml`
- Modify: `package.json` (scripts `test:e2e`, `package`)

**Interfaces:**
- Consumes: the built app (`out/`), `THEWRITER_USER_DATA` override (Task 3).
- Produces: `npm run package` creating a per-user NSIS installer under `dist/` (`appId: com.thewriter.desktop`, `productName: TheWriter`, `nsis.oneClick: true`, `nsis.perMachine: false`, unsigned); `npm run test:e2e` building first, then running Playwright's Electron launcher.

- [ ] **Step 1: Write the failing E2E test** `app.e2e.ts` (Electron launched with a fresh temp `THEWRITER_USER_DATA` whose path contains an Arabic folder name):
  1. The Library shows the empty state.
  2. Create a Novel project titled `رواية الاختبار`; the workspace opens with 15 sidebar entries; create a Blank project; its workspace has exactly 4.
  3. In the Blank project add Characters through the customize panel, rename Notes to `Ideas`, hide Search.
  4. Close the app, relaunch with the same data dir: both projects are listed and the Blank project's sidebar shows Characters, `Ideas`, and no Search.
  5. A second launch while the first is running does not open a second window.
  6. `backups/` contains a `daily-*.db`.
- [ ] **Step 2: Run** `npm run test:e2e`. Expected: FAIL (config missing), then FAIL on assertions until fixed.
- [ ] **Step 3: Implement** the Playwright config and `electron-builder.yml`; fix anything the E2E exposes in earlier tasks' code with a test added there first.
- [ ] **Step 4: Run** `npm test`, `npm run test:e2e`, `npm run package`. Expected: all green, installer file present; install it on this machine, launch from the Start menu, create a project, close and reopen it.
- [ ] **Step 5: Commit** `feat: end-to-end test and windows installer`.

---

## Self-review notes

- **Spec coverage:** build-order step 1 (skeleton, database, migrations, backups, IPC, i18n, theming) → Tasks 1–3, 6–8, 11; step 2 (projects, blueprints, workspace shell, module registry, templates) → Tasks 4, 5, 9, 10; security, single instance, Arabic/RTL, data safety → Tasks 1, 3, 7, 8, 12. Items, links, search, editor, fiction modules, stats, export and archives are intentionally in later plans. The spec's project archive import/export is also deferred.
- **Type consistency:** `WriterApi`, `WorkspaceLayout`, `ModuleEntry`, `BackupResult` and `AppSettings` are defined once (Tasks 3, 4, 6) and used by name afterwards.
- **Open risk to confirm early:** the main-process bundle must externalise `node:sqlite` (Task 2 step 3) and `typescript@7` must be accepted by every tool (fallback noted in the header).
