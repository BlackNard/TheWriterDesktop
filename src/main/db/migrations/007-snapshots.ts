import type { Migration } from '../migrate'

const SCHEMA = `
  CREATE TABLE snapshots (
    seq INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    item_id TEXT NOT NULL REFERENCES items (id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('manual', 'restore')),
    name TEXT NOT NULL,
    body_json TEXT NOT NULL,
    word_count INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX snapshots_by_item ON snapshots (item_id);
`

export const snapshots: Migration = {
  version: 7,
  name: 'snapshots',
  up(db) {
    db.exec(SCHEMA)
  }
}
