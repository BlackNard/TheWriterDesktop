# Whole chapters and scene cards (issue 88)

Owner decision of 2026-12-02: a novel is written and read chapter by chapter. There are no parts. A scene is a planning card inside a chapter, numbered by its order, holding bullet points about its events and scenario.

## Data

A card keeps its points in the existing synopsis field, one point per line, and holds no text. The synopsis limit grows to 20000 characters so that joined notes fit.

Migration 3, in one transaction after a backup:

- Chapters become one list per project in reading order.
- Text in scenes is appended to its chapter in scene order, separated by scene breaks. A chapter without scene text is not rewritten.
- Each scene becomes a card. Its own name (unless it is a default such as "Scene 2"), synopsis, purpose and emotional goal become points.
- Notes written on a part move to the synopsis of its first chapter. A part with notes and no chapters becomes a chapter. Other parts are removed with their tags and links.

Part names without notes are not kept outside the backup.

## Interface

The manuscript lists chapters only. Each row opens its scene cards in place, and the chapter editor can show the same cards beside the text. Enter adds a point, Backspace on an empty point removes it, and cards move with buttons. Deleting a card with notes asks first.

Not verified by automation: how the cards look and feel, and Arabic by eye.
