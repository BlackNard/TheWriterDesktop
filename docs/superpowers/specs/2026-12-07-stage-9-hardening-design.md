# Stage 9: hardening, recovery and accessibility (#81, #82, #83)

- An app icon, Electron fuses (no run-as-Node, no Node options or inspector, load only from the archive), refusal of every permission except writing to the clipboard, and no new windows or webviews from any contents.
- Every startup failure shows translated recovery steps. Failures and warnings are written to `logs/thewriter.log` in the data folder.
- Confirmations have a description, focus stays in the page when the focused item is removed or moved, Settings is reachable from the workspace menu, and the window has a minimum size.
