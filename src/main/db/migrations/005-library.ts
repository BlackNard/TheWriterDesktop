import type { Migration } from '../migrate'

const SCHEMA = `
  ALTER TABLE projects ADD COLUMN genre TEXT NOT NULL DEFAULT '';
  ALTER TABLE projects ADD COLUMN period TEXT NOT NULL DEFAULT '';
  ALTER TABLE projects ADD COLUMN target_words INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE projects ADD COLUMN deadline TEXT NOT NULL DEFAULT '';
  ALTER TABLE projects ADD COLUMN last_chapter_id TEXT;

  CREATE TABLE assets (
    id TEXT NOT NULL PRIMARY KEY,
    project_id TEXT REFERENCES projects (id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('cover', 'photo')),
    mime TEXT NOT NULL,
    bytes BLOB NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE UNIQUE INDEX assets_one_cover ON assets (project_id) WHERE kind = 'cover';
  CREATE INDEX assets_by_project ON assets (project_id);

  CREATE TABLE writing_days (
    project_id TEXT NOT NULL,
    day TEXT NOT NULL,
    words INTEGER NOT NULL,
    PRIMARY KEY (project_id, day)
  );

  CREATE INDEX writing_days_by_day ON writing_days (day);
`

export const library: Migration = {
  version: 5,
  name: 'library',
  up(db) {
    db.exec(SCHEMA)
  }
}
