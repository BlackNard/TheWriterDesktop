import type { Migration } from '../migrate'

const SCHEMA = `
  CREATE TABLE plot_marks (
    id TEXT NOT NULL PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('beat', 'thread')),
    position INTEGER NOT NULL,
    title TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    colour TEXT NOT NULL DEFAULT 'none'
  );

  CREATE INDEX plot_marks_by_project ON plot_marks (project_id, kind, position);

  CREATE TABLE plot_mark_items (
    mark_id TEXT NOT NULL REFERENCES plot_marks (id) ON DELETE CASCADE,
    item_id TEXT NOT NULL REFERENCES items (id) ON DELETE CASCADE,
    PRIMARY KEY (mark_id, item_id)
  );

  CREATE INDEX plot_mark_items_by_item ON plot_mark_items (item_id);

  CREATE TABLE story_places (
    item_id TEXT NOT NULL PRIMARY KEY REFERENCES items (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    moment TEXT NOT NULL DEFAULT ''
  );
`

export const plot: Migration = {
  version: 11,
  name: 'plot',
  up(db) {
    db.exec(SCHEMA)
  }
}
