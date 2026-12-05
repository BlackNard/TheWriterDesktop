# Items, links, tags and search

Issue 7. Migration 002.

## Tables
- `items`: one row per manuscript part, chapter or scene now; notes and entities later. `seq` is a stable integer key for the search index; `id` is the public key. A parent must belong to the same project, and deleting a parent deletes its branch.
- `item_tags`: tag per item, with its source (`manual` now, `text` for `#tag` syntax later).
- `item_links`: directed links (`mention` or `relation`) with a label. Both ends cascade. An item cannot link to itself.
- `items_fts`: FTS5 over title, text and tags, written only by triggers.

## Search folding
SQLite's tokenizer splits words at Arabic vowel marks. The app therefore stores folded copies (`search_title`, `search_body`, `search_tag`): Unicode decomposition, combining marks, tatweel and invisible characters removed, final yeh and teh marbuta unified, Arabic and Persian digits mapped to 0-9, lower case. Queries are folded the same way and matched by word prefix, so a word typed without the Arabic article does not find the word written with it; the search screen can revisit that. Changing the folding later needs the stored copies rebuilt.

## Text and counts
The editor document is stored as JSON. The main process checks its shape and size, derives the plain text and counts words (runs between spaces or dashes that contain a letter or digit). The renderer uses the same functions for live counts.

## Manuscript rules
Parts sit at the top. Chapters sit at the top or in a part. Scenes sit in a chapter. Positions run from 0 without gaps among siblings. A new item takes its parent's writing direction, or the project language's.

## IPC
`manuscript.*` and `connections.*`. Arguments are untrusted and validated in the services. Only manual relations can be created over IPC.

## Rejected
- Folding inside triggers: a long chain of SQL `replace` calls.
- Linking the search index to `rowid`: `VACUUM` may renumber it.

## Not in this issue
Search screen, mention indexing, `#tag` extraction, notes and entities.
