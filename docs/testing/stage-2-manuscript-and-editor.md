# Test stage 2: manuscript and editor

About 20 minutes. Everything below is new since your stage 1 test.

## Before you start
- Close every other copy of TheWriter.
- Run `TheWriter.exe` from this folder. Do not install anything.
- Test builds share one library in `%APPDATA%\TheWriter`. **This build upgrades the library**: a copy is saved first, and older builds will no longer open it.

## Steps

| # | Do this | Expected | Pass? |
|---|---------|----------|-------|
| 1 | Open the app, then **Settings**. Open a novel you already have. | Your novels and text are as before. Settings lists a backup of type **Before upgrade**. | |
| 2 | In **Manuscript**, add a synopsis to a chapter with the small button in its row. Type, then click straight on another chapter's synopsis button. Also try it in **Corkboard**. | The first click works. Both synopses are kept after closing and reopening the app. | |
| 3 | Open a chapter and write a few sentences, then delete some of them. | The footer shows words, characters, **This session** and **Today**. Session and today go up while writing and never down when you delete. | |
| 4 | Choose **Snapshots**, name one, **Take snapshot**, change the text, **Preview** it, **Restore**, then **Undo restore**. | The preview opens at its first lines. Restore brings the old text back, undo brings the newer one back, and a **Before restore** entry is listed. Nothing is lost. | |
| 5 | Choose **Readability** on an English chapter, then on an Arabic one. | The numbers look believable and the Arabic chapter shows **LIX** and vowel marks. Judge whether the measures are useful. | |
| 6 | Choose **Overused words** and change **Used more than**. | Repeated words are highlighted and listed. The text itself does not change. Judge the colour in light and dark. | |
| 7 | In **Manuscript** choose **Search**. Search an Arabic word without vowel marks, and an English word. Choose a result, then go back. | Matches are found, also with vowel marks or the article. The chapter opens with the word selected, and your search is still there when you return. | |
| 8 | Choose **To-do**, add a few lines with **Enter**, tick one, edit one, delete one, restart the app. | The list is kept per novel. Open items come first. | |
| 9 | In a chapter choose **Sprint**, set 1 minute and a word target of 20, **Start**, and write. Wait for the end. | The footer counts down and counts words. At the end a message gives the result and **Recent sprints** lists it. | |
| 10 | Start a 10 minute sprint, write a line and close the window. Open the app again and look at **Sprint**. | The line is kept and the sprint is in **Recent sprints** with its words. | |
| 11 | Judge the writing page at your usual window size and a narrow one, with a side panel open, **Focus mode** and **Find and replace**. | Comfortable to use. The top bar takes two rows at some widths: say if that bothers you. | |
| 12 | Switch to Arabic and dark. Repeat steps 4, 7 and 9 briefly. | The layout is mirrored and the Arabic wording reads well. | |

## Known and not fixed
- Undoing a deletion that was already saved counts those words as written again.
- **Today** updates at the next save or when you open a writing page, not by itself at midnight.
- **Whole book** shows a running sprint but cannot start one, and has no snapshots or readability.

## Not part of this test
The story bible, the plot planner tools, the idea board, writing goals and history, export and music come in later stages.

## Report back
Reply with "all pass", or the step number, what you did and what happened. A screenshot helps.
