# Test stage 1: foundation

New since your last test: chapter numbers and no profile photo (steps G and H, about 5 minutes). Steps A to F and 1 to 16 are the earlier checks.

## Before you start
- Close every other copy of TheWriter.
- Run `TheWriter.exe` from this folder. Do not install anything.
- Test builds share one library in `%APPDATA%\TheWriter`. If you ran the last stage build, nothing is upgraded this time. Coming from an older build, **the library is upgraded**: a copy is saved first, and older builds will no longer open it.

## New in this build

| # | Do this | Expected | Pass? |
|---|---------|----------|-------|
| G | Open **Manuscript** with a few chapters. Drag one to another place, move one with **Alt** and an arrow key, and switch to **Corkboard**. Then write in a chapter and open **Whole book**. | Every chapter shows its number, and the numbers follow the new order everywhere. | |
| H | Open **Settings**, then the Library. | There is no photo setting and no photo beside the greeting. Your name, daily goal and novel covers are as before. | |

## The writing desk

| # | Do this | Expected | Pass? |
|---|---------|----------|-------|
| A | Open the app. | The window opens maximized. Restoring and maximizing it again works. | |
| B | Judge the Library on your screen. | It fills the window, text is comfortable to read and nothing feels shrunk or stretched. | |
| C | Read the **Continue writing** panel, then choose **Continue writing**. | It shows the novel you edited last and the end of its text. You land where you can type at once. | |
| D | On the writing page, click low down in the empty part of the page. | The page fills the window height and the cursor goes into your text. | |
| E | Make the window narrow, then wide again. Switch to Arabic and dark. | The ideas column moves under your novels when narrow. Nothing overlaps or scrolls sideways, and Arabic is mirrored. | |
| F | Open **Menu**, **Scenario**, switch to the free board and drag some cards. Look at **Settings** and **Ideas** too. | Cards follow the mouse and do not cover each other by default. Pages use the width well. Cards you placed earlier keep their arrangement. | |

## Steps

| # | Do this | Expected | Pass? |
|---|---------|----------|-------|
| 1 | Open the app. Then open **Settings**. | Your novels are all in the Library. Settings lists a backup of type **Before upgrade**. | |
| 2 | In **Settings** type **Your name** and set **Daily word goal** to 300. Go back to the Library. | The greeting uses your name, and shows today's words against 300 with a bar. | |
| 3 | On a novel choose the pencil. Set **Genre**, **Time period**, **Target words**, **Deadline** and **Cover picture** (a real photo from your computer), then **Save**. | The card shows them, the cover looks good, and the deadline line gives words a day. | |
| 4 | Choose the pencil again, **Remove picture**, then **Cancel**. | The cover is still there. | |
| 5 | Choose **Continue** on the card, write a few sentences, and return to the Library. | You land where you can type at once. Words today, the streak and the card's progress went up. | |
| 6 | While writing in a chapter press **Ctrl+Shift+I**, type an idea and press **Escape**. | The box closes, you are still in your text, and the idea was kept. | |
| 7 | Press **Ctrl+Shift+I**, type half an idea and close the whole window. Open the app again. | The half idea is in **Ideas inbox**. | |
| 8 | In the Library type a line in **Capture an idea before it slips away** and press **Enter**. Click an idea in the inbox, change it and **Save idea**. Delete one. | Each change shows in the inbox, marked with its novel or **General**. | |
| 9 | Open a novel, then **Menu** and **Ideas**. | Only that novel's ideas are listed. **New idea** adds one. | |
| 10 | Judge the Library's look at your usual window size and a narrow one. | Comfortable to read, nothing overlaps. | |
| 11 | Press **Ctrl+K**, jump to a chapter, a scene card and another novel. Press **?**. | Everything is found, and the shortcut list is readable. | |
| 12 | Open **Menu**, **Scenario**. Add events and scenes, drag them, group scenes as a chapter label and colour it. | Dragging feels natural and nothing jumps back. | |
| 13 | In a chapter try **Whole book**, **Free writing**, **Focus mode** and **Find and replace**. | They behave as in your earlier test. | |
| 14 | Open **Menu**, **Customize**: hide and rename a section. Try **Templates**. | The menu changes as chosen and stays after a restart. | |
| 15 | Switch to Arabic and dark. Repeat steps 3, 6 and 8 briefly. | The layout is mirrored and the Arabic wording reads well. | |
| 16 | Close the app and look in Task Manager. | No TheWriter process remains. | |

## Not part of this test
The story bible, the idea board, writing goals and history, export and music come in later stages. Failed saves cannot be caused by hand; automated tests cover them.

## Report back
Reply with "all pass", or the step number, what you did and what happened. A screenshot helps.
