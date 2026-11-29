CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT, applied_at TEXT);

CREATE TABLE projects (
  id TEXT NOT NULL PRIMARY KEY,
  title TEXT NOT NULL,
  blueprint_id TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT 'en',
  settings TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE entity_types (
  project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  label_key TEXT NOT NULL,
  icon TEXT NOT NULL,
  parent_key TEXT,
  fields TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (project_id, key)
);

CREATE TABLE workspaces (
  project_id TEXT NOT NULL PRIMARY KEY REFERENCES projects (id) ON DELETE CASCADE,
  layout TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE layout_templates (
  id TEXT NOT NULL PRIMARY KEY,
  name TEXT NOT NULL,
  layout TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE settings (
  key TEXT NOT NULL PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT INTO schema_migrations VALUES (1, 'core', '2026-11-28T10:00:00.000Z');
INSERT INTO projects VALUES ('11111111-1111-4111-8111-111111111111', 'رواية 😀', 'novel', '', 'ar', '{}', '2026-11-28T10:00:00.000Z', '2026-11-28T10:00:00.000Z');
INSERT INTO entity_types VALUES ('11111111-1111-4111-8111-111111111111', 'character', 'entityType.character.label', 'user', NULL, '[]');
INSERT INTO workspaces VALUES ('11111111-1111-4111-8111-111111111111', '{"version":1,"groups":[{"id":"g1","label":"Research"}],"modules":[{"moduleId":"notes","groupId":"g1","hidden":false,"label":"Ideas"}]}', '2026-11-28T10:00:00.000Z');
INSERT INTO layout_templates VALUES ('22222222-2222-4222-8222-222222222222', 'Mine', '{"version":1,"groups":[],"modules":[]}', '2026-11-28T10:00:00.000Z');
INSERT INTO settings VALUES ('language', 'ar');

CREATE TABLE items (
  seq INTEGER PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('manuscript', 'note', 'entity')),
  type_key TEXT NOT NULL,
  parent_id TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  body_json TEXT,
  body_text TEXT NOT NULL DEFAULT '',
  attributes TEXT NOT NULL DEFAULT '{}',
  direction TEXT NOT NULL DEFAULT 'ltr' CHECK (direction IN ('ltr', 'rtl')),
  word_count INTEGER NOT NULL DEFAULT 0,
  search_title TEXT NOT NULL DEFAULT '',
  search_body TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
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

  UPDATE items_fts
  SET tags = coalesce((SELECT group_concat(search_tag, ' ') FROM item_tags WHERE item_id = new.item_id), '')
  WHERE rowid = (SELECT seq FROM items WHERE id = new.item_id);

END;

CREATE TRIGGER item_tags_fts_after_update AFTER UPDATE ON item_tags BEGIN

  UPDATE items_fts
  SET tags = coalesce((SELECT group_concat(search_tag, ' ') FROM item_tags WHERE item_id = old.item_id), '')
  WHERE rowid = (SELECT seq FROM items WHERE id = old.item_id);

  UPDATE items_fts
  SET tags = coalesce((SELECT group_concat(search_tag, ' ') FROM item_tags WHERE item_id = new.item_id), '')
  WHERE rowid = (SELECT seq FROM items WHERE id = new.item_id);

END;

CREATE TRIGGER item_tags_fts_after_delete AFTER DELETE ON item_tags BEGIN

  UPDATE items_fts
  SET tags = coalesce((SELECT group_concat(search_tag, ' ') FROM item_tags WHERE item_id = old.item_id), '')
  WHERE rowid = (SELECT seq FROM items WHERE id = old.item_id);

END;

INSERT INTO schema_migrations VALUES (2, 'items', '2026-11-29T10:00:00.000Z');
INSERT INTO items (id, project_id, kind, type_key, parent_id, position, title, body_json, body_text, attributes, direction, word_count, search_title, search_body, created_at, updated_at) VALUES ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 'manuscript', 'part', NULL, 0, 'الجزء الأول', NULL, '', '{"status":"draft","synopsis":"","purpose":"","emotionalGoal":""}', 'rtl', 0, 'الجزء الاول', '', '2026-11-29T10:00:00.000Z', '2026-11-29T10:00:00.000Z');
INSERT INTO items (id, project_id, kind, type_key, parent_id, position, title, body_json, body_text, attributes, direction, word_count, search_title, search_body, created_at, updated_at) VALUES ('44444444-4444-4444-8444-444444444444', '11111111-1111-4111-8111-111111111111', 'manuscript', 'chapter', '33333333-3333-4333-8333-333333333333', 0, 'Arrival', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"The quiet harbour"}]}]}', 'The quiet harbour', '{"status":"revision","synopsis":"She arrives","purpose":"","emotionalGoal":""}', 'ltr', 3, 'arrival', 'the quiet harbour', '2026-11-29T10:00:00.000Z', '2026-11-29T10:00:00.000Z');
INSERT INTO items (id, project_id, kind, type_key, parent_id, position, title, body_json, body_text, attributes, direction, word_count, search_title, search_body, created_at, updated_at) VALUES ('55555555-5555-4555-8555-555555555555', '11111111-1111-4111-8111-111111111111', 'manuscript', 'scene', '44444444-4444-4444-8444-444444444444', 0, 'المشهد', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"بَحْرٌ هادئ"}]}]}', 'بَحْرٌ هادئ', '{"status":"draft","synopsis":"","purpose":"","emotionalGoal":""}', 'rtl', 2, 'المشهد', 'بحر هادي', '2026-11-29T10:00:00.000Z', '2026-11-29T10:00:00.000Z');
INSERT INTO item_tags (item_id, tag, search_tag) VALUES ('44444444-4444-4444-8444-444444444444', 'Sea', 'sea');
INSERT INTO item_links (source_id, target_id, kind, label) VALUES ('55555555-5555-4555-8555-555555555555', '33333333-3333-4333-8333-333333333333', 'relation', 'Setting');
