import type { Migration } from '../migrate'

const SCHEMA = `
  CREATE TABLE ideas (
    id TEXT NOT NULL PRIMARY KEY,
    project_id TEXT REFERENCES projects (id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX ideas_by_project ON ideas (project_id);
`

export const ideas: Migration = {
  version: 6,
  name: 'ideas',
  up(db) {
    db.exec(SCHEMA)
  }
}
