# Chapter snapshots

Issue 59. A chapter or the free writing page can be kept as it is and brought back later.

## Storage
Migration 007 adds a `snapshots` table. A snapshot is a copy of the stored text with a name, its word count and its date. It goes with its chapter and with its novel. Backups include it.

## Panel
"Snapshots" in the writing bar opens a panel beside the page. A snapshot without a name takes the date and time. Each entry can be previewed read-only, restored or deleted. The whole-book view has no panel.

## Restoring
Restoring asks first. The pending autosave is flushed, the text on screen is kept as a "Before restore" snapshot and the old text is written, both in one transaction. Restored words are not counted as written. "Undo restore" brings that snapshot back.

- If the pending text cannot be saved, nothing is restored.
- While a restore runs the editor accepts no changes and saves nothing, opening the same text waits, and closing the window waits.
- Afterwards the page is built anew from the restored text, so the editor's own undo history starts again.
- A snapshot this version cannot read is not restored.

"Before restore" snapshots stay until deleted.

Not verified by automation: how the panel and preview look and feel, narrow windows, and Arabic by eye.
