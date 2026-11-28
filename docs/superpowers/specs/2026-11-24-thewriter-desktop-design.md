# TheWriter Desktop — Design

Status: draft for approval. Date: 2026-11-24.

## 1. Intent and why

TheWriter today is a web app (React frontend, Spring Boot backend, PostgreSQL, Cloudflare R2, Google OAuth). Using it means running three services and caring about hosting. The goal is a **desktop application that an author downloads, installs, and uses immediately**, with no accounts, servers or cloud services.

This is a **ground-up build**, a new codebase that is not linked to the web app. The web app repos are the reference for what the product does today. Code from them (TipTap extensions, algorithms, translations) may be copied where useful.

The product follows the "TheWriter v2" upgrade plan (`docs/vision/product-upgrade-plan.md`): not "a novel app" but a **modular creative workspace** where every project has an environment shaped to the author's process, and every object (character, place, event, chapter, note) is connected to every other.

## 2. Goals, non-goals, anti-goals

### Goals
- Install and write within a minute, fully offline, on Windows.
- Everything the web app does for fiction authors works at least as well: manuscript editor, characters, locations and worlds, notes with tags and links, relationship map, timeline, glossary, snapshots, writing stats, goals, PDF export, Arabic and English with RTL.
- Projects replace novels. Creating one starts from a **blueprint** ("What are you creating?"). Workspaces are modular: add, remove, reorder, group, hide and rename modules, and save layouts as templates.
- One **universal entity system** with first-class links between any two things, so renaming never breaks a link and "everything connected to this" is a single query.
- The author's data is safe: automatic backups, safe upgrades, portable project archives.

### Non-goals (v1)
- Blueprints other than **Novel** and **Blank**. The engine must make adding Biography, Essays and the rest a matter of defining data, not rewriting code.
- AI assistant, collaboration, cloud sync, mobile app, community templates or module marketplace (v3+ in the plan; they conflict with local-only or need internet).
- Research Vault, planning structures (Three Act, Hero's Journey, Save the Cat), writing modes (Draft/Research/Planning/Revision), full knowledge-graph screen, saved searches, version diff view (the v2.5 stage and later in the plan). The data model must not block them.
- Mac and Linux installers, auto-update, code signing.
- Importing data from the web app's PostgreSQL database.
- The web app's music player and its YouTube/SoundCloud embeds.

### Anti-goals
- Looking like Word, Google Docs, Notion or a generic dashboard (plan, Phase 11).
- Any network traffic. The app must work and behave identically with no internet.
- A data model where renaming or moving something silently breaks links, or where a crash can lose written text.
- A workspace "customization" that is cosmetic only: hiding a module must really hide it, and a saved template must reproduce a layout exactly.

## 3. Constraints
- Windows 10/11 first. Code should not preclude Mac/Linux.
- Single user, single machine, no login. Data lives under the user's application-data folder.
- Arabic and RTL are first-class: UI language switch with `dir` flip, per-chapter text direction, correct RTL PDF output.
- No code comments in code (project rule from the owner's memory file).
- The author developing this knows React/TypeScript/Java; the stack should stay in JavaScript/TypeScript.

## 4. Approaches considered

**Shell.**
- **A. Electron + React + TypeScript + SQLite (chosen).** TipTap is a web editor, so the finished editor extensions (find/replace, overused words, typewriter, focus, readability) carry over. Chromium's built-in PDF printing handles Arabic/RTL natively, replacing the Java PDF pipeline. About 100 MB installer.
- B. Tauri. Much smaller installer, but needs Rust, and RTL PDF export through the system web view is much harder. Rejected.
- C. Native framework (.NET, Flutter). Would mean rebuilding the rich-text editor and RTL handling. Rejected.

**Storage.**
- **SQLite as the single source of truth (chosen).** Links are rows, backlinks and graph are queries, full-text search is built in, and writes are transactional.
- Plain files on disk (Markdown/JSON). Readable by other tools, but link integrity on rename, search, stats and version history all need a hand-built index that has to be kept in sync. Mitigation within the chosen approach: Markdown folder export.

**Data model.**
- Typed tables per concept (characters, locations, events), as the web app does. Simple per concept, but every new entity type or link combination needs new tables, which defeats the modular vision.
- **One `items` table plus a generic links table (chosen).** Every linkable thing is a row with a `kind` and a `type_key`. Links get real foreign keys. New entity types and blueprints are data.

**Scope.** Matching the web app first and layering the vision later was considered and **not** chosen; the owner chose to start from the new vision.

## 5. Decisions

Owner decisions: local-only, no login; ground-up and unlinked from the web app; start from the new vision; v1 project types are Novel and Blank only; Electron + SQLite with ID-based links.

Builder-visible calls (mine; the owner has not signed off on each):
1. One library database for all projects, plus per-project export/import archives.
2. Windows installer only, unsigned (SmartScreen warns), no auto-update; data lives outside the install folder so reinstalling over a new version keeps it.
3. Export formats in v1: PDF, DOCX, Markdown folder. EPUB, ISBN, front matter later.
4. Manuscript scenes are manuscript items under chapters, not children of events. Events (timeline) are entities that link to manuscript items.
5. Any module can be added to any project; a module that needs entity types installs them when enabled.
6. Per-item "Connections" panel (outgoing, backlinks, relations) is in v1; the graph screen is the relationship map only.
7. Tasks are per project, optionally linked to an item (the web app's to-do list is per user).
8. No onboarding tour in v1; the blueprint picker is the first-run experience. The keyboard shortcuts modal is ported.
9. The code lives in a new sibling folder `TheWriterDesktop/` with its own git repository; the GitHub remote is created when the owner chooses.
10. Blank starts with only Manuscript, Notes, Search and Dashboard visible.
11. The web app's music player is out of v1 (it is not in the v2 plan's module lists); local audio could return later as a module.

## 6. Architecture

```
Electron main process                    Renderer (React + TypeScript)
 ├─ SQLite (better-sqlite3)   ◄─ typed ─►  ├─ Workspace shell + module registry
 ├─ Repositories, migrations     IPC       ├─ Modules (Manuscript, Characters, ...)
 ├─ Asset files, backups                   ├─ TipTap editors, entity link nodes
 └─ Export (hidden window → PDF, DOCX)     └─ Zustand stores, i18next, themes
```

- All database and file access happens in the main process behind a typed repository layer. The renderer never touches the database; it calls a narrow API exposed by the preload script (`contextBridge`).
- Security: `contextIsolation` on, `nodeIntegration` off, sandboxed renderer, strict CSP, no remote content, navigation locked. Single-instance lock so two processes never write the same database.
- Tooling (versions verified 2026-11-24, pinned in the plan): electron-vite + electron-builder (NSIS, per-user install), React, TypeScript, TipTap, Node's built-in `node:sqlite` (SQLite with FTS5, WAL and online backup; verified inside Electron 45's Node, so there is no native module to rebuild, which replaces the earlier better-sqlite3 candidate), Zustand, react-router (memory routing, no `BrowserRouter`), react-i18next, `docx` for DOCX, d3-force or equivalent for graphs, Vitest and Playwright.
- App data under the OS user-data folder: `library.db`, `assets/`, `backups/`. Bundled fonts (including Amiri for Arabic) so PDFs are identical offline.

## 7. Data model (shape; exact columns are the builder's)

- `projects`: id, title, blueprint_id, summary, cover asset, default language, goal and settings JSON, timestamps.
- `items`: id, project_id, `kind` (manuscript | note | entity), `type_key` (part, chapter, scene; note, folder; character, location, world, event, term, custom types), parent_id, position, title, body_json (TipTap), body_text (plain, for search and word count), attributes JSON (type-specific fields; for manuscript items also status, synopsis, purpose, emotional goal), direction (ltr/rtl), word_count, timestamps.
- `item_links`: source_id, target_id (both foreign keys to items, cascade on delete), `kind` (mention | relation), label (e.g. "Mentor"), unique per tuple. Mentions are derived from link nodes in editor content and re-indexed on save. Relations (character to character, event to chapter, location in world) are explicit.
- `item_tags`: item_id, tag (from `#tag` syntax and manual).
- `entity_types`: project_id, key, label, icon, field schema JSON. Seeded from the blueprint; the user can add custom types.
- `snapshots`: item_id, name, body_json, word_count, created_at, auto flag.
- `assets` and `item_assets`: images, audio and files stored under `assets/` by hash; roles such as cover, gallery, attachment.
- `tasks`: project_id, title, done, due date, optional item_id, position.
- `writing_sessions`: project_id, date, words_written; accumulates per save, ignores negative deltas (existing behaviour), streak counts days above zero.
- `workspaces`: project_id, layout JSON (ordered modules, groups, hidden flags, label overrides). `layout_templates`: id, name, layout JSON, built-in flag.
- `settings` (key/value) and `schema_migrations`.
- `items_fts`: FTS5 index over title, body_text and tags, kept in sync by triggers.

Editor links are stored as a node holding the target item's ID; the label shown is the target's current title. `[[` autocomplete inserts these. `#tag` syntax from the web app is kept.

## 8. Workspace and modules

A **module** is a registered unit: id, title, icon, scope (universal or blueprint-provided), the screen component, the entity types it needs, and its default position. A project's **workspace** is data: an ordered list of module entries with group, hidden flag and label override. Navigation is generated from it. Saving a template stores the same JSON; applying one replaces the layout. Blueprints are data too: label, description, entity types, default workspace, starter items.

**Blueprints in v1**
- **Novel:** all universal modules plus the fiction modules; entity types character, world, location (child of world), event, glossary term.
- **Blank:** only Manuscript, Notes, Search and Dashboard visible; everything else can be added.

**Universal modules:** Manuscript, Notes, Search (project-wide full-text with kind/type/tag filters), Assets, Version History (list, preview, restore; manual and automatic snapshots), Export, Tasks, Writing Statistics (heatmap, streak, history, chapters edited on a day), Dashboard.

**Fiction modules:** Characters (profile tabs overview, notes, connections, timeline, images; "appears in" chapters by search), Locations and Worlds, Timeline (event list and horizontal view with chapter markers; chapter order read from links so reordering never needs a separate sync), Relationships (force-directed map), Scenes, Glossary.

**Manuscript editor** carries over: autosave, status (Draft, In Progress, Revision, Final), synopsis, per-chapter direction, find and replace, typewriter and focus modes, readability panel, overused-words highlighter, snapshots, side panel for entity/glossary lookup, drag-and-drop reorder, corkboard card view, word counts and daily goal.

**Library home:** project grid with covers and stats, "What are you creating?" blueprint picker, create/rename/delete with confirmation, per-project archive export and import, app-level streak and words today.

## 9. Export

PDF through a hidden window and Chromium's PDF printing (RTL and Arabic correct, bundled fonts, cover, title page, optional table of contents, per chapter or whole manuscript). DOCX through the `docx` library. Markdown folder with links written as `[[Title]]`. Exports read the project from the database and never need network access.

## 10. Data safety

- SQLite in WAL mode, transactional saves, autosave debounced, flush on window close.
- Automatic rolling backups of the database (last seven daily plus one before every migration), a "Back up now" action, and a button that opens the backup folder.
- Versioned, forward-only migrations, tested against fixture databases from every earlier schema version.
- Project archive: a zip with a versioned JSON export and the project's asset files; import creates a new project and never overwrites.

## 11. Internationalization and look

English and Arabic from day one; UI direction follows the language; per-chapter direction is independent of UI language. Dark and light themes via design tokens. The visual identity (typography, motion, immersive layout, "knowledge-first navigation") is **not designed in this document**; it gets its own design pass during implementation, within the anti-goal above.

## 12. Testing

Unit tests for repositories, migrations, link indexing, word counting, streak logic and the module/workspace model; component tests for editor link nodes; a few end-to-end Electron tests (create project, write, link, search, export, restart and verify persistence).

## 13. Suggested build order (the plan will detail it)

1. App skeleton, database, migrations, backups, IPC, i18n, theming.
2. Projects, blueprints, workspace shell and module registry.
3. Manuscript and editor.
4. Items, links, notes, tags, connections panel, search.
5. Fiction modules (characters, locations/worlds, glossary, relationships, timeline, scenes).
6. Dashboard, statistics, tasks, assets, version history.
7. Export, project archive, installer, polish.

## 14. Left to the builder

Exact table columns and indexes, IPC channel naming, folder layout, state-management details, how long operations run (utility process vs main), snapshot auto-capture cadence, handling of very large images, keyboard shortcut set beyond the web app's, and all visual design.
