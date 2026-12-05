import type { Migration } from '../migrate'

function refreshTags(row: 'new' | 'old'): string {
  return `
    UPDATE items_fts
    SET tags = coalesce((SELECT group_concat(search_tag, ' ') FROM item_tags WHERE item_id = ${row}.item_id), '')
    WHERE rowid = (SELECT seq FROM items WHERE id = ${row}.item_id);
  `
}

const SCHEMA = `
  CREATE TABLE items (
    seq INTEGER PRIMARY KEY,
    id TEXT NOT NULL UNIQUE,
    project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('manuscript', 'note', 'entity')),
    type_key TEXT NOT NULL,
    parent_id TEXT,
    position INTEGER NOT NULL DEFAULT 0,
    title TEXT NOT NULL,
    attributes TEXT NOT NULL DEFAULT '{}',
    direction TEXT NOT NULL DEFAULT 'ltr' CHECK (direction IN ('ltr', 'rtl')),
    word_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    search_title TEXT NOT NULL DEFAULT '',
    body_json TEXT,
    body_text TEXT NOT NULL DEFAULT '',
    search_body TEXT NOT NULL DEFAULT '',
    UNIQUE (id, project_id),
    FOREIGN KEY (parent_id, project_id) REFERENCES items (id, project_id) ON DELETE CASCADE
  );

  CREATE INDEX items_by_project ON items (project_id, kind, parent_id, position);
  CREATE INDEX items_by_parent ON items (parent_id, project_id);

  CREATE TABLE item_tags (
    item_id TEXT NOT NULL REFERENCES items (id) ON DELETE CASCADE,
    tag TEXT NOT NULL,
    search_tag TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'text')),
    PRIMARY KEY (item_id, tag, source)
  );

  CREATE TABLE item_links (
    source_id TEXT NOT NULL REFERENCES items (id) ON DELETE CASCADE,
    target_id TEXT NOT NULL REFERENCES items (id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('mention', 'relation')),
    label TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (source_id, target_id, kind, label),
    CHECK (source_id <> target_id)
  );

  CREATE INDEX item_links_by_target ON item_links (target_id);

  CREATE VIRTUAL TABLE items_fts USING fts5 (title, body, tags, tokenize = 'unicode61 remove_diacritics 2');

  CREATE TRIGGER items_fts_after_insert AFTER INSERT ON items BEGIN
    INSERT INTO items_fts (rowid, title, body, tags) VALUES (new.seq, new.search_title, new.search_body, '');
  END;

  CREATE TRIGGER items_fts_after_update AFTER UPDATE OF search_title, search_body ON items BEGIN
    UPDATE items_fts SET title = new.search_title, body = new.search_body WHERE rowid = new.seq;
  END;

  CREATE TRIGGER items_fts_after_delete AFTER DELETE ON items BEGIN
    DELETE FROM items_fts WHERE rowid = old.seq;
  END;

  CREATE TRIGGER item_tags_fts_after_insert AFTER INSERT ON item_tags BEGIN
    ${refreshTags('new')}
  END;

  CREATE TRIGGER item_tags_fts_after_update AFTER UPDATE ON item_tags BEGIN
    ${refreshTags('old')}
    ${refreshTags('new')}
  END;

  CREATE TRIGGER item_tags_fts_after_delete AFTER DELETE ON item_tags BEGIN
    ${refreshTags('old')}
  END;
`

export const items: Migration = {
  version: 2,
  name: 'items',
  up(db) {
    db.exec(SCHEMA)
  }
}
