# Story bible beside the text (#67)

The editor toolbar gets a "Story bible" button next to Snapshots and Sprint. It opens a side panel on the same row as the page, so the text stays where it is.

## Content

A selector chooses what the panel shows:

- Characters, Places, Terms: the profiles of this novel with a name filter; choosing one expands its filled-in fields, read only. Editing stays on the story bible page.
- Ideas: the ideas of this novel and the ones not yet assigned to any novel.
- Prompts: eight short writing prompts bundled with the app in English and Arabic.

## Saving is never interrupted

The panel state lives in the same component that owns the writing surface, next to the Snapshots and Sprint panels; the surface is keyed only by restores, so opening and closing the panel does not recreate the editor, move the cursor or touch the autosave queue. Tests assert that the editor stays alive and is the same element, that text typed before, between and after toggling is saved, and that a save in flight while the panel opens does not lose later typing. The panel is not remembered between sessions (like Snapshots).

## Not covered

Inserting a profile name or a prompt into the text, and editing profiles from the panel.
