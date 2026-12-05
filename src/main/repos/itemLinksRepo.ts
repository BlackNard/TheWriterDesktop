import type { ItemLink } from '@shared/types'
import type { Db } from '../db/db'

export class ItemLinksRepo {
  constructor(private readonly db: Db) {}

  touching(itemId: string): ItemLink[] {
    return this.db
      .all<ItemLink>(
        `SELECT source_id AS sourceId, target_id AS targetId, kind, label FROM item_links
         WHERE source_id = ? OR target_id = ?
         ORDER BY source_id, target_id, kind, label`,
        itemId,
        itemId
      )
      .map((row) => ({ ...row }))
  }

  add(link: ItemLink): void {
    this.db.run(
      `INSERT INTO item_links (source_id, target_id, kind, label) VALUES (?, ?, ?, ?)
       ON CONFLICT DO NOTHING`,
      link.sourceId,
      link.targetId,
      link.kind,
      link.label
    )
  }

  remove(link: ItemLink): void {
    this.db.run(
      'DELETE FROM item_links WHERE source_id = ? AND target_id = ? AND kind = ? AND label = ?',
      link.sourceId,
      link.targetId,
      link.kind,
      link.label
    )
  }
}
