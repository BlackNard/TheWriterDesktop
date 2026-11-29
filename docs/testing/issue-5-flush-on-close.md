# Test issue 5: nothing is lost when you close the app

Pull request 40. About 5 minutes.

## Before you start
- Close every other copy of TheWriter.
- Run `TheWriter.exe` from this folder. Do not install anything.
- This build keeps its data in `%APPDATA%\TheWriter`.
- "Close" below means the X button at the top of the window.

## Steps

| # | Do this | Expected | Pass? |
|---|---------|----------|-------|
| 1 | Create a Novel project called `Test`. | The project opens with its sections. | |
| 2 | Choose **Customize**. In the name box for **Notes**, type `Ideas`. Do not press Enter or click elsewhere. Close the app. | It closes within a second or two, with no dialog. | |
| 3 | Open the app again and open `Test`. | The section is called **Ideas**. | |
| 4 | In **Customize**, create a group called `Research`. Then type `Sources` over the group's name and close the app at once, without pressing Enter. | It closes with no dialog. | |
| 5 | Open the app again and open `Test`. | The group is called **Sources**. | |
| 6 | Open **Settings** from the library, choose **Back up now**, and close the app immediately. | It closes. | |
| 7 | Open the app and go to **Settings**. | The new backup is listed. | |
| 8 | Switch the language to Arabic. Repeat steps 2 and 3 with another section. | Same results, laid out right to left. | |
| 9 | Close the app and look in Task Manager. | No TheWriter process remains. | |

## Expected not to be saved
A half-filled new project, or a project rename, new group name or template name that you have not confirmed with its button.

## Not part of this test
The "changes were not saved" dialog cannot be triggered by hand; automated tests cover it. If you ever see it, note what you did.

## Report back
Reply with "all pass", or the step number, what you did and what happened. A screenshot helps.
