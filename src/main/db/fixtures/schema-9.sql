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

INSERT INTO schema_migrations VALUES (1, 'core', '2026-12-02T10:00:00.000Z');
INSERT INTO projects VALUES ('11111111-1111-4111-8111-111111111111', 'Story', 'blank', '', 'en', '{}', '2026-12-02T10:00:00.000Z', '2026-12-02T10:00:00.000Z');
INSERT INTO workspaces VALUES ('11111111-1111-4111-8111-111111111111', '{"version":1,"groups":[],"modules":[{"moduleId":"manuscript","groupId":null,"hidden":false,"label":null},{"moduleId":"ideas","groupId":null,"hidden":false,"label":null},{"moduleId":"plot","groupId":null,"hidden":false,"label":null}]}', '2026-12-02T10:00:00.000Z');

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

INSERT INTO schema_migrations VALUES (2, 'items', '2026-12-02T10:00:00.000Z');
INSERT INTO schema_migrations VALUES (3, 'chapters', '2026-12-02T10:00:00.000Z');
INSERT INTO schema_migrations VALUES (4, 'scenario', '2026-12-03T10:00:00.000Z');
INSERT INTO entity_types (project_id, key, label_key, icon, parent_key, fields) VALUES ('11111111-1111-4111-8111-111111111111', 'event', 'entityType.event.label', 'calendar', NULL, '[]');
INSERT INTO items (id, project_id, kind, type_key, parent_id, position, title, body_json, body_text, attributes, direction, word_count, search_title, search_body, created_at, updated_at) VALUES ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 'manuscript', 'chapter', NULL, 0, 'Arrival', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"The quiet harbour"}]}]}', 'The quiet harbour', '{"status":"draft","synopsis":""}', 'ltr', 3, 'arrival', 'the quiet harbour', '2026-12-03T10:00:00.000Z', '2026-12-03T10:00:00.000Z');
INSERT INTO items (id, project_id, kind, type_key, parent_id, position, title, body_json, body_text, attributes, direction, word_count, search_title, search_body, created_at, updated_at) VALUES ('55555555-5555-4555-8555-555555555555', '11111111-1111-4111-8111-111111111111', 'manuscript', 'chapter', NULL, 1, 'Departure', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Gone"}]}]}', 'Gone', '{"status":"draft","synopsis":""}', 'ltr', 1, 'departure', 'gone', '2026-12-03T10:00:00.000Z', '2026-12-03T10:00:00.000Z');
INSERT INTO items (id, project_id, kind, type_key, parent_id, position, title, body_json, body_text, attributes, direction, word_count, search_title, search_body, created_at, updated_at) VALUES ('88888888-8888-4888-8888-888888888888', '11111111-1111-4111-8111-111111111111', 'manuscript', 'scenegroup', NULL, 2, 'Act one', NULL, '', '{"colour":"green"}', 'ltr', 0, 'act one', '', '2026-12-03T10:00:00.000Z', '2026-12-03T10:00:00.000Z');
INSERT INTO items (id, project_id, kind, type_key, parent_id, position, title, body_json, body_text, attributes, direction, word_count, search_title, search_body, created_at, updated_at) VALUES ('66666666-6666-4666-8666-666666666666', '11111111-1111-4111-8111-111111111111', 'manuscript', 'scene', '88888888-8888-4888-8888-888888888888', 0, 'Scene 1', NULL, '', '{"synopsis":"A letter"}', 'ltr', 0, 'scene 1', '', '2026-12-03T10:00:00.000Z', '2026-12-03T10:00:00.000Z');
INSERT INTO items (id, project_id, kind, type_key, parent_id, position, title, body_json, body_text, attributes, direction, word_count, search_title, search_body, created_at, updated_at) VALUES ('99999999-9999-4999-8999-999999999999', '11111111-1111-4111-8111-111111111111', 'manuscript', 'event', NULL, 3, 'Event 1', NULL, '', '{"heading":"The storm","boardX":300,"boardY":0}', 'ltr', 0, 'event 1', '', '2026-12-03T10:00:00.000Z', '2026-12-03T10:00:00.000Z');
INSERT INTO items (id, project_id, kind, type_key, parent_id, position, title, body_json, body_text, attributes, direction, word_count, search_title, search_body, created_at, updated_at) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', '11111111-1111-4111-8111-111111111111', 'note', 'freewrite', NULL, 0, 'freewrite', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Loose words"}]}]}', 'Loose words', '{}', 'ltr', 2, 'freewrite', 'loose words', '2026-12-03T10:00:00.000Z', '2026-12-03T10:00:00.000Z');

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

INSERT INTO schema_migrations VALUES (5, 'library', '2026-12-04T10:00:00.000Z');
UPDATE projects SET genre = 'Fantasy', period = 'Winter', target_words = 80000, deadline = '2027-03-01', last_chapter_id = '55555555-5555-4555-8555-555555555555' WHERE id = '11111111-1111-4111-8111-111111111111';
INSERT INTO assets (id, project_id, kind, mime, bytes, created_at) VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '11111111-1111-4111-8111-111111111111', 'cover', 'image/png', x'89504e470d0a1a0a', '2026-12-04T10:00:00.000Z');
INSERT INTO assets (id, project_id, kind, mime, bytes, created_at) VALUES ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', NULL, 'photo', 'image/jpeg', x'ffd8ff', '2026-12-04T10:00:00.000Z');
INSERT INTO writing_days (project_id, day, words) VALUES ('11111111-1111-4111-8111-111111111111', '2026-12-04', 4);
INSERT INTO settings (key, value) VALUES ('name', 'Sara');

CREATE TABLE ideas (
  id TEXT NOT NULL PRIMARY KEY,
  project_id TEXT REFERENCES projects (id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX ideas_by_project ON ideas (project_id);

INSERT INTO schema_migrations VALUES (6, 'ideas', '2026-12-05T10:00:00.000Z');
INSERT INTO ideas (id, project_id, text, created_at, updated_at) VALUES ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', '11111111-1111-4111-8111-111111111111', 'A lighthouse', '2026-12-05T10:00:00.000Z', '2026-12-05T10:00:00.000Z');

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

INSERT INTO schema_migrations VALUES (7, 'snapshots', '2026-12-05T12:00:00.000Z');
INSERT INTO snapshots (id, item_id, kind, name, body_json, word_count, created_at) VALUES ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', '33333333-3333-4333-8333-333333333333', 'manual', 'Calm', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"The calm harbour"}]}]}', 3, '2026-12-05T12:00:00.000Z');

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

INSERT INTO schema_migrations VALUES (8, 'tasks', '2026-12-05T14:00:00.000Z');
INSERT INTO tasks (id, project_id, text, done, created_at, updated_at) VALUES ('ffffffff-ffff-4fff-8fff-ffffffffffff', '11111111-1111-4111-8111-111111111111', 'Check the tides', 0, '2026-12-05T14:00:00.000Z', '2026-12-05T14:00:00.000Z');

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

INSERT INTO schema_migrations VALUES (9, 'sprints', '2026-12-05T18:00:00.000Z');
INSERT INTO sprints (id, project_id, started_at, seconds, target_words, words, seen_at, ended_at) VALUES ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', '11111111-1111-4111-8111-111111111111', '2026-12-05T18:00:00.000Z', 900, 0, 120, '2026-12-05T18:15:00.000Z', '2026-12-05T18:15:00.000Z');
