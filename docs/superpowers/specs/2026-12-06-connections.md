# Connections, relationship map and graph (#66)

## Appears in

`bible:appearances` lists the chapters and scenes of the novel that name a profile, in manuscript order. A profile is named by its title and by the names in its "Other names" field. Matching works on the folded text (case, diacritics and Arabic letter variants ignored), on whole words only, and for Arabic names also allows the article and a one-letter prefix (و ف ب ل ك). It never opens a chapter in the interface; it reads the stored search text in the database.

Limit: Arabic pronoun suffixes are not matched, so add the spelling as another name when needed.

## Relationships

A relationship is a typed link between two profiles of the same novel, stored as an `item_links` row of kind `relation` whose label is the type ("sister of"). It reads source, label, target and shows on both profiles. Adding and removing use the existing `connections` calls. A profile can be related to itself never, and the same type between the same two profiles is stored once.

## Map and graph

`bible:graph` returns the relations between profiles and the links written in notes, with each note mapped up to the profile that owns it (self links and duplicates dropped).

- The relationship map shows characters and their relationships.
- The notes graph shows every profile, relationships as solid lines with the type, note links as dashed lines.

Positions come from a deterministic force layout in `src/shared/graphLayout.ts`, so a picture looks the same every time. Each picture comes with a list of the same connections for keyboard and screen reader users; a node opens its profile by click or Enter. Both open from the profile and live under `/project/:id/bible/map` and `/graph`.

## Not covered

No dragging of nodes, no zoom, and the layout is computed in the window rather than stored.
