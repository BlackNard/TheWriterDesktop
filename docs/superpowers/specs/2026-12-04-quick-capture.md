# Quick capture (issue 56)

## Screen

- Ctrl+Shift+I, the "Idea" button in the header or the palette opens a capture box on any page. It files the idea with the open novel, or in the general inbox; either can be chosen.
- The Library has a one-line capture field and the ideas inbox with every idea, newest first, each marked with its novel or "General".
- The Ideas page of a novel lists that novel's ideas. The idea board is Stage 5.
- Choosing an idea edits it; deleting asks first. "Open board" from the mockup waits for the board.

## Never lost

- Text is saved a moment after typing stops, using the autosave with retries and the close-time flush.
- Every way of closing the box keeps the idea. Only "Discard" throws a new one away. An idea closed with no text is removed; a pause while rewriting never removes it.
- A save that fails keeps retrying; closing the app while it fails shows the usual unsaved warning.

## Data

Migration 006 adds `ideas(id, project_id nullable, text, created_at, updated_at)`. `items` needs a project, and a general inbox has none, so captured ideas have their own table; the board can turn them into items later. Deleting a novel deletes its ideas. New frozen fixture `schema-5.sql`. The renderer chooses the id, so a retried save cannot duplicate an idea.
