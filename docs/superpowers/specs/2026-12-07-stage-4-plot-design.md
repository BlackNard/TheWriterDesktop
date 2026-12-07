# Stage 4: plot planner (#68, #69, #70)

The Scenario page gets three more views beside Events and Scenes: Structure, Threads and Story timeline.

- Structure: beats from Three acts, Hero's journey or Save the Cat, or single beats of the writer's own. A beat has a name, a note and links to chapters and scene cards. Links are by item, so reordering never breaks them.
- Threads: named, coloured lines ticked per scene card in a table in reading order, filterable to one thread.
- Story timeline: scene cards placed in the order they happen, each with a free-text story time. Reading order is untouched. Moves are buttons, so it works by keyboard and right to left.

Migration 011 adds `plot_marks` (beats and threads), `plot_mark_items` and `story_places`. All cascade with their novel or item. The novel backup file (#78) must include them.

The three issues share one branch and one pull request because they share the tables and the service.
