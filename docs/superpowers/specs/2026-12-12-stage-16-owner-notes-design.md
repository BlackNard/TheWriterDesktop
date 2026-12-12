# Stage 16: owner notes from the stage 15 build

Issues #141 (event arrows), #142 (light theme), #143 (ideas board), #144 (general notes).

## Event order arrows

An SVG layer behind the event cards draws one curve with an arrowhead from each event to the next, in order. It measures the cards, so it follows a dragged card, a resized window and both views. Colour comes from the accent token. It is decorative (`aria-hidden`); the numbers on the cards stay the accessible order. No animation, so reduced motion needs nothing extra.

## Calmer light theme

Only the light theme tokens change: a darker, warmer paper and surfaces, no pure white. A test computes contrast ratios from the token file and holds text at WCAG AA on every surface. The dark theme and the export stylesheets are untouched.

## Ideas board

The board view takes the module's full width and the remaining window height. Dragging the empty board pans it. A dragged card follows the pointer, the group outlines are recomputed while it moves, and it settles with a short transition that reduced motion turns off. Saved positions and arrow-key movement do not change.

## General notes

A new `notes` module, on by default, one section per novel.

**Model.** No existing row changes. A note keeps one home: a profile (as before) or, new, the general section (`parent_id` empty, or a general folder). Migration 017 adds `note_filings` (note, profile) for every further profile a note is filed under, and `note_sources` (note, import key, hashes) for re-import.

- A note is filed under its home profile and every filing row. A profile lists both: one note, not a copy.
- Unfiling removes the filing row. Unfiling the home profile moves the note to the general section.
- Moving a note into a general folder turns its home profile into a filing.
- Deleting a profile still deletes the notes at home in it, except notes also filed elsewhere, which move there.
- General folders nest, so vault folders survive. Deleting one moves its contents up and deletes nothing else.
- The general section lists every note of the novel, with an uncategorised filter, search, tags, backlinks and a graph.

**Vault import** moves to this section. Every Markdown file becomes a note in the matching folder; links between files and to profile names resolve. The per-file choice of character, chapter or idea goes away. On re-import a file already imported is skipped; a changed file updates its note unless the note was edited in the app, which is then kept. A note from the earlier import with the same title and text is adopted, not duplicated.

**Novel file** carries both new tables. Older files still import.

**Safety.** The migration creates two tables, appends the Notes section to each stored workspace layout once, changes no note, and runs after the usual backup. A novel file made before version 17 gets the section on import. It gets a test from a filled version 16 database.

## After the owner's first test

- The import goes under one folder named after the vault.
- Links are resolved as Obsidian does: by path or name (same folder first, then shortest path), aliases, embeds of notes, links to .md files and links in properties.
- Importing again also rewrites notes nobody edited when their links can now be resolved.
- Note blocks take the direction of the script most of their letters are in.
- The notes graph fits its window; the editor uses the window and the list can be hidden; scrollbars follow the theme.
