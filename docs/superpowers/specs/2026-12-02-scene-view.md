# Scene cards on their own view (issue 92)

## Decision

The owner asked for scene cards on a separate view and chose, from a sketch:

- one chapter at a time, rather than a board of all chapters;
- cards hold characters, place and time, goal, conflict and outcome, a status and a colour;
- cards can be dragged between chapters, wait unplaced, and be searched and filtered.

Duplicating a card was offered and not chosen.

## View

`/project/:id/manuscript/scenes?chapter=<id|unplaced>`.

- A rail lists the chapters with their scene counts, then "Unplaced scenes". Each entry is a link and a drop target.
- The chosen chapter's cards are listed in sequence, large, with every field visible. Previous and next move through the chapters.
- Cards move earlier or later with buttons or by dragging their handle; "Move to" is the keyboard way to another chapter or to the unplaced list.
- Searching or filtering by status lists matching cards from every chapter. Results are links, not editable cards, so a card cannot vanish while being typed in. Opening a result shows its chapter with the card focused.

The chapter list now links to this view instead of opening cards inline. The writing screen keeps its compact side plan and links to the view.

## Data

No migration. Cards stay in `items`; the new values are keys in the `attributes` JSON with empty defaults, validated by the service: `heading`, `characters`, `place`, `time`, `goal`, `conflict`, `outcome`, `readiness` (`idea`, `ready`, `written`) and `colour` (`none`, `red`, `amber`, `green`, `blue`, `violet`).

A scene may now have no parent: that is an unplaced scene. Top-level manuscript items are therefore chapters and unplaced scenes, so anything that means "chapters" filters by type.

## Not done

Characters and places are typed text until the story bible exists.
