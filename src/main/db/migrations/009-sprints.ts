import type { Migration } from '../migrate'

const SCHEMA = `
  CREATE TABLE sprints (
    seq INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    started_at TEXT NOT NULL,
    seconds INTEGER NOT NULL,
    target_words INTEGER NOT NULL,
    words INTEGER NOT NULL DEFAULT 0,
    seen_at TEXT NOT NULL,
    ended_at TEXT
  );

  CREATE INDEX sprints_by_project ON sprints (project_id);
  CREATE UNIQUE INDEX sprints_one_open ON sprints (ended_at IS NULL) WHERE ended_at IS NULL;
`

export const sprints: Migration = {
  version: 9,
  name: 'sprints',
  up(db) {
    db.exec(SCHEMA)
  }
}
