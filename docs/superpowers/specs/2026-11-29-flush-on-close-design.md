# Flush pending edits on close

Issue 5. Approved by the owner on 2026-11-29.

## Behaviour
1. Closing the window or quitting is paused while the renderer flushes.
2. The renderer commits the focused name field, runs registered flush tasks (manuscript autosave will register here) and waits for every save in flight.
3. The main process waits for a running backup before flushing, flushes again if another backup started meanwhile, closes the window, then closes the database.
4. If a save fails or the renderer does not answer within 5 seconds, or a backup is still running after 15 seconds, a dialog in the app language offers Keep open (default) or Close anyway. Headless runs log the problem and close.

## Approaches
- Main pauses the close and asks the renderer to flush (chosen).
- Page unload events: cannot wait for a database save. Rejected.
- Synchronous save on every keystroke: blocks the window. Rejected.

## Limits
- Forms that need a button (new project, project rename, new group name, template name) are not auto-saved.
- Windows logoff or shutdown may not allow the flush to finish.
- A window still loading, with nothing to save, closes without asking.
