# Test stage 1: write a manuscript

About 15 minutes.

## Before you start
- Close every other copy of TheWriter.
- Run `TheWriter.exe` from this folder. Do not install anything.
- Test builds share one library in `%APPDATA%\TheWriter`. **This build upgrades your test library to the new format.** A copy is saved first, but earlier test builds will no longer open the library.

## Steps

| # | Do this | Expected | Pass? |
|---|---------|----------|-------|
| 1 | Open the app, then **Settings**. | No error. Your projects are there, and a backup of type **Before upgrade** is listed. | |
| 2 | Create a Blank project called `Stage 1`. Choose **New part**, then **New chapter** twice. | Each appears in the outline with its details open and the title selected. | |
| 3 | Drag one chapter onto the middle of the part, then drag the other above and below things. | The marker shows where it will land, and it lands there. | |
| 4 | Click a chapter title. Hold **Alt** and press the up and down arrows. | It moves one place at a time. | |
| 5 | In **Details**, type a synopsis, purpose and emotional goal, set a status, and use **Add scene to** on a chapter. Choose **Corkboard**. | Cards show the synopsis and status. The layout is comfortable to read. | |
| 6 | Choose **Write** (the pencil) on a chapter. Write a few real paragraphs, with a heading, bold, a list and centring. Paste some text from Word or a web page. | Typing feels natural, **Words:** counts, **Saved** follows your pauses, and pasted text looks sensible. | |
| 7 | Type a sentence and close the window immediately. Open the app and that chapter again. | The sentence is there. | |
| 8 | Type a sentence, then at once choose **Next**, then **Back to library**, open another project and come back. | Nothing is missing. | |
| 9 | Open **Find and replace** (Ctrl+F). Replace one word, then **Replace all**, then **Undo** twice. | Matches are highlighted and each undo reverses one replacement step. | |
| 10 | Turn on **Typewriter mode** and write near the end of a long chapter. | The line you write stays near the middle without jumping annoyingly. | |
| 11 | Choose **Focus mode**, write, then press **Escape**. | Only the text and word count remain, then everything returns. | |
| 12 | On one chapter choose **Right to left** and write Arabic with punctuation and an English word. | The cursor, punctuation and lists behave correctly. Other chapters stay left to right. | |
| 13 | In **Settings** choose Arabic. Repeat steps 3, 5, 9 and 11 briefly. | The layout is mirrored, cards drag correctly and the Arabic wording reads well. | |
| 14 | Delete the part from **Details** and confirm. | The warning counts what is inside, and it all disappears. | |
| 15 | Close the app and look in Task Manager. | No TheWriter process remains. | |

## Not part of this test
Visual design (a later stage), search across the manuscript, snapshots, statistics, export. Failed saves cannot be caused by hand; automated tests cover them.

## Report back
Reply with "all pass", or the step number, what you did and what happened. A screenshot helps.
