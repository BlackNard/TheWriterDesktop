import { countWords, foldForSearch, plainText } from '@shared/text'
import type { DocNode } from '@shared/types'
import type { Db } from '../db'
import type { Migration } from '../migrate'

interface Row {
  id: string
  projectId: string
  typeKey: string
  parentId: string | null
  title: string
  direction: string
  attributes: string
  body: string | null
}

type Fields = Record<string, unknown>

const DEFAULT_SCENE_TITLE = /^(scene|مشهد|المشهد)\s*[0-9٠-٩]*$/i
const NOTE_KEYS = ['synopsis', 'purpose', 'emotionalGoal'] as const

function manuscriptRows(db: Db): Row[] {
  return db.all<Row>(
    `SELECT id, project_id AS projectId, type_key AS typeKey, parent_id AS parentId, title,
            direction, attributes, body_json AS body
     FROM items WHERE kind = 'manuscript' ORDER BY position, seq`
  )
}

function fieldsOf(row: Row): Fields {
  return JSON.parse(row.attributes) as Fields
}

function notesOf(fields: Fields): string[] {
  return NOTE_KEYS.map((key) => fields[key]).filter(
    (value): value is string => typeof value === 'string' && value.trim() !== ''
  )
}

function writeFields(db: Db, id: string, fields: Fields, synopsis: string): void {
  db.run(
    'UPDATE items SET attributes = ? WHERE id = ?',
    JSON.stringify({ ...fields, synopsis, purpose: '', emotionalGoal: '' }),
    id
  )
}

function written(body: string | null): DocNode[] {
  if (body === null) return []
  const doc = JSON.parse(body) as DocNode
  return plainText(doc).trim() === '' ? [] : (doc.content ?? [])
}

function joinScenes(db: Db, chapter: Row, scenes: Row[]): void {
  const filled = scenes.filter((scene) => written(scene.body).length > 0)
  if (filled.length === 0) return
  const own = written(chapter.body)
  if (own.length === 0 && new Set(filled.map((scene) => scene.direction)).size === 1) {
    db.run('UPDATE items SET direction = ? WHERE id = ?', filled[0].direction, chapter.id)
  }
  const chunks = [own, ...filled.map((scene) => written(scene.body))].filter(
    (content) => content.length > 0
  )
  const content = chunks.flatMap((chunk, index) =>
    index === 0 ? chunk : [{ type: 'horizontalRule' }, ...chunk]
  )
  const doc: DocNode = { type: 'doc', content }
  const text = plainText(doc)
  db.run(
    'UPDATE items SET body_json = ?, body_text = ?, search_body = ?, word_count = ? WHERE id = ?',
    JSON.stringify(doc),
    text,
    foldForSearch(text),
    countWords(text),
    chapter.id
  )
}

function makeCard(db: Db, scene: Row): void {
  const fields = fieldsOf(scene)
  const title = DEFAULT_SCENE_TITLE.test(scene.title.trim()) ? [] : [scene.title]
  writeFields(db, scene.id, fields, [...title, ...notesOf(fields)].join('\n'))
  db.run(
    `UPDATE items SET body_json = NULL, body_text = '', search_body = '', word_count = 0 WHERE id = ?`,
    scene.id
  )
}

function place(db: Db, id: string, position: number): void {
  db.run('UPDATE items SET parent_id = NULL, position = ? WHERE id = ?', position, id)
}

function remove(db: Db, id: string): void {
  db.run('DELETE FROM item_tags WHERE item_id = ?', id)
  db.run('DELETE FROM item_links WHERE source_id = ? OR target_id = ?', id, id)
  db.run('DELETE FROM items WHERE id = ?', id)
}

function convertProject(db: Db, rows: Row[]): void {
  const childrenOf = (id: string | null) => rows.filter((row) => row.parentId === id)
  const chapters: Row[] = []
  const emptied: Row[] = []

  for (const row of childrenOf(null)) {
    if (row.typeKey !== 'part') {
      chapters.push(row)
      continue
    }
    const inside = childrenOf(row.id)
    const notes = notesOf(fieldsOf(row))
    if (inside.length === 0 && notes.length > 0) {
      writeFields(db, row.id, fieldsOf(row), notes.join('\n'))
      db.run("UPDATE items SET type_key = 'chapter' WHERE id = ?", row.id)
      chapters.push(row)
      continue
    }
    if (notes.length > 0) {
      const first = inside[0]
      const fields = fieldsOf(first)
      const own = typeof fields.synopsis === 'string' && fields.synopsis ? [fields.synopsis] : []
      const synopsis = [`${row.title}: ${notes.join('\n')}`, ...own].join('\n')
      first.attributes = JSON.stringify({ ...fields, synopsis })
      db.run('UPDATE items SET attributes = ? WHERE id = ?', first.attributes, first.id)
    }
    chapters.push(...inside)
    emptied.push(row)
  }

  chapters.forEach((chapter, position) => {
    place(db, chapter.id, position)
    const scenes = childrenOf(chapter.id).filter((row) => row.typeKey === 'scene')
    joinScenes(db, chapter, scenes)
    for (const scene of scenes) makeCard(db, scene)
  })
  for (const part of emptied) remove(db, part.id)
}

export const chapters: Migration = {
  version: 3,
  name: 'chapters',
  up(db) {
    const rows = manuscriptRows(db)
    for (const projectId of new Set(rows.map((row) => row.projectId))) {
      convertProject(
        db,
        rows.filter((row) => row.projectId === projectId)
      )
    }
  }
}
