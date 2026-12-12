import { randomUUID } from 'node:crypto'
import { isRecord, ValidationError } from '@shared/validation'
import type { Db, SqlParam } from '../db/db'
import { currentVersion } from '../db/migrate'
import { NotFoundError } from '../services/errors'
import { addNotesSection, NOTES_SECTION_VERSION } from '../db/migrations/017-general-notes'

const FORMAT = 'thewriter-novel'
const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'
const WHOLE_ID = new RegExp(`^${UUID}$`)
const ANY_ID = new RegExp(UUID, 'g')
const LOOSE_REFS = ['last_chapter_id', 'became_id']
const JSON_COLUMNS = ['body_json', 'attributes']

interface TableSpec {
  name: string
  where: string
  ids: string[]
  refs: string[]
}

const OWN_ITEMS = '(SELECT id FROM items WHERE project_id = ?)'
const OWN_IDEAS = '(SELECT id FROM ideas WHERE project_id = ?)'

const table = (name: string, where: string, ids: string[], refs: string[]): TableSpec => ({
  name,
  where,
  ids,
  refs
})

const TABLES: TableSpec[] = [
  table('projects', 'id = ?', ['id'], ['last_chapter_id']),
  table('entity_types', 'project_id = ?', [], ['project_id']),
  table('workspaces', 'project_id = ?', [], ['project_id']),
  table('items', 'project_id = ?', ['id'], ['project_id', 'parent_id']),
  table('item_tags', `item_id IN ${OWN_ITEMS}`, [], ['item_id']),
  table('item_links', `source_id IN ${OWN_ITEMS}`, [], ['source_id', 'target_id']),
  table('note_filings', `note_id IN ${OWN_ITEMS}`, [], ['note_id', 'profile_id']),
  table('note_sources', 'project_id = ?', [], ['note_id', 'project_id']),
  table('item_images', `item_id IN ${OWN_ITEMS}`, ['id'], ['item_id']),
  table('assets', 'project_id = ?', ['id'], ['project_id']),
  table('snapshots', `item_id IN ${OWN_ITEMS}`, ['id'], ['item_id']),
  table('ideas', 'project_id = ?', ['id'], ['project_id']),
  table('idea_cards', `idea_id IN ${OWN_IDEAS}`, [], ['idea_id', 'became_id']),
  table('idea_links', `first_id IN ${OWN_IDEAS}`, [], ['first_id', 'second_id']),
  table('tasks', 'project_id = ?', ['id'], ['project_id']),
  table('sprints', 'project_id = ? AND ended_at IS NOT NULL', ['id'], ['project_id']),
  table('plot_marks', 'project_id = ?', ['id'], ['project_id']),
  table('plot_mark_items', `item_id IN ${OWN_ITEMS}`, [], ['mark_id', 'item_id']),
  table('story_places', `item_id IN ${OWN_ITEMS}`, [], ['item_id'])
]

type Stored = string | number | null | { blob: string }
type Row = Record<string, Stored>

export function exportNovel(db: Db, projectId: string): string {
  if (!db.get('SELECT 1 FROM projects WHERE id = ?', projectId)) {
    throw new NotFoundError(`Unknown project: ${projectId}`)
  }
  const tables: Record<string, Row[]> = {}
  db.transaction(() => {
    for (const { name, where } of TABLES) {
      tables[name] = db
        .all<Record<string, unknown>>(`SELECT * FROM ${name} WHERE ${where}`, projectId)
        .map((row) =>
          Object.fromEntries(
            Object.entries(row)
              .filter(([column]) => column !== 'seq')
              .map(([column, value]) => [
                column,
                value instanceof Uint8Array
                  ? { blob: Buffer.from(value).toString('base64') }
                  : (value as Stored)
              ])
          )
        )
    }
  })
  return JSON.stringify({ format: FORMAT, version: currentVersion(db), tables })
}

function refuse(): never {
  throw new ValidationError('This is not a TheWriter novel file')
}

function parse(db: Db, text: string): Record<string, Row[]> {
  let file: unknown
  try {
    file = JSON.parse(text)
  } catch {
    refuse()
  }
  if (!isRecord(file) || file.format !== FORMAT || !isRecord(file.tables)) refuse()
  if (typeof file.version !== 'number' || file.version > currentVersion(db)) {
    throw new ValidationError('This file comes from a newer version of TheWriter')
  }
  const tables: Record<string, Row[]> = {}
  for (const { name } of TABLES) {
    const rows = file.tables[name] ?? []
    if (!Array.isArray(rows) || !rows.every(isRecord)) refuse()
    tables[name] = rows as Row[]
  }
  if (tables.projects.length !== 1) refuse()
  if (file.version < NOTES_SECTION_VERSION) {
    for (const row of tables.workspaces) {
      if (typeof row.layout === 'string') row.layout = addNotesSection(row.layout) ?? row.layout
    }
  }
  return tables
}

export function importNovel(db: Db, text: string): string {
  const tables = parse(db, text)
  const renamed = new Map<string, string>()
  for (const { name, ids } of TABLES) {
    for (const row of tables[name]) {
      for (const column of ids) {
        const old = row[column]
        if (typeof old !== 'string' || !WHOLE_ID.test(old) || renamed.has(old)) refuse()
        renamed.set(old, randomUUID())
      }
    }
  }
  const created = new Set(renamed.values())

  const bound = (value: Stored): SqlParam => {
    if (value === null || typeof value === 'number') return value
    if (typeof value === 'string') return value.replace(ANY_ID, (id) => renamed.get(id) ?? id)
    if (isRecord(value) && typeof value.blob === 'string') return Buffer.from(value.blob, 'base64')
    return refuse()
  }

  const checked = (column: string, type: string, value: SqlParam): SqlParam => {
    if (value === null) return value
    const fits =
      type === 'TEXT'
        ? typeof value === 'string'
        : type === 'BLOB'
          ? value instanceof Uint8Array
          : typeof value === 'number'
    if (!fits) refuse()
    if (column === 'language' && value !== 'en' && value !== 'ar') refuse()
    if (JSON_COLUMNS.includes(column)) JSON.parse(value as string)
    return value
  }

  try {
    db.transaction(() => {
      db.exec('PRAGMA defer_foreign_keys = ON')
      for (const { name, ids, refs } of TABLES) {
        const types = new Map(
          db
            .all<{ name: string; type: string }>(
              `SELECT name, type FROM pragma_table_info('${name}')`
            )
            .filter((column) => column.name !== 'seq')
            .map((column) => [column.name, column.type.toUpperCase()])
        )
        const columns = [...types.keys()]
        for (const row of tables[name]) {
          const used = columns.filter((column) => Object.hasOwn(row, column))
          if ([...ids, ...refs].some((column) => columns.includes(column) && !used.includes(column))) {
            const optional = ['last_chapter_id', 'parent_id', 'became_id']
            if ([...ids, ...refs].some((c) => !used.includes(c) && !optional.includes(c))) refuse()
          }
          const values = new Map(
            used.map((column) => [column, checked(column, types.get(column)!, bound(row[column]))])
          )
          const outside = (column: string) => {
            const value = values.get(column)
            return value !== undefined && value !== null && !created.has(value as string)
          }
          if (name === 'idea_links' && refs.some(outside)) continue
          for (const column of LOOSE_REFS.filter(outside)) {
            values.set(column, null)
            if (column === 'became_id') values.set('became_kind', '')
          }
          if (refs.some(outside)) refuse()
          if (name === 'idea_links') {
            const pair = [values.get('first_id') as string, values.get('second_id') as string].sort()
            values.set('first_id', pair[0])
            values.set('second_id', pair[1])
          }
          db.run(
            `INSERT INTO ${name} (${used.join(', ')}) VALUES (${used.map(() => '?').join(', ')})`,
            ...used.map((column) => values.get(column)!)
          )
        }
      }
      if (db.all('PRAGMA foreign_key_check').length > 0) refuse()
    })
  } catch (error) {
    if (error instanceof ValidationError) throw error
    refuse()
  }
  return renamed.get(tables.projects[0].id as string)!
}
