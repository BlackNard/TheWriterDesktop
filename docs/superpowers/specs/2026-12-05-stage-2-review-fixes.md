# Stage 2 review fixes

Issue 39.

- A row synopsis left by a press elsewhere is saved at once but closes only after the press is released, so the row does not shrink under the pointer. Leaving it with the keyboard closes it at once. When only the window loses the focus, it saves and stays open.
- The warning for deleting a chapter says its snapshots go too.
- The manuscript page keeps its open side panel and search query per novel while the app runs; the search runs again on the way back.
- Opening "Sprint" does not forget the reading aid: closing the panel or starting a sprint brings it back.
- A sprint left open by a crash never ends after its time.
- A failed load of the running sprint is tried again every 5 seconds until it succeeds.

Not verified by automation: a real switch to another window (the tests send the field the same event without moving the focus), dragging or opening a status list straight from an open synopsis, and Arabic wording by eye.
