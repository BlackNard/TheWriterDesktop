# Manuscript module

Issue 8.

## Screen
- One outline of parts, chapters and scenes, shown as a list or as a corkboard of chapter cards. The chosen view is remembered on this computer.
- A row shows title, type, status and word count (including what it holds). Everything else (title, synopsis, purpose, emotional goal, container, move and delete) is in a details panel that opens on request.
- New items get a numbered default title, selected for renaming.

## Reordering
- Native drag and drop: before, after or inside a container. In the corkboard, chapter cards sit side by side, mirrored right to left.
- Keyboard: Alt with the up or down arrow on a title moves it among its siblings; the details panel has Move up, Move down and an Inside list for nesting. The new position is announced.
- The rules for allowed places live in `src/shared` and are checked again in the main process.

## Saving
- Typed fields save after a short pause, on leaving the field, and when the window closes (`state/autosave`). A failed save keeps the text, shows a banner on every screen and retries with growing pauses.
- Status and moves save at once and are awaited by flush on close.
- An empty title is never saved.

## Rejected
A drag-and-drop library: the native events cover one tree, and the keyboard path is separate anyway.
