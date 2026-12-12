import { isRecord } from '@shared/validation'
import type { Migration } from '../migrate'

const SCHEMA = `
  CREATE TABLE note_filings (
    note_id TEXT NOT NULL REFERENCES items (id) ON DELETE CASCADE,
    profile_id TEXT NOT NULL REFERENCES items (id) ON DELETE CASCADE,
    PRIMARY KEY (note_id, profile_id)
  );

  CREATE INDEX note_filings_by_profile ON note_filings (profile_id);

  CREATE TABLE note_sources (
    note_id TEXT PRIMARY KEY REFERENCES items (id) ON DELETE CASCADE,
    project_id TEXT NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    source_key TEXT NOT NULL,
    source_hash TEXT NOT NULL,
    body_hash TEXT NOT NULL,
    UNIQUE (project_id, source_key)
  );
`

export function addNotesSection(stored: string): string | null {
  let layout: unknown
  try {
    layout = JSON.parse(stored)
  } catch {
    return null
  }
  if (!isRecord(layout) || !Array.isArray(layout.modules)) return null
  if (layout.modules.some((entry) => isRecord(entry) && entry.moduleId === 'notebook')) return null
  const entry = { moduleId: 'notebook', groupId: null, hidden: false, label: null }
  return JSON.stringify({ ...layout, modules: [...layout.modules, entry] })
}

export const NOTES_SECTION_VERSION = 17

export const generalNotes: Migration = {
  version: NOTES_SECTION_VERSION,
  name: 'general-notes',
  up(db) {
    db.exec(SCHEMA)
    const stored = db.all<{ id: string; layout: string }>(
      'SELECT project_id AS id, layout FROM workspaces'
    )
    for (const { id, layout } of stored) {
      const next = addNotesSection(layout)
      if (next) db.run('UPDATE workspaces SET layout = ? WHERE project_id = ?', next, id)
    }
  }
}
