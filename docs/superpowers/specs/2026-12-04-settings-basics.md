# Settings basics (issue 55)

## Screen

One Settings page, top to bottom: your photo, your name, daily word goal, language, theme, backups. The Library greeting shows the name and photo, and the goal drives its progress bar.

## Behaviour

- The name saves a moment after typing stops. The goal saves only when finished, so part of a number is never stored. Both save on leaving the field, on Enter, on leaving the page and before the app closes. A failed save keeps the text, says so and retries.
- The goal is a whole number up to 100,000 in Western, Arabic or Persian digits. Empty turns it off. Anything else is explained and not saved.
- The photo applies at once. It is a PNG or JPEG up to 10 MB, checked and reduced like a cover.
- Language, theme and backups are unchanged.

## Data

No migration. Name and goal are rows in `settings`. The photo is one row in `assets` with kind `photo` and no project, so it survives deleting novels and is inside every backup.
