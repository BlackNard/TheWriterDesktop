# Stage 7: export and novel files (#76, #77, #78)

Export on the Manuscript page saves the whole book or one chapter as PDF, Word or a folder of Markdown files, or the whole novel as one backup file (`.twnovel`). Import is on the Library and always creates a new novel.

- PDF: the book is laid out as HTML and printed by a hidden window with scripts off, with the shipped fonts embedded; cover, title page with the name from Settings, one chapter per page, first-line indent, each chapter in its own direction.
- Word: written directly (no library), with headings, direction, links and simple lists. The cover is not embedded.
- Novel file: the novel's rows as JSON. Import gives every record a new id, refuses references to anything outside the file and runs in one transaction. Daily word history is not carried, so words are never counted twice.
