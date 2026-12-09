# Stage 12: Story bible and music player on the web app's design (#133)

Goal: replace the stage 11 layout, which the owner rejected, with the design of the web app (the-writer-front-end): list page, profile with underline tabs, Overview card with edit mode, notes workspace, graph and glossary, and the right slide-over music player.

Decisions
- The web look (steel blue, 4/8/12 radii) is applied only to the Story bible and Music through scoped tokens in `theme/web.css`; the rest of the app keeps its look.
- Data layer and IPC are unchanged except none; no migration. Chapter arc notes from the web Timeline are not ported (no data layer).
- Music: state of the panel lives in `state/musicPanel.ts`; the header toggle is in `Frame`. The audio element stays mounted when the panel is closed so playback continues.
- Not done: artist and duration columns, link title lookup, playlist rename and reorder.

Verification: unit tests for the Bible views and the dock, rewritten Bible e2e tests, music e2e test, full gate.
