import type { Migration } from '../migrate'

const SCHEMA = `
  CREATE TABLE writing_day_chapters (
    day TEXT NOT NULL,
    chapter_id TEXT NOT NULL REFERENCES items (id) ON DELETE CASCADE,
    PRIMARY KEY (day, chapter_id)
  );

  CREATE INDEX writing_day_chapters_by_chapter ON writing_day_chapters (chapter_id);
`

export const dayChapters: Migration = {
  version: 13,
  name: 'day-chapters',
  up(db) {
    db.exec(SCHEMA)
  }
}
