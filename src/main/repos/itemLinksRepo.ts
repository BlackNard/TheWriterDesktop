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

  replaceMentions(sourceId: string, targetIds: readonly string[]): void {
    this.db.run("DELETE FROM item_links WHERE source_id = ? AND kind = 'mention'", sourceId)
    for (const targetId of targetIds) {
      this.add({ sourceId, targetId, kind: 'mention', label: '' })
    }
  }

  mentioning(targetId: string): string[] {
    return this.db
      .all<{ sourceId: string }>(
        "SELECT source_id AS sourceId FROM item_links WHERE target_id = ? AND kind = 'mention' ORDER BY rowid",
        targetId
      )
      .map((row) => row.sourceId)
  }

  relations(projectId: string): ItemLink[] {
    return this.db
      .all<ItemLink>(
        `SELECT item_links.source_id AS sourceId, item_links.target_id AS targetId,
                item_links.kind AS kind, item_links.label AS label
         FROM item_links JOIN items ON items.id = item_links.source_id
         WHERE items.project_id = ? AND item_links.kind = 'relation'
         ORDER BY item_links.rowid`,
        projectId
      )
      .map((row) => ({ ...row }))
  }

  mentionLinks(projectId: string): ItemLink[] {
    return this.db
      .all<ItemLink>(
        `SELECT item_links.source_id AS sourceId, item_links.target_id AS targetId,
                item_links.kind AS kind, item_links.label AS label
         FROM item_links JOIN items ON items.id = item_links.source_id
         WHERE items.project_id = ? AND item_links.kind = 'mention'
         ORDER BY item_links.rowid`,
        projectId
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
