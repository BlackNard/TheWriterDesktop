# To-do list and manuscript search

Issue 61. Both open from the manuscript page header, one panel at a time, in place of the chapter details. The open panel and the search query of each novel are kept while the app runs.

## Search
It looks through chapter titles and chapter texts of one novel, after saving anything still pending. Matching ignores case, accents, Arabic vowel marks, hamza seats and the elongation stroke, and treats Arabic digits as Western ones. It matches parts of words, so a bare Arabic word is also found behind the article; a query typed with the article finds only words that carry it. A chapter shows up to 20 matches, the whole search up to 200; the counts stay complete. Free writing and planning cards are not searched.

Choosing a match opens the chapter with that match selected. If the text has changed since, the last remaining match is selected. A title-only hit opens the chapter.

## To-do list
Migration 008 adds a `tasks` table. A to-do goes with its novel and backups include it. Open to-dos come first, then done ones, each oldest first. Enter adds, edits save while typing, deleting asks first, and a to-do emptied by mistake gets its text back.

A to-do typed but not entered stays in its field while the app runs. Closing the window adds it to the list. If it cannot be saved, closing asks first, as for any unsaved text. A crash or a forced shutdown loses it.

Not verified by automation: how the panels look and feel, narrow windows, typing with an input method, and Arabic by eye.
