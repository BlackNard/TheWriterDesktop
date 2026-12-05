# Word tracking in the editor

Issue 58. The page sheet, toolbar, chapter word count, autosave, close protection and the daily total already existed.

## Numbers
The footer of a writing page shows words, characters, the words of this session and the words of today, with the daily goal when one is set. The whole-book header shows the session and today next to its word total.

- Characters are Unicode code points without line breaks, combining marks (Arabic vowel marks included) and invisible format characters. Spaces count.
- A save reports what it added to today (`gained`) and the total of today across all novels (`wordsToday`). Deletions add nothing, and text moved by the app, such as free writing made into a chapter, is not typed and adds nothing.
- The session is the sum of what saves added since the app started. It is not stored.
- Today and the goal are read when a writing page opens. Every save refreshes today, and an older answer never replaces the total of a newer save. A new day starts from zero.
- Session and today follow saves, so they trail typing by the autosave pause.

Words typed again after being deleted count again, and so does undoing a deletion that was already saved. "Today" refreshes at the next save or when a writing page opens, not at midnight by itself.

Not verified by automation: how the footer and header look and wrap in a narrow window, Arabic by eye, and a day changing while the app is open.
