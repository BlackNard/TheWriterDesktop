# Stage 10: Obsidian vault import (#129)

Story bible → Import from Obsidian reads the Markdown files of a folder. Nothing is saved until the writer has chosen a place for each note: a character, place or term profile, a note on a profile, an idea, a chapter, or nothing. Places are suggested from the folder name, the `type` property and tags, and can be set for a whole folder at once.

- The vault is only read. Hidden folders, links, unreadable files, files over 1 MB and anything past 2000 files are left out.
- The main process keeps what it read; the page sends back only choices, never paths to open.
- The import is one transaction. Imported chapters do not count as words written today.
- `[[links]]` between imported notes and profiles stay links; pictures, attachments and tables are not converted.
- A note can later be moved to another profile.
