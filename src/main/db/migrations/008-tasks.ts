import type { Migration } from '../migrate'

const SCHEMA = `
  CREATE TABLE tasks (
    seq INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX tasks_by_project ON tasks (project_id);
`

export const tasks: Migration = {
  version: 8,
  name: 'tasks',
  up(db) {
    db.exec(SCHEMA)
  }
}
