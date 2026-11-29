# Test issue 6: safe database upgrades

About 3 minutes. This change protects future upgrades, so nothing new should appear. You are checking that your existing library still works.

## Before you start
- Close every other copy of TheWriter.
- Run `TheWriter.exe` from this folder. Do not install anything.
- This build uses the same data as your issue 5 test, in `%APPDATA%\TheWriter`.

## Steps

| # | Do this | Expected | Pass? |
|---|---------|----------|-------|
| 1 | Open the app. | It starts with no error dialog, and your projects from the last test are listed. | |
| 2 | Open `Test`. | Your renamed sections and groups are still there. | |
| 3 | Go back to the library and create a Blank project called `Upgrade check`. | It opens with Manuscript, Notes, Search and Dashboard. | |
| 4 | Choose **Customize** and hide **Search**. Close the app and open it again. | The project is listed and **Search** is still hidden. | |
| 5 | Open **Settings**. | Your language and theme are as you left them. | |
| 6 | Choose **Back up now**. | "Backup saved." appears and the backup is listed. No backup is listed as made before an upgrade. | |
| 7 | Delete the project `Upgrade check` from the library and confirm. | It disappears and your other projects remain. | |
| 8 | Close the app and look in Task Manager. | No TheWriter process remains. | |

## Not part of this test
Failed upgrades, table rebuilds and pre-upgrade backups cannot happen yet because the database has not changed. Automated tests cover them, including six failed upgrades followed by a successful one.

## Report back
Reply with "all pass", or the step number, what you did and what happened. A screenshot helps.
