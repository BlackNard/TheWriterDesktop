# Scenario page (issue 94)

## Decision

Planning is separate from writing. The owner asked for a timeline and scenario page used as a planning sheet before chapters are written:

- two views, events and scenes, both made of cards;
- events and scenes are not connected to each other or to the written chapters;
- event cards hold a title, bullet points and a colour, shown as a numbered sequence or on a free board;
- scene cards keep all their fields, form one sequence, and consecutive scenes may be grouped under a chapter label.

This replaces the scene view of issue 92 and the scene entry points on the manuscript page and the chapter editor.

## Views

`/project/:id/plot` and `/plot/events` show events; `/plot/scenes` shows scenes. The module keeps the id `plot` and is titled "Scenario".

- Events sequence: cards move by dragging or with buttons. Search lists matches; opening one focuses its title.
- Events board: each card has a place, moved by pointer or with the arrow keys on its handle, mirrored right to left. A card without a place gets the first empty slot, which is then saved. Moving never changes the sequence. The chosen mode is remembered on the device.
- Adding a card clears the search and filter so the new card is visible. "Move to" waits for Enter when the choices are stepped through with the keyboard.
- Scenes: numbering runs through labels and free scenes. Labels are renamed, moved as a block and removed without deleting their scenes.

## Colour and dragging (issue 96)

- Labels take the same five colours as cards; the colour tints the whole group.
- A card or label can be grabbed anywhere that is not a field or button. The element becomes draggable only for such a press, so selecting text in a field still works. The free board uses pointer movement with the same rule.
- Dropping a scene on the top third of a label places it before the label, elsewhere on the header inside it. While dragging in the scenes view a strip at the bottom moves the card to the end, outside any label.

## Data

Cards stay in `items` with kind `manuscript`, so the service, store and autosave are shared. New types: `scenegroup` (a label, top level) and `event` (top level). A scene's parent is nothing or a `scenegroup`. `boardX` and `boardY` are whole numbers from 0 to 20000 in `attributes`.

`groupScenes` accepts only free scenes that follow each other; `ungroup` puts the scenes where the label was. Both run in one transaction.

## Migration 004

For each project with scene cards: one label per chapter that has scenes, titled after the chapter, in chapter order; unplaced scenes follow as free scenes; the Scenario page is added to the menu or shown again, with the `event` entity type it requires. Chapters and their text are untouched, and the usual backup is taken first. `schema-3.sql` is the frozen starting point for the upgrade tests.

## Not done

The structure planner and plot threads (stage 4). Links from cards to characters or places wait for the story bible.
