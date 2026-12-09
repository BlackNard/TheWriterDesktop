# Story bible: focused views and a notes workspace

Issue: #131. Owner feedback on the stage 3 build: one long profile page, writing a note meant scrolling, the gallery shared the page with everything else, and the Delete button wrapped to two lines.

## Decision
A profile is split into views, one task each, chosen by tabs under the name. The tab is kept in the address (`?tab=notes`), so links, the palette and the browser history open the right view and a reload keeps it.

| Kind | Views |
|------|-------|
| Character | Overview, Notes, Graph, Timeline, Images |
| Place | Overview, Notes, Graph, Images |
| Term | Overview, Notes, Graph, Images |

- **Overview**: fields in two columns (long text full width), tags, questionnaire.
- **Notes**: a workspace. Left: New note, New folder, template menu, tag filter, folders and notes, notes that link to the profile. Right: the open note with its title, folder and move menus and the editor. Nothing above the buttons, so no scrolling to write.
- **Graph**: relationships (add and remove), places and terms also show where they appear, the relationship map (characters) or notes graph (places, terms) drawn in place, with links to the full pages.
- **Timeline** (characters): the chapters and scenes that name the character.
- **Images**: the gallery and its upload.

Links that lead to a note open the Notes view; links between related profiles open the Graph view.

## Obsidian feel
Quiet title that is a plain heading until focused, no border around the page, a wide readable column, `[[` suggestions, `#tags`, backlinks beneath the note, markdown shortcuts of the editor.

## Buttons and layout
Buttons never wrap their label. Delete in the profile header and note header is an outlined danger button that fills on hover; the primary action in a list is solid. Smaller padding in headers. Right to left and dark mode use the same tokens; the workspace uses logical properties so it mirrors.

## Not changed
Data, IPC, import and export, the full relationship map and notes graph pages, the editor side panel.
