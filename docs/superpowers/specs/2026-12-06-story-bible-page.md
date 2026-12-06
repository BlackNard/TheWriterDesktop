# Story bible page

Issue 63. Stage 3. No migration.

## What a profile is
Characters, places and terms are items of kind `entity` with type key `character`, `location` or `term`. The old `world` and `event` types stay unused here. A place may sit inside one other place (a region); regions do not nest further. Characters and terms never have a parent. Deleting a place lifts its regions to the top level instead of deleting them.

## Service
`BibleService` (`bible.*` over IPC): list, create, rename, move, delete, search. Arguments are validated in the service. Search reuses the item search index (name and tags, word prefix, Arabic folded) and returns the ids of profiles only, never chapters.

## Screen
One page: a list on the side with three tabs, a search box and an add form, and the selected profile beside it. The route is `/project/:id/bible/:profileId`; an unknown profile returns to the list. The name is edited in place and saved when it loses focus or Enter is pressed; Escape puts the old name back. Deleting asks first. Searching shows matches of all kinds.

## Command palette
Characters, places and terms are listed in the palette as well, which closes the follow-up about the palette having no story bible entries.

## Not in this issue
Fields, questionnaire and images (64), notes (65), connections (66), editor side panel (67).
