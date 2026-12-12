# Test checklist: stage 16, your four notes

About 15 minutes. This build also holds stages 13 to 15.

## Open the sample data

Double-click **TheWriter with sample data.cmd** in this folder. It opens the app with made-up novels kept in the `sample-data` folder next to it. Your own library is not opened or changed. Double-clicking **TheWriter.exe** opens your own library.

Use the sample data first. Opening your own library with this build updates it (a backup is taken first), and an older build will then refuse to open it.

## 1. Arrows between events

Open **The Lamplighter of Saltmere**, then **Scenario**, **Events**.

1. In the list view an arrowhead leads from each event to the next.
2. Switch to **Free board**. Curved arrows join event 1 to 2, 2 to 3 and 3 to 4.
3. Drag an event around by its handle: the arrows follow it.
4. Check **حارس المنارة**: the arrows run from right to left.

## 2. Calmer light theme

Switch to the light theme and walk through a few screens. The paper should be softer and the text still easy to read. Exported PDF and Word pages stay white.

## 3. Ideas board

**Ideas**, **Board**.

1. The board fills the window.
2. Drag a card by any part of it. It follows the pointer smoothly, and its group outline moves with it.
3. Drag the empty background to move around the board.
4. Leave and come back: the cards are where you left them.

## 4. Notes

A new **Notes** section in the menu.

1. Set **Show** to **Uncategorised** to see the notes not filed anywhere. Several look like Obsidian imports.
2. Open one, choose **File under…** and pick a character or place. Open that profile in **Story bible**, **Notes**: the same note is there. Edit it in one place and see the change in the other.
3. In **File under…** choose **Create new character** or **Create new place**, type a name and press Enter.
4. In the profile, **Remove from this profile**: it leaves the profile and stays in **Notes**.
5. Write a note with a `[[` link and a `#tag`. Try **Search all notes**, **New folder** and **Notes graph**.
6. **Import from Obsidian** with your own vault, in the sample data first. Every note arrives in Notes with its folders, uncategorised. Import it again: nothing is added twice.

## 5. Your notes on the import (fourth build)

Import your vault into one of the sample novels.

1. Everything sits under one folder with your vault's name.
2. Arabic notes read from right to left, lists and headings included, while English lines in them stay left to right.
3. Click links inside notes. Each opens the right note; the back arrow returns you.
4. **Notes graph** shows the links, fits the window, and has zoom and fit buttons.
5. The writing area is larger, with no outline around it. The arrow at the top of the note list collapses it, and the arrow left in its place brings it back.
6. Scrollbars match the app in both themes, everywhere.
7. **Saved** stays at the bottom of the writing area, whatever the length of the note.
8. Move the cursor with the arrow keys up to a link, or click just beside it. It opens as `[[Name]]` so you can edit the name; move away and it is a link again. Clicking the link itself still opens the note, and no box is drawn around it.

If a link still does not open, tell us how it is written in Obsidian, for example `[[Name]]` or `[text](folder/file.md)`.

## What changed from before

- The Obsidian import moved from Story bible to Notes. It no longer asks where each note goes and no longer turns notes into chapters or ideas. You file them afterwards, and only under characters and places.
- Notes you had already written in profiles also appear in Notes.
- Deleting a note deletes it everywhere. **Remove from this profile** only unfiles it.

## Known limits

- Two different vaults whose folders have the same name are treated as one vault. A note with the same path in both, unedited in the app, would be replaced by the second one.
- Pictures and attachments in a vault are not imported.

## Reporting

Tell us the step that failed and what you saw.
