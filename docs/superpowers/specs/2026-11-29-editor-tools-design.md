# Editor tools

Issue 10. Behaviour follows the web app.

## Find and replace
- Opens with the toolbar button, Ctrl+F or Ctrl+H, starting from the selected words; Escape closes it.
- Enter and Shift+Enter step through matches. Match case is optional.
- Changed from the web app: a match may cross formatting, replacements keep the formatting of the replaced text, overlapping matches are replaced once, and replacing one moves past the new text.
- Replace and Replace all are each one undo step; Replace all returns to the text.
- The search starts at the caret, and closing the panel selects the current match.
- A non-breaking space matches a space. Arabic vowel marks and the elongation stroke are matched exactly; ignoring them is a follow-up.

## Typewriter mode
Keeps the caret's line in the middle of the window, with room above the first line and below the last. It does not scroll while text is selected or the mouse is down, and centres shortly after a click. It stays on when moving between chapters, until the app closes.

## Focus mode
Hides the sidebar, header and toolbars; the text, word count and save state remain. Escape closes the find panel first, then leaves focus mode. Leaving the editor ends it. The window is not made full screen.

## Not in this issue
Readability panel, overused words, snapshots.
