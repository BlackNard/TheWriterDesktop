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
