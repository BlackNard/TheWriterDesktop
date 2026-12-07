import { foldForSearch, searchTerms } from '@shared/text'
import type { Direction, ItemKind } from '@shared/types'
import type { Db } from '../db/db'

export interface ItemRow {
  id: string
  projectId: string
  kind: ItemKind
  typeKey: string
  parentId: string | null
  position: number
  title: string
  attributes: string
  direction: Direction
  wordCount: number
  createdAt: string
  updatedAt: string
}

const SELECT_ITEMS = `
  SELECT id, project_id AS projectId, kind, type_key AS typeKey, parent_id AS parentId, position,
         title, attributes, direction, word_count AS wordCount,
         created_at AS createdAt, updated_at AS updatedAt
  FROM items
`

const SEARCH_LIMIT = 200

export class ItemsRepo {
  constructor(private readonly db: Db) {}

  find(id: string): ItemRow | undefined {
    const row = this.db.get<ItemRow>(`${SELECT_ITEMS} WHERE id = ?`, id)
    return row && { ...row }
  }

  list(projectId: string, kind: ItemKind): ItemRow[] {
    return this.db
      .all<ItemRow>(
        `${SELECT_ITEMS} WHERE project_id = ? AND kind = ? ORDER BY position, seq`,
        projectId,
        kind
      )
      .map((row) => ({ ...row }))
  }

  manuscriptTexts(projectId: string): { id: string; title: string; typeKey: string; searchBody: string }[] {
    return this.db
      .all<{ id: string; title: string; typeKey: string; searchBody: string }>(
        `SELECT id, title, type_key AS typeKey, COALESCE(search_body, '') AS searchBody
         FROM items
         WHERE project_id = ? AND kind = 'manuscript' AND type_key IN ('chapter', 'scene')
         ORDER BY position, seq`,
        projectId
      )
      .map((row) => ({ ...row }))
  }

  childIds(projectId: string, kind: ItemKind, parentId: string | null): string[] {
    return this.db
      .all<{ id: string }>(
        `SELECT id FROM items WHERE project_id = ? AND kind = ? AND parent_id IS ?
         ORDER BY position, seq`,
        projectId,
        kind,
        parentId
      )
      .map((row) => row.id)
  }

  body(id: string): string | null {
    const row = this.db.get<{ body: string | null }>(
      'SELECT body_json AS body FROM items WHERE id = ?',
      id
    )
    return row?.body ?? null
  }

  insert(item: ItemRow): void {
    this.db.run(
      `INSERT INTO items (id, project_id, kind, type_key, parent_id, position, title, attributes,
                          direction, word_count, search_title, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      item.id,
      item.projectId,
      item.kind,
      item.typeKey,
      item.parentId,
      item.position,
      item.title,
      item.attributes,
      item.direction,
      item.wordCount,
      foldForSearch(item.title),
      item.createdAt,
      item.updatedAt
    )
  }

  update(item: Pick<ItemRow, 'id' | 'title' | 'attributes' | 'direction' | 'updatedAt'>): void {
    this.db.run(
      `UPDATE items SET title = ?, search_title = ?, attributes = ?, direction = ?, updated_at = ?
       WHERE id = ?`,
      item.title,
      foldForSearch(item.title),
      item.attributes,
      item.direction,
      item.updatedAt,
      item.id
    )
  }

  saveBody(
    id: string,
    body: { json: string; text: string; wordCount: number; updatedAt: string }
  ): void {
    this.db.run(
      `UPDATE items
       SET body_json = ?, body_text = ?, search_body = ?, word_count = ?, updated_at = ?
       WHERE id = ?`,
      body.json,
      body.text,
      foldForSearch(body.text),
      body.wordCount,
      body.updatedAt,
      id
    )
  }

  rewriteBody(id: string, body: { json: string; text: string; wordCount: number }): void {
    this.db.run(
      'UPDATE items SET body_json = ?, body_text = ?, search_body = ?, word_count = ? WHERE id = ?',
      body.json,
      body.text,
      foldForSearch(body.text),
      body.wordCount,
      id
    )
  }

  saveText(id: string, text: string): void {
    this.db.run('UPDATE items SET body_text = ?, search_body = ? WHERE id = ?', text, foldForSearch(text), id)
  }

  arrange(parentId: string | null, ids: readonly string[]): void {
    ids.forEach((id, position) => {
      this.db.run('UPDATE items SET parent_id = ?, position = ? WHERE id = ?', parentId, position, id)
    })
  }

  delete(id: string): void {
    this.db.run('DELETE FROM items WHERE id = ?', id)
  }

  search(projectId: string, query: string, kinds: readonly ItemKind[] = []): string[] {
    const terms = searchTerms(query)
    if (terms.length === 0) return []
    const only = kinds.length === 0 ? '' : ` AND items.kind IN (${kinds.map(() => '?').join(', ')})`
    return this.db
      .all<{ id: string }>(
        `SELECT items.id AS id FROM items_fts JOIN items ON items.seq = items_fts.rowid
         WHERE items_fts MATCH ? AND items.project_id = ?${only}
         ORDER BY items_fts.rank LIMIT ?`,
        terms.map((term) => `"${term}"*`).join(' '),
        projectId,
        ...kinds,
        SEARCH_LIMIT
      )
      .map((row) => row.id)
  }
}
