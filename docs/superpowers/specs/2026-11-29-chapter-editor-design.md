# Chapter editor

Issue 9.

## Editor
- TipTap 3 (`core`, `react`, `pm`, `starter-kit`, `extensions`), all MIT, exact versions. No Pro or cloud packages.
- `injectCSS` is off and the ProseMirror base styles live in `base.css`.
- Alignment is a `data-align` attribute with logical values, because the policy forbids style attributes. Links are disabled until entity links exist.
- Chapters and scenes open at `/project/:projectId/manuscript/:itemId`.
- Writing direction is stored per item and independent of the interface language.

## Saving
- Every change queues the document in `state/autosave`: saved after a short pause, at least every five seconds while typing, on leaving the editor, on Ctrl+S and when the window closes.
- The queue lives outside the screen, so navigation or project switch does not drop it. Reopening an item with unsaved text shows that text.
- A failed save shows "Not saved" in the editor and a banner on every screen, and retries.
- A document the editor cannot read is shown as an error and never opened for editing, so autosave cannot overwrite it.

## Not in this issue
Entity links, snapshots, session word goals, readability and overused words.

## Pasting
Style attributes and style sheets are removed from pasted or dropped HTML before the editor reads it, because the policy reports them. Bold, italic, underline, strikethrough, centring and justification written as styles are kept as editor formatting.
