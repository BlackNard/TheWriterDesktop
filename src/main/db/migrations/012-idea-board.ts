import type { Migration } from '../migrate'

const SCHEMA = `
  CREATE TABLE idea_cards (
    idea_id TEXT NOT NULL PRIMARY KEY REFERENCES ideas (id) ON DELETE CASCADE,
    x INTEGER,
    y INTEGER,
    colour TEXT NOT NULL DEFAULT 'none',
    group_name TEXT NOT NULL DEFAULT '',
    became_id TEXT REFERENCES items (id) ON DELETE SET NULL,
    became_kind TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE idea_links (
    first_id TEXT NOT NULL REFERENCES ideas (id) ON DELETE CASCADE,
    second_id TEXT NOT NULL REFERENCES ideas (id) ON DELETE CASCADE,
    PRIMARY KEY (first_id, second_id),
    CHECK (first_id < second_id)
  );

  CREATE INDEX idea_links_by_second ON idea_links (second_id);
`

export const ideaBoard: Migration = {
  version: 12,
  name: 'idea-board',
  up(db) {
    db.exec(SCHEMA)
  }
}
