import type { Migration } from '../migrate'

const SCHEMA = `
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
`

export const core: Migration = {
  version: 1,
  name: 'core',
  up(db) {
    db.exec(SCHEMA)
  }
}
