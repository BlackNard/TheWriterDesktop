# Writing desk: a Library that fills the window

Issue 105. Waiting for the owner's approval.

## Why
In the stage test the interface felt shrunk. On a 2560 px wide window the Library stopped at 1024 px, most text was 14 px and covers were thumbnails. The window also opened at 1280 by 800.

## Approaches
| Approach | Trade-off | |
|----------|-----------|---|
| Writing desk: continue panel, shelf of covers, ideas column | Rebuilds the Library | Chosen by the owner |
| Today's layout, wider with larger sizes | Less work; few novels still leave an empty page | Not chosen |
| Permanent sidebar instead of the slide-out menu | Fills width; undoes the agreed frame | Not offered for building |

## Design
- The window opens maximized.
- Type grows with the window: root size from 16 px to 19 px; interface text 15 and 14 at the small end; header 3.5 rem.
- Library, wide window: two columns. Main: greeting with today's words, goal bar and streak; continue panel; shelf. Side (22 rem, full height): capture line and ideas inbox. Below 60 rem the side column moves under the main column.
- Continue panel: the most recently edited novel that has a chapter, with its cover, title, chapter, the last lines of that chapter and "Continue writing". Hidden when no novel has a chapter.
- Shelf: covers at 2 by 3, up to 12.5 rem wide, with title, genre, words, progress, deadline, continue link, edit and delete underneath. The card editor spans the shelf.
- Scenario, Settings and Ideas pages widen to 80 rem and take the larger type.
- Writing page: larger type, the same comfortable line length, and the page fills the window height.
- Paper and ink colours, fonts, the slide-out menu and every existing action stay.

## Data
No migration. The last lines are read from the chapter's saved text through the existing manuscript read.

## Proof
Component tests for the continue panel (choice of novel, empty chapter, no chapters, failed read), end-to-end steps for continue writing and for the layout at a wide and a narrow size, headless screenshots in light, dark and Arabic.
