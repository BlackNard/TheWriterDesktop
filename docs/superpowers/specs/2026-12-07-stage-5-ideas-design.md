# Stage 5: idea board and prompts (#71, #72, #73)

The Ideas page has three views: List, Board and Prompts.

- Board: the novel's ideas as cards on a scrolling canvas. Cards move by dragging the handle or with the arrow keys, take a colour and a group name (cards of one group are framed together) and connect to other cards. Drawn in SVG so no inline styles are needed.
- Turn into: chapter (text as body, not counted as words written today), scene card (text as synopsis), character or place (new profile with the text as a note), or a note on an existing profile. The card keeps a link to what it became; deleting that item frees the idea.
- Prompts: two offline decks, writing prompts and what-if questions, in English and Arabic; a card can be kept as an idea. Character and place questionnaires already feed profiles (stage 3).

Migration 012 adds `idea_cards` and `idea_links`; both go with their idea.
