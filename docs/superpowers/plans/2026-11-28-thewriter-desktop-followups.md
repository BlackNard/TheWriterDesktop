# TheWriter Desktop — follow-ups from Plan 1

## Must be done first

| Before | Item |
|--------|------|
| Manuscript autosave | No flush on window close for queued layout saves or typed names. |
| Manuscript autosave | Closing the app can close the database while a manual backup is running. |
| Any restore feature | Restoring must move `-wal` and `-journal` files with the database. |
| Manuscript editor | The production CSP forbids injected styles: turn off TipTap CSS injection. |

## Can wait

- The command palette has no characters, places or ideas yet; add them with the story bible and idea board.
- A failed upgrade can leave an older non-WAL library switched to WAL (data unaffected).
- A broken link that existed before an upgrade blocks every upgrade, and the message gives no way forward.
- Startup warnings are not logged and carry raw text; the daily backup runs only at startup; the damaged-library message gives no restore steps; startup detail lines are English.
- Temporary backup files left by a crash are never deleted.
- No permission request handler; window hardening is per window; `file:` `'self'` reach is unverified.
- `THEWRITER_HEADLESS` is honoured by packaged builds; a headless second launch can focus a visible first instance.
- Electron fuses are at defaults; there is no app icon; the installer is unsigned.
- Workspace changes do not update a project's "last updated" order.
- Find in the editor matches Arabic vowel marks and the elongation stroke exactly; `findFolded` in `shared/find.ts` can now ignore them there too.
- The Arabic article is decided for manuscript search by matching parts of words; the item search index (`items_fts`) still matches from the start of a word.
- Windows logoff or shutdown is not handled, so the last moments of typing may be lost.
- Focus can drop after dialog failures and after Add, Remove or move; dialogs lack `aria-describedby`; no Settings link inside a workspace; narrow windows squeeze the main area; stale or silent save-failure notices.
- Label trimming differs between module and group names; Arabic digits are inconsistent; Arabic wording needs a native review.
- Successful backup results expose full file paths to the renderer.
- Invisible bidi characters are written literally in `src/main/startupMessages.ts`; use `\u` escapes.
- The spell-check network test is meaningful only where Windows lacks German spell checking.
- `loadURL` failures are unhandled; migration version numbers are not validated; a failing rollback hides the original error.
- Unsaved changes in the novel card editor are discarded without asking when a shortcut, navigation or closing the window leaves the Library.
- Free writing stays editable while "Make it a chapter" runs; make it read-only while busy.
- A one-character idea can remain if the Library capture line is erased and the page is left by keyboard without the line losing focus.
- The Playwright worker crashed with code 3221226505, seen twice in full end-to-end runs on 2026-12-05; the cause is unknown and it did not recur in 150 repeated short tests.
- Undoing a deletion that was already saved counts those words again.
- A row synopsis can show a stale draft after a failed save and overwrite a later edit from Details.
- A failed sprint recovery shows the generic backup warning.
- Search time on a very large novel is unmeasured.
- The writing bar wraps to two rows.
- A to-do edited between Enter and the reply can be added twice.

## Not yet verified

- Running the installer, launching from the Start menu, reinstalling and uninstalling.
- The Arabic startup error dialog on screen.
- A non-headless launch of the final build.
