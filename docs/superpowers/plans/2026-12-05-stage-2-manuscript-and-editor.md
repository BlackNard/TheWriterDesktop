# Stage 2: Manuscript and editor, implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. One task per issue, in order.

**Goal:** Issues 57 to 62: finish the manuscript page and editor with word tracking, snapshots, readability, to-do, search and writing sprints.

**Spec:** `docs/superpowers/specs/2026-12-01-product-rebuild-design.md`. Later owner decisions override the issue texts: there are no parts and no scenes inside chapters (`2026-12-02-whole-chapters.md`; planning lives on the Scenario page, decided 2026-12-04).

**Architecture:** Same layers as stage 1. Pure rules in `src/shared`, database work in `src/main` services, one IPC channel per operation (shared/ipc, preload, handlers, `createApi`, the fakes in `src/renderer/src/testManuscript.ts` or a sibling fake), React in `src/renderer`.

## Global Constraints

- No comments in any code or file.
- Test first: write the failing test, see it fail, implement. Every behaviour a user can see also gets an end-to-end step in `e2e/app.e2e.ts`. Test output has no warnings.
- Every launch is headless (`THEWRITER_HEADLESS=1`, temporary `THEWRITER_USER_DATA`). Never show a window, never touch the real data folder, never kill processes you did not start.
- `en.json` and `ar.json` keep identical keys. Logical CSS properties only, theme tokens only, no inline styles, no injected styles (strict CSP).
- No new dependency, service or network use.
- No typed text is ever lost: new text fields save through the existing autosave and flush machinery (`state/autosave.ts`, `state/flush.ts`, `useSavedField`) or keep the input until the save succeeds.
- IPC arguments are untrusted and validated in main. The UI shows translated messages chosen by error code.
- Migrations are numbered without gaps, run synchronously with foreign keys off, and existing fixtures in `src/main/db/fixtures` are never edited. A new migration gets its own test that starts from a fixture of the previous schema, added as a new file.
- Commits use the configured no-reply identity and end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Commit only files you changed. Never switch, reset or stash branches.
- Each task writes a short design note `docs/superpowers/specs/2026-12-05-<topic>.md` (see `2026-12-05-chapter-numbers-no-photo.md` for the length), including what automation does not verify.
- Show only what is needed by default and reveal the rest on demand. Keep on-screen text short.

## Review Focus

- Typed or restored text lost through a race: a pending autosave overwriting a restore, a row edit dropped when the view changes, the window closing mid-save.
- Words counted twice or counted for text the writer did not type.
- Arabic with vowel marks, hamza forms and mixed direction text.
- A migration on a real stage 1 library.

### Task 1: Inline synopsis on the manuscript page (issue 57)

Already built in stage 1 and not to be rebuilt: one chapter list without paging, numbers from order, drag and Alt+arrow reorder, status, word counts, list and corkboard views, restart and right-to-left tests. The missing part is the inline synopsis.

- In both list and corkboard rows the synopsis is edited in place. At rest it shows the text, or a quiet "Add synopsis" control when empty (accessible name includes the chapter title). Activating it shows a textarea named "Synopsis of <title>" with focus, limit `TEXT_LIMITS.synopsis`, `dir="auto"`, saved with `useSavedField(item.id, 'synopsis', item.synopsis)`. Escape or leaving the field returns to rest and moves focus sensibly. The row is not draggable while the field is open, so selecting text does not drag the chapter. The details panel field stays and both show the same value.
- Tests: component tests in `Outline.test.tsx`; e2e step in "plans a manuscript, reorders it and keeps it, also right to left": edit inline in list view, switch views, survive restart.
- Files: `modules/manuscript/Node.tsx` (new component file if it grows), `theme/base.css`, locales.

### Task 2: Word tracking in the editor (issue 58)

Already built: page sheet, format toolbar, per-chapter word count, autosave, close protection, and `ManuscriptService.write` adding only positive gains to `writing_days`.

- `SavedBody` becomes `{ wordCount, updatedAt, gained, wordsToday }`: `gained` is the words this save added to today (0 for deletions and for untyped writes), `wordsToday` the total of today across all novels.
- New channel `writing:today` returning `{ wordsToday: number; dailyGoal: number }`, exposed as `window.writer.writing.today()`.
- Renderer store `state/writingStore.ts`: `session` is the sum of `gained` since the app started; `today` and `goal` come from `writing.today()` when a writing page opens and from each save. Neither number ever goes down because of deleting.
- `countCharacters(text)` in `shared/text.ts`: Unicode code points, excluding line breaks, combining marks (`\p{M}`) and format characters (`\p{Cf}`). Spaces count.
- The writing footer shows words, characters, "this session" and today (with "of <goal>" when a goal is set), numbers formatted for the language. One component used by `WritingSurface` and, for session and today, the whole-book header.
- Tests: service tests (deletion never lowers today, `gained` values, make-chapter counts nothing twice), store and component tests, e2e: type, see the numbers, delete everything, today and session unchanged, restart keeps today.
- This task changes saving, so it gets an independent review.

### Task 3: Snapshots (issue 59)

- Migration `007-snapshots`: table `snapshots (seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, item_id TEXT NOT NULL REFERENCES items (id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK (kind IN ('manual','restore')), name TEXT NOT NULL, body_json TEXT NOT NULL, word_count INTEGER NOT NULL, created_at TEXT NOT NULL)` and an index on `item_id`.
- Types: `Snapshot { id; itemId; kind; name; wordCount; createdAt }`, `SnapshotDocument extends Snapshot { body: DocNode }`, `Restored { body: DocNode; saved: SavedBody; backup: Snapshot }`.
- API `window.writer.snapshots`: `list(itemId)` newest first, `get(id)`, `create(itemId, name)` from the stored text (name 1 to 200 characters; kind manual), `remove(id)`, `restore(id)`.
- `restore` is one transaction: store the current text as a `restore` snapshot (always, an empty document when the item has no text yet), then write the snapshot text as an untyped write, so no words are counted. Only items that hold text. A failure leaves everything unchanged.
- Renderer: a "Snapshots" toggle in the writing bar opens a panel beside the page (chapter editor and free writing). Name field plus "Take snapshot" (blank name becomes the localized date and time); taking one first flushes the pending autosave and does nothing but report if that fails. Each entry: name (`restore` kind shows "Before restore"), date, words, Preview (read-only rendering, correct direction), Restore, Delete (confirm dialog).
- Restore asks in a confirm dialog, which blocks input while it runs: flush the pending save (abort if it fails), restore, then remount the writing surface with the restored body so no stale editor state can save over it. Afterwards the panel stays open with an "Undo restore" button that restores the backup snapshot.
- Tests: migration, service (including forced failure leaves text and snapshots unchanged, deleting a chapter removes its snapshots), component (pending typing is saved into the "Before restore" snapshot; failed save blocks restore), e2e: take, change, preview, restore, undo, restart, delete.
- This task changes a migration and saving, so it gets an independent review.

### Task 4: Readability and overused words (issue 60)

Port of the web app (`THE_WRITER_FRONT_END/the-writer-front-end/src/pages/ChapterEditor.jsx` `computeReadability`, and `src/utils/overusedWordsExtension.js` with its stop word lists), as pure functions.

- `shared/readability.ts`: `measure(text, direction)` returns `null` under 5 words, else sentences (split on `.!?؟…`), paragraphs (non-empty lines), average and longest sentence, percent of sentences over 20 words, average word length in letters, vocabulary richness percent, reading minutes at 238 words a minute; left to right adds Flesch reading ease (clamped 0 to 100) and Flesch-Kincaid grade with the web app's syllable rule and adverbs per 1000 words; right to left adds LIX (average sentence length plus percent of words of 7 or more letters), long word percent and vowel marks per 100 words. Letters exclude vowel marks and tatweel (the web app counted them; this is a deliberate correction). Words are those `countWords` counts. Rounding to one decimal as in the web app.
- Reference numbers: tests hold at least one English and one Arabic sample whose every value is worked out by hand in the design note.
- `shared/overused.ts`: words of 3 or more letters, compared lower-cased and without vowel marks via `foldForSearch`, stop words (both ported lists, folded) excluded; overused means used more than the threshold. Default threshold 5, from 1 to 99.
- Renderer: "Readability" toggle in the writing bar opens a panel with the measures, refreshed after a short pause in typing; "Overused words" toggle highlights them with decorations (a TipTap extension, class only, tooltip with the count) and shows a threshold stepper and the list with counts. Threshold and panel choice are remembered in `localStorage` (guarded). Highlighting never changes the document or triggers a save.
- Tests: pure functions, extension, component, e2e in both languages.

### Task 5: To-do list and manuscript search (issue 61)

- Migration `008-tasks`: `tasks (seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE, text TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)` and an index on `project_id`.
- API `window.writer.tasks`: `list(projectId)` (open first, then done, each oldest first), `add(projectId, text)` (1 to 500 characters), `update(id, { text?, done? })`, `remove(id)`.
- `shared/find.ts`: `findFolded(text, query)` returns `{ start, end }` ranges in the original string, matching through `foldForSearch` with an offset map (substring match, so a word is found with or without the Arabic article, vowel marks, hamza seats and elongation ignored, Arabic digits equal Western ones, non-breaking space equals space). A match covers trailing vowel marks of its last letter.
- API `window.writer.manuscript.search(projectId, query)`: chapters in reading order, `{ chapterId, number, title, inTitle, matches: { occurrence, before, match, after }[], count }`; query up to 200 characters; at most 20 snippets a chapter and 200 in all, `count` still true. `occurrence` is the 0-based index among the chapter's matches, counted line by line over `plainText`.
- Renderer: the manuscript page header gets "Search" and "To-do" toggles opening a side panel. Search flushes pending saves, waits 400 ms after typing, ignores stale answers, highlights the match in each snippet. Choosing a snippet opens the chapter editor with navigation state `{ find: { query, occurrence } }`; the editor selects that occurrence (same `findFolded` over each text block, split at hard breaks), scrolls it into view and focuses. A title-only hit opens the chapter. To-do: add with Enter, tick, edit in place, delete; typed text stays until saved.
- Update the follow-ups file: the search folding and article question is decided by substring matching.
- Tests: find function (English, Arabic with marks, hamza, digits, article), services, components, e2e: search in both languages, open at the match, to-do survives restart.
- This task changes a migration, so it gets an independent review.

### Task 6: Writing sprint timer (issue 62)

- Migration `009-sprints`: `sprints (seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE, started_at TEXT NOT NULL, seconds INTEGER NOT NULL, target_words INTEGER NOT NULL, words INTEGER NOT NULL DEFAULT 0, seen_at TEXT NOT NULL, ended_at TEXT)` with a unique partial index allowing one open sprint.
- API `window.writer.sprints`: `start(projectId, { minutes: 1..180, targetWords: 0..100000 })` (refused while one is open), `current()`, `finish(id)` (idempotent), `list(projectId)` (last 10 finished, newest first).
- Main owns the record: each typed save inside the same transaction adds `gained` to the open sprint of that novel, if no later than 10 seconds after its time is up, and moves `seen_at`. `SavedBody` carries the open sprint's words (or null).
- Closing the app: after the renderer has flushed and before the database closes, the open sprint is ended at the earlier of now and its deadline. A sprint left open by a crash is ended at startup (after migrations, only when startup is healthy) at its `seen_at`.
- Renderer: a "Sprint" button in the writing bar opens a small panel: minutes (default 15), word target (optional), Start, and the recent results. While running, the footer shows time left, words (of target) and Stop, on every writing page of any novel. An app-level watcher ends the sprint when time is up even if the writer has left the editor: flush saves, finish, toast with the result.
- Tests: migration, service with a fake clock, shutdown and crash recovery, components with fake timers, e2e: start, type, stop, see the result; start, type, close the window mid-sprint, relaunch, result recorded with its words.
- This task changes a migration, saving and startup, so it gets an independent review.
