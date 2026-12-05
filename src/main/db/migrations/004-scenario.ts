import { randomUUID } from 'node:crypto'
import { foldForSearch } from '@shared/text'
import { isRecord } from '@shared/validation'
import type { Db } from '../db'
import type { Migration } from '../migrate'

interface Row {
  id: string
  projectId: string
  typeKey: string
  parentId: string | null
  title: string
  direction: string
}

function manuscriptRows(db: Db): Row[] {
  return db.all<Row>(
    `SELECT id, project_id AS projectId, type_key AS typeKey, parent_id AS parentId, title, direction
     FROM items WHERE kind = 'manuscript' ORDER BY position, seq`
  )
}

function addLabel(db: Db, chapter: Row, timestamp: string): string {
  const id = randomUUID()
  db.run(
    `INSERT INTO items (id, project_id, kind, type_key, parent_id, position, title, attributes,
                        direction, word_count, search_title, created_at, updated_at)
     VALUES (?, ?, 'manuscript', 'scenegroup', NULL, 0, ?, '{}', ?, 0, ?, ?, ?)`,
    id,
    chapter.projectId,
    chapter.title,
    chapter.direction,
    foldForSearch(chapter.title),
    timestamp,
    timestamp
  )
  return id
}

function arrange(db: Db, parentId: string | null, ids: string[]): void {
  ids.forEach((id, position) => {
    db.run('UPDATE items SET parent_id = ?, position = ? WHERE id = ?', parentId, position, id)
  })
}

function showScenarioPage(db: Db, projectId: string): void {
  const stored = db.get<{ layout: string }>(
    'SELECT layout FROM workspaces WHERE project_id = ?',
    projectId
  )
  if (!stored) return
  let layout: unknown
  try {
    layout = JSON.parse(stored.layout)
  } catch {
    return
  }
  if (!isRecord(layout) || !Array.isArray(layout.modules)) return
  const modules: unknown[] = layout.modules
  const found = modules.find((entry) => isRecord(entry) && entry.moduleId === 'plot')
  if (isRecord(found)) found.hidden = false
  else modules.push({ moduleId: 'plot', groupId: null, hidden: false, label: null })
  db.run('UPDATE workspaces SET layout = ? WHERE project_id = ?', JSON.stringify(layout), projectId)
  db.run(
    `INSERT INTO entity_types (project_id, key, label_key, icon, parent_key, fields)
     VALUES (?, 'event', 'entityType.event.label', 'calendar', NULL, '[]')
     ON CONFLICT (project_id, key) DO NOTHING`,
    projectId
  )
}

function convertProject(db: Db, rows: Row[], timestamp: string): void {
  const scenes = rows.filter((row) => row.typeKey === 'scene')
  if (scenes.length === 0) return
  const chapters = rows.filter((row) => row.typeKey === 'chapter' && row.parentId === null)
  const labels: string[] = []
  for (const chapter of chapters) {
    const inside = scenes.filter((scene) => scene.parentId === chapter.id)
    if (inside.length === 0) continue
    const label = addLabel(db, chapter, timestamp)
    arrange(
      db,
      label,
      inside.map((scene) => scene.id)
    )
    labels.push(label)
  }
  const loose = scenes.filter((scene) => scene.parentId === null)
  arrange(db, null, [
    ...chapters.map((chapter) => chapter.id),
    ...labels,
    ...loose.map((scene) => scene.id)
  ])
  showScenarioPage(db, rows[0].projectId)
}

export const scenario: Migration = {
  version: 4,
  name: 'scenario',
  up(db) {
    const rows = manuscriptRows(db)
    const timestamp = new Date().toISOString()
    for (const projectId of new Set(rows.map((row) => row.projectId))) {
      convertProject(
        db,
        rows.filter((row) => row.projectId === projectId),
        timestamp
      )
    }
  }
}
